import {and,asc,eq,lte} from "drizzle-orm";
import {getDb} from "../db";
import {countJournalMatches,countJournalPicks} from "../db/schema";
import {readLeague} from "../app/analysis/feed-source";
import {leagues,sameTeam} from "../app/analysis/fixtures";
import {countKinds,validEspnId} from "../app/analysis/count-history";
import {combineCountResults,countFixtureKey,shotJournalKinds} from "../app/analysis/count-journal";
import type {CountFixture,CountObservation,CountResults} from "../app/analysis/count-journal";
import type {Candidate} from "../app/analysis/fixtures";
import {conflictingFinalSource,finalMatchCounts} from "../app/analysis/final-counts";
import {finalTeamShots} from "../app/analysis/team-shot-model";
import {consistentHalfScore,resolveFinishedLockedFixture} from "../app/analysis/tracking";
import {fetchFinalCountReport} from "./selected-count-source";

export const countResultDelay=2*3_600_000;
const day=86_400_000;
export const countRetention=10*day;

export async function loadCountCandidate(match:CountFixture,feeds=new Map<string,ReturnType<typeof readLeague>>(),settlementAt?:number) {
  const league=leagues.find(item=>item.id===match.leagueId);
  if(!league)return null;
  const key=JSON.stringify([league.id,match.season]);
  let pending=feeds.get(key);
  if(!pending){pending=readLeague(league,match.season);feeds.set(key,pending);}
  const feed=await pending;
  if(settlementAt!==undefined){
    const fixture=resolveFinishedLockedFixture(feed,{...match,fixtureId:match.id},Date.parse(match.kickoff)-1,settlementAt);
    return fixture?{fixture,feed}:null;
  }
  const choices=feed.fixtures.filter(row=>row.id===match.id);
  if(choices.length!==1)return null;
  const [fixture]=choices;
  return !fixture.dateOnly&&Date.parse(fixture.kickoff)===Date.parse(match.kickoff)&&
    sameTeam(fixture.home,match.home)&&sameTeam(fixture.away,match.away)?{fixture,feed}:null;
}

export async function enrollCountFixture(db:ReturnType<typeof getDb>,match:CountFixture,nextCheckAt:number,resolved?:CountResults) {
  await db.insert(countJournalMatches).values({key:countFixtureKey(match),fixture:match,nextCheckAt,resolved})
    .onConflictDoNothing();
}

export async function readFinalJournalStatistics(candidate:Candidate,now:number,shotsNeeded:readonly typeof shotJournalKinds[number][],pilot=false) {
  const {feed,fixture}=candidate;
  const provider=await fetchFinalCountReport(feed.league.slug,fixture.home,fixture.away,Date.parse(fixture.kickoff),now).catch(()=>undefined);
  if(pilot&&!fixture.score&&!provider?.finalScore)return {};
  const results:CountResults&Partial<Record<"firstHalfGoals"|"awayOrDraw"|"totalGoals"|"matchResult",CountObservation>>=finalMatchCounts(candidate,now,provider??null)??{};
  if(pilot&&!fixture.live&&!fixture.dateOnly&&!fixture.postponed&&!fixture.knockoutStage&&!fixture.promotionPlayoff&&
      fixture.regularTimeVerified!==false&&(!feed.league.cup||fixture.regularTimeVerified===true)&&
      Date.parse(fixture.kickoff)+countResultDelay<=now&&(!fixture.scoreObservedAt||Date.parse(fixture.scoreObservedAt)<=now)){
    const report=provider?.finalScore;
    const external=report&&validEspnId(report.id)&&Math.abs(Date.parse(report.kickoff)-Date.parse(fixture.kickoff))<=300_000&&
      Date.parse(report.kickoff)+countResultDelay<=now?report:undefined;
    const homeSource=fixture.sourceUrl??feed.source.url;
    const externalSource=external?"https://www.espn.com/soccer/match/_/gameId/"+external.id:null;
    const score=fixture.score??external?.score;
    const sources=[...new Set([...(fixture.score&&homeSource?[homeSource]:[]),...(externalSource?[externalSource]:[])])];
    if(score&&sources.length){
      const disputed=!!conflictingFinalSource(fixture,provider??null,now);
      const [home,away]=score;
      results.matchResult={value:disputed?null:home>away?0:home===away?1:2,sources};
      results.totalGoals={value:disputed?null:home+away,sources};
      results.awayOrDraw={value:disputed?null:Number(home<=away),sources};
      const local=fixture.score?consistentHalfScore(fixture.score,fixture.halfScore):undefined;
      const remote=external&&consistentHalfScore(external.score,external.halfScore);
      const noGoals=home===0&&away===0;
      const half=local??remote??(noGoals?score:undefined);
      const conflict=disputed||external?.halfConflict||local&&remote?.some((value,i)=>value!==local[i]);
      const evidence=noGoals||conflict?sources:sources.filter(url=>url===homeSource&&local||url===externalSource&&remote);
      if((half||conflict)&&evidence.length)results.firstHalfGoals={value:conflict||!half?null:half[0]+half[1],sources:evidence};
    }
  }
  const shots=shotsNeeded.length?finalTeamShots(candidate,now,provider??null):null;
  if(shots)for(const kind of shotsNeeded)results[kind]=shots.status==="verified"
    ?{value:shots.counts[kind==="homeShots"?0:1],sources:shots.sources??[shots.source]}:{value:null,sources:shots.sources};
  return results;
}

export async function recoverCountResults(db:ReturnType<typeof getDb>,now:number) {
  const due=await db.select().from(countJournalMatches).where(and(eq(countJournalMatches.done,false),
    lte(countJournalMatches.nextCheckAt,now))).orderBy(asc(countJournalMatches.nextCheckAt)).limit(4);
  const feeds=new Map<string,ReturnType<typeof readLeague>>();
  let updated=0;
  for(const row of due) {
    const {fixture:match}=row;
    const kickoff=Date.parse(match.kickoff);
    if(kickoff+countResultDelay>now)continue;
    let fresh:CountResults={};
    const expired=kickoff+countRetention<=now;
    const lockedKinds=await db.selectDistinct({kind:countJournalPicks.kind}).from(countJournalPicks).where(eq(countJournalPicks.matchKey,row.key));
    const shotsNeeded=shotJournalKinds.filter(kind=>lockedKinds.some(pick=>pick.kind===kind));
    if(!expired){
      const candidate=await loadCountCandidate(match,feeds,now).catch(()=>{
        const league=leagues.find(item=>item.id===match.leagueId);
        if(!league)return null;
        // A provider transport error leaves the locked identity available for
        // an independently matched final report. A changed fixture does not.
        return {fixture:{...match,score:null},feed:{league,fixtures:[],season:match.season,
          source:{name:"",url:""},fetchedAt:match.kickoff}};
      });
      if(candidate)fresh=await readFinalJournalStatistics(candidate,now,shotsNeeded);
    }
    const resolved=combineCountResults(row.resolved??{},fresh);
    const complete=[...countKinds,...shotsNeeded].every(kind=>typeof resolved[kind]?.value==="number");
    const delay=Math.min(day,(2**Math.min(row.attempts,4))*3_600_000);
    const [saved]=await db.update(countJournalMatches).set({
      resolved,checkedAt:now,done:complete||expired,nextCheckAt:now+delay,attempts:row.attempts+1,
    }).where(and(eq(countJournalMatches.key,row.key),eq(countJournalMatches.nextCheckAt,row.nextCheckAt)))
      .returning({key:countJournalMatches.key});
    if(saved)updated++;
  }
  return {checked:updated};
}
