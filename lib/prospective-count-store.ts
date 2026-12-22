import {and,asc,desc,eq,gte,inArray,lte} from "drizzle-orm";
import {getDb} from "../db";
import {prospectiveCountSamples} from "../db/schema";
import {readLeague,seasonStart} from "../app/analysis/feed-source";
import {leagues} from "../app/analysis/fixtures";
import {pilotMaxLead,pilotMinLead,prospectiveCountLeagues,prospectiveCountPicks,summarizeProspectiveCounts} from "../app/analysis/prospective-counts";
import {combineCountObservation,shotJournalKinds} from "../app/analysis/count-journal";
import {resolveFinishedLockedFixture} from "../app/analysis/tracking";
import {countResultDelay,countRetention,readFinalJournalStatistics} from "./count-journal-store";

const hour=3_600_000;
const table=prospectiveCountSamples;
type Db=ReturnType<typeof getDb>;
type Sample=typeof table.$inferSelect;

export async function updateProspectiveCountPilot(db:Db,now:number) {
  const feeds=new Map<string,ReturnType<typeof readLeague>>();
  async function getFeed(id:string,season:number) {
    const league=leagues.find(row=>row.id===id);
    if(!league)return null;
    const key=JSON.stringify([id,season]);
    let pending=feeds.get(key);
    if(!pending){pending=readLeague(league,season);feeds.set(key,pending);}
    const feed=await pending.catch(()=>null);
    return feed?.league.id===id&&feed.season===season?feed:null;
  }

  const due=await db.select().from(table).where(and(inArray(table.state,["pending","conflict"]),lte(table.nextCheckAt,now)))
    .orderBy(asc(table.nextCheckAt)).limit(16);
  const grouped=new Map<string,Sample[]>();
  for(const row of due){
    const key=JSON.stringify([row.fixture.leagueId,row.fixture.season,row.fixture.id,row.fixture.kickoff]);
    const group=grouped.get(key)??[];
    group.push(row);grouped.set(key,group);
  }
  let settled=0;
  for(const rows of [...grouped.values()].slice(0,3)){
    const match=rows[0].fixture;
    const expired=Date.parse(match.kickoff)+countRetention<=now;
    const feed=expired?null:await getFeed(match.leagueId,match.season);
    const locked={...match,fixtureId:match.id};
    const fixture=feed?resolveFinishedLockedFixture(feed,locked,Math.max(...rows.map(row=>row.lockedAt)),now):null;
    const final=feed&&fixture&&!fixture.live&&!fixture.neutral&&!fixture.promotionPlayoff&&!fixture.knockoutStage&&fixture.regularTimeVerified!==false&&
      (!fixture.scoreObservedAt||Date.parse(fixture.scoreObservedAt)<=now)&&Date.parse(fixture.kickoff)+countResultDelay<=now
      ? await readFinalJournalStatistics({feed,fixture},now,shotJournalKinds.filter(kind=>rows.some(row=>row.market===kind)),true) : {};
    for(const row of rows){
      const market=row.market;
      const observation=combineCountObservation(row.result??undefined,final[market]);
      const state=typeof observation?.value==="number"?"verified":expired?"unavailable":observation?"conflict":"pending";
      const [saved]=await db.update(table).set({state,result:observation??null,checkedAt:now,nextCheckAt:now+4*hour})
        .where(and(eq(table.id,row.id),eq(table.nextCheckAt,row.nextCheckAt)))
        .returning({id:table.id});
      if(saved&&state==="verified")settled++;
    }
  }

  const pilotFeeds=await Promise.all(leagues.filter(row=>prospectiveCountLeagues.some(slug=>slug===row.slug))
    .map(league=>getFeed(league.id,seasonStart(new Date(now)))));
  const targets=pilotFeeds.flatMap(feed=>feed?feed.fixtures.filter(fixture=>{
    const lead=Date.parse(fixture.kickoff)-now;
    return !fixture.score&&!fixture.dateOnly&&!fixture.postponed&&lead>=pilotMinLead&&lead<=pilotMaxLead;
  }).map(fixture=>({fixture,feed})):[]).sort((a,b)=>a.fixture.kickoff.localeCompare(b.fixture.kickoff)||a.fixture.id.localeCompare(b.fixture.id));
  if(!targets.length)return {locked:0,settled};
  const seen=await db.select({fixture:table.fixture,market:table.market}).from(table).where(gte(table.lockedAt,now-24*hour)).limit(512);
  const identity=({fixture,market}:Pick<Sample,"fixture"|"market">)=>JSON.stringify([fixture.leagueId,fixture.season,fixture.id,market]);
  const existing=new Set(seen.map(identity));
  let lockedCount=0,fixturesRecorded=0;
  for(const {fixture,feed} of targets){
    if(fixturesRecorded===3)break;
    const picks=prospectiveCountPicks({fixture,feed},Date.now()).filter(row=>!existing.has(identity(row)));
    if(!picks.length||Date.now()>=Date.parse(fixture.kickoff))continue;
    const added=await db.insert(table).values(picks.map(row=>({...row,nextCheckAt:Date.parse(fixture.kickoff)+countResultDelay})))
      .onConflictDoNothing().returning({id:table.id});
    if(added.length){fixturesRecorded++;for(const pick of picks)existing.add(identity(pick));}
    lockedCount+=added.length;
  }
  return {locked:lockedCount,settled};
}

export async function getProspectiveCountSummary(db:Db) {
  const rows=await db.select().from(table).orderBy(desc(table.lockedAt)).limit(600);
  return summarizeProspectiveCounts(rows.map(row=>({...row,value:row.result?.value??null})));
}
