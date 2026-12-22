import {and, asc, eq, isNull, lt, lte} from "drizzle-orm";
import {getDb} from "../../../../db";
import {couponSync,trackedCoupons} from "../../../../db/schema";
import {leagues} from "../../../analysis/league-catalog";
import {readLeague} from "../../../analysis/feed-source";
import {sameTeam} from "../../../analysis/fixtures";
import {canTrackFixture,canTrackLeague,consistentHalfScore,needsHalfTime,resolveFinishedLockedFixture,resultDelay,settlement} from "../../../analysis/tracking";
import {corroboratedResultClock} from "../../../analysis/measured-xg";
import type {MatchOutcome} from "../../../analysis/tracking";

export const dynamic="force-dynamic";
const hour=3_600_000;

function result(ok:boolean,status=200) {
  return Response.json({ok},{status,headers:{"Cache-Control":"no-store","X-Robots-Tag":"noindex"}});
}

// The linked task can trigger a bounded refresh without personal credentials.
export async function POST() {
  const now=Date.now();
  try {
    const db=getDb();
    const lease=await db.insert(couponSync).values({id:1,availableAt:now+15*60_000})
      .onConflictDoUpdate({target:couponSync.id,set:{availableAt:now+15*60_000},setWhere:lt(couponSync.availableAt,now)})
      .returning({id:couponSync.id});
    if (!lease.length) return result(true);
    const due=await db.select().from(trackedCoupons).where(and(isNull(trackedCoupons.hit),lte(trackedCoupons.nextCheckAt,now)))
      .orderBy(asc(trackedCoupons.nextCheckAt)).limit(8);
    const feeds=new Map<string,ReturnType<typeof readLeague>>();
    for (const coupon of due) {
      const previous=new Map((coupon.outcomes??[]).map(outcome=>[outcome.fixtureId,outcome]));
      const outcomes=await Promise.all(coupon.matches.map(async (match):Promise<MatchOutcome|null>=>{
        const prior=previous.get(match.fixtureId);
        const league=leagues.find(league=>league.id===match.leagueId&&canTrackLeague(league));
        if (!league) return prior??null;
        const key=league.id+":"+match.season;
        let pending=feeds.get(key);
        if (!pending) { pending=readLeague(league,match.season); feeds.set(key,pending); }
        try {
          const feed=await pending;
          const fixture=resolveFinishedLockedFixture(feed,match,coupon.savedAt,now);
          const source=fixture?.sourceUrl??feed.source.url;
          const conflict=(kind:NonNullable<MatchOutcome["conflict"]>["kind"],score?:MatchOutcome["score"],halfScore?:MatchOutcome["halfScore"],conflictSource=source):MatchOutcome|null=>{
            if (!prior) return null;
            const existing=prior.conflict;
            if (existing?.kind===kind&&existing.source===conflictSource&&
                existing.score?.join()===score?.join()&&existing.halfScore?.join()===halfScore?.join()) return prior;
            return {...prior,won:null,conflict:{kind,source:conflictSource,observedAt:now,score,halfScore}};
          };
          if (!fixture) return feed.fixtures.some(row=>row.id===match.fixtureId)?conflict("fixture"):prior??null;
          if (!canTrackFixture(league,fixture)) return conflict("regulation");
          if (!fixture.score||Date.parse(fixture.kickoff)+resultDelay>now||
              fixture.scoreObservedAt&&!(Date.parse(fixture.scoreObservedAt)<=now)) return prior??null;
          const score=fixture.score;
          if(prior&&prior.score.some((value,i)=>value!==score[i]))return conflict("score",score);
          const needsHalf=match.markets.some(needsHalfTime);
          let halfScore=needsHalf?consistentHalfScore(score,fixture.halfScore):undefined;
          let halfSource:string|undefined;
          if (needsHalf&&!halfScore&&feed.shotHistory) {
            const kickoff=Date.parse(fixture.kickoff);
            const candidates=feed.shotHistory.fixtures.filter(row=>(Date.parse(row.kickoff)===kickoff||corroboratedResultClock({fixture:row,feed},kickoff,now))&&
              !row.dateOnly&&!row.postponed&&!row.knockoutStage&&!row.promotionPlayoff&&row.regularTimeVerified!==false&&
              (!row.scoreObservedAt||Date.parse(row.scoreObservedAt)<=now)&&sameTeam(row.home,fixture.home)&&sameTeam(row.away,fixture.away)&&
              row.score?.[0]===score[0]&&row.score?.[1]===score[1]);
            if (candidates.length===1) {
              halfScore=consistentHalfScore(score,candidates[0].halfScore);
              if (halfScore) halfSource=feed.shotHistory.source;
            }
          }
          if (!halfScore&&prior?.conflict?.kind==="half") return prior;
          if (needsHalf&&!halfScore&&prior?.score.every((value,i)=>value===score[i])) {
            halfScore=consistentHalfScore(score,prior.halfScore);
            if (halfScore) halfSource=prior.halfSource??prior.source;
          }
          if(prior?.halfScore&&halfScore&&prior.halfScore.some((value,i)=>value!==halfScore[i]))return conflict("half",score,halfScore,halfSource??source);
          const won=settlement(match.markets,score,halfScore);
          return {fixtureId:match.fixtureId,score,won,source,...(halfScore?{halfScore}:{}),...(halfSource?{halfSource}:{})};
        } catch {
          return prior??null;
        }
      }));
      const known=outcomes.filter(outcome=>outcome!==null);
      const hit=known.length===coupon.matches.length&&known.every(outcome=>outcome.won!==null)
        ? known.every(outcome=>outcome.won===true) : null;
      const oldestDue=Math.max(...coupon.matches.map(match=>Date.parse(match.kickoff)))+resultDelay;
      const delay=now-oldestDue>7*24*hour?24*hour:2*hour;
      await db.update(trackedCoupons).set({outcomes:known.length?known:null,hit,nextCheckAt:now+delay})
        .where(and(eq(trackedCoupons.id,coupon.id),eq(trackedCoupons.nextCheckAt,coupon.nextCheckAt),isNull(trackedCoupons.hit)));
    }
    return result(true);
  } catch {
    return result(false,503);
  }
}
