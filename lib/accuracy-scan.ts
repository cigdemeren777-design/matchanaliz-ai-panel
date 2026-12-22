import manifest from "../app/data/accuracy-manifest.json";
import {dailyEvidence} from "../app/analysis/daily-outcome";
import {verifiedForward as savedResults} from "../app/data/verified-forward";
import {leagues} from "../app/analysis/league-catalog";
import {readLeague,seasonStart} from "../app/analysis/feed-source";
import {sameTeam} from "../app/analysis/fixtures";
import type {Feed,Fixture,Score} from "../app/analysis/fixtures";
import {accuracyDay,selectionKey,evaluateAccuracyMarket,evaluateVerifiedAccuracyMarket,couponAccuracyStatus,archiveGroup,monitoredMarkets} from "../app/analysis/accuracy";
import type {AccuracyObservation,AccuracyStatus} from "../app/analysis/accuracy";
import type {TrackedCoupon,LockedMatch} from "../app/analysis/tracking";
import {canTrackFixture,canTrackLeague,consistentHalfScore,needsHalfTime,resolveFinishedLockedFixture,resultDelay} from "../app/analysis/tracking";

type LockedRecord={id:string;league:string;leagueId?:string;season?:number;fixtureId?:string;home:string;away:string;day:string;kickoff?:string;lockedAt:string;markets:string[];probabilities?:Record<string,number>};
const legacySlugs:Record<string,string>={"Championship":"ENG_2_championship","League One":"ENG_3_league-one","League Two":"ENG_4_league-two","Super Lig":"TUR_1_super-lig"};
const rows=manifest.rows as LockedRecord[];
function scope(row:LockedRecord){
 const league=leagues.find(l=>row.leagueId?l.id===row.leagueId:l.name===row.league||l.slug===legacySlugs[row.league]);
 const season=row.season??seasonStart(new Date(row.day+'T12:00:00Z'));
 return {league,season};
}
export function archiveSelectionKey(row:LockedRecord,market:string,day=row.day){
 return selectionKey(row.home,row.away,day,market,row.leagueId??scope(row).league?.id??row.league);
}
export const accuracyModelGroups=[...new Set(rows.map(row=>{const s=scope(row);return (s.league?.id??'unknown:'+row.league)+':'+s.season;}))].sort().map(key=>rows.filter(row=>{const s=scope(row);return (s.league?.id??'unknown:'+row.league)+':'+s.season===key;}));
export const lockedAccuracyMatches=rows.length;
export class AccuracyFeeds {
 readonly pending=new Map<string,Promise<Feed|null>>();failures=0;
 async get(leagueId:string,season:number):Promise<Feed|null>{
  const key=leagueId+':'+season;let pending=this.pending.get(key);
  if(!pending){const league=leagues.find(l=>l.id===leagueId);pending=league?readLeague(league,season).catch(()=>{this.failures++;return null;}):Promise.resolve(null);this.pending.set(key,pending);}
  return pending;
 }
}
const validScore=(score:unknown):score is Score=>Array.isArray(score)&&score.length===2&&score.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99);
const validURL=(value:unknown)=>{try{return typeof value==='string'&&new URL(value).protocol==='https:';}catch{return false;}};
function knownArchiveResult(row:LockedRecord,asOf:number):{score:Score;actualKickoff?:string}|{excluded:true}|null{
 const result=(savedResults as Record<string,{status:string;score:string;source1:string;source2:string;checkedAt?:string;actualKickoff?:string}>)[row.id];
 if(!result||!validURL(result.source1)||!validURL(result.source2)||
    new URL(result.source1).hostname.replace(/^www\./,"")===new URL(result.source2).hostname.replace(/^www\./,"")||
    !result.checkedAt||!(Date.parse(result.checkedAt)<=asOf))return null;
 if(result.status==='excluded')return {excluded:true};
 if(result.status!=='verified')return null;
 const pair=result.score.match(/^(\d{1,2})\s*[-–:]\s*(\d{1,2})$/);if(!pair)return null;
 return {score:[Number(pair[1]),Number(pair[2])],actualKickoff:result.actualKickoff};
}
function sourceFixture(feed:Feed,home:string,away:string,day:string,kickoff?:string,fixtureId?:string):Fixture|null{
 const matches=feed.fixtures.filter(f=>{
  const time=Date.parse(f.kickoff);
  return Number.isFinite(time)&&!f.dateOnly&&!f.postponed&&!f.live&&accuracyDay(time)===day&&
   (!kickoff||time===Date.parse(kickoff))&&sameTeam(f.home,home)&&sameTeam(f.away,away);
 });
 // Names, orientation and timestamp still must agree when source IDs are reused.
 const byId=fixtureId?matches.filter(f=>f.id===fixtureId):[];
 if(matches.length>1&&new Set(matches.map(f=>JSON.stringify([f.kickoff,f.score,f.halfScore,f.counts]))).size>1)return null;
 return byId.length===1?byId[0]:matches.length===1?matches[0]:null;
}
export async function scanModelGroup(index:number,asOf:number,feeds:AccuracyFeeds):Promise<AccuracyObservation[]>{
 const group=accuracyModelGroups[index]??[],output:AccuracyObservation[]=[];
 for(const row of group){
  let fixture:Pick<Fixture,"score"|"halfScore"|"counts">|null=null,status:AccuracyStatus|undefined;
  let extraTimeScore:string|undefined,halfConflict=false,actualKickoff:string|undefined;
  const lockedAt=Date.parse(row.lockedAt);
  if(!Number.isFinite(lockedAt)||lockedAt>asOf||row.kickoff&&lockedAt>=Date.parse(row.kickoff))status='unverified';
  else if(row.day>accuracyDay(asOf)||row.kickoff&&Date.parse(row.kickoff)+resultDelay>asOf)status='pending';
  else if(archiveGroup(row.id)==="daily500"){
   const evidence=dailyEvidence(row.id,asOf);
   if(evidence?.record.status==="conflict")status="conflict";
   else if(evidence?.record.status==="postponed")status="unverified";
   else if(evidence?.outcome)fixture=evidence.outcome;
   else status="unverified";
   extraTimeScore=evidence?.record.extraTimeScore;
   actualKickoff=evidence?.record.actualKickoff;
  } else {
   const archive=knownArchiveResult(row,asOf);
   if(archive&&"excluded" in archive)status='unverified';
   else if(archive){
    fixture=archive;
    actualKickoff=archive.actualKickoff;
   }else if(archiveGroup(row.id)==="first500")status="unverified";
  }
  const playedAt=Date.parse(actualKickoff??"");
  if(actualKickoff&&!(playedAt>lockedAt&&playedAt+resultDelay<=asOf))status="unverified";
  const actualDay=Number.isFinite(playedAt)?accuracyDay(playedAt):row.day;
  const verifiedArchiveScore=Boolean(fixture?.score);
  if(fixture?.score&&archiveGroup(row.id)==='daily500'){
   const {league,season}=scope(row);
   const feed=league&&!league.cup&&!league.forecastUnsupported?await feeds.get(league.id,season):null;
   const actual=feed?sourceFixture(feed,row.home,row.away,actualDay,actualKickoff??row.kickoff,row.fixtureId):null;
   // A feed may contradict archived evidence. Additional period and count
   // figures enter the frozen audit only through its evidence ledger.
   if(actual?.score&&actual.regularTimeVerified!==false&&!actual.promotionPlayoff&&
      (!actual.scoreObservedAt||Date.parse(actual.scoreObservedAt)<=asOf)){
    const [home,away]=fixture.score;
    if(actual.score[0]===home&&actual.score[1]===away){
     const archivedHalf=consistentHalfScore(fixture.score,fixture.halfScore);
     const reportedHalf=consistentHalfScore(fixture.score,actual.halfScore);
     halfConflict=!!archivedHalf&&!!reportedHalf&&archivedHalf.some((n,i)=>n!==reportedHalf[i]);
    }
    else if(actual.score.join("-")!==extraTimeScore)status='conflict';
   }
  }
  if(!status&&!fixture){
   const {league,season}=scope(row);
   if(!league||league.cup||league.forecastUnsupported)status='unsupported';
   else{
    const feed=await feeds.get(league.id,season);
    if(!feed)status='unverified';
    else{
     const actual=sourceFixture(feed,row.home,row.away,row.day,row.kickoff,row.fixtureId);fixture=actual;
     if(!actual||actual.regularTimeVerified===false||actual.promotionPlayoff||Date.parse(actual.kickoff)<=lockedAt||
        actual.scoreObservedAt&&!(Date.parse(actual.scoreObservedAt)<=asOf))status='unverified';
     else if(Date.parse(actual.kickoff)+resultDelay>asOf)status='pending';
     else if(!actual.score)status='unverified';
    }
   }
  }
  const cohort=archiveGroup(row.id)??undefined;
  for(const market of row.markets){
   let outcome=status;
   if(!outcome&&fixture){
    const disputedHalf=halfConflict&&needsHalfTime(market);
    const grade=(verifiedArchiveScore?evaluateVerifiedAccuracyMarket:evaluateAccuracyMarket)(market,
     disputedHalf?{...fixture,halfScore:undefined}:fixture);
    outcome=disputedHalf&&grade==="unverified"?"conflict":grade;
   }
   const monitored=monitoredMarkets.find(item=>item.market===market);
   const probability=row.probabilities?.[market];
   const calibration=cohort==='daily500'&&verifiedArchiveScore&&monitored&&typeof probability==='number'
    ? {market:monitored.market,probability} : undefined;
   output.push({key:archiveSelectionKey(row,market,actualDay),status:outcome??"unverified",origin:'model',...(cohort?{group:cohort}:{}),...(calibration?{calibration}:{})});
  }
 }
 return output;
}
async function couponMatch(coupon:TrackedCoupon,match:LockedMatch,asOf:number,feeds:AccuracyFeeds):Promise<AccuracyObservation[]>{
 const kickoff=Date.parse(match.kickoff),day=Number.isFinite(kickoff)?accuracyDay(kickoff):'invalid';
 const keys=match.markets.map(market=>selectionKey(match.home,match.away,day,market,match.leagueId));
 let status:AccuracyStatus|undefined,fixture:Fixture|null=null;
 if(!Number.isFinite(kickoff)||!Number.isFinite(coupon.savedAt)||coupon.savedAt>=kickoff||coupon.savedAt>asOf)status='unverified';
 else if(kickoff+resultDelay>asOf)status='pending';
 else{
  const league=leagues.find(l=>l.id===match.leagueId);
  if(!league||!canTrackLeague(league))status='unsupported';
  else{
   const feed=await feeds.get(match.leagueId,match.season);
   const prior=coupon.outcomes?.filter(o=>o.fixtureId===match.fixtureId)??[];
   if(feed){
    fixture=resolveFinishedLockedFixture(feed,match,coupon.savedAt,asOf);
    if(!fixture?.score||!canTrackFixture(league,fixture)||Date.parse(fixture.kickoff)+resultDelay>asOf||fixture.scoreObservedAt&&!(Date.parse(fixture.scoreObservedAt)<=asOf))status='unverified';
    else if(prior.length===1&&(prior[0].score.some((n,i)=>n!==fixture!.score![i])||
      prior[0].halfScore&&fixture.halfScore&&prior[0].halfScore.some((n,i)=>n!==fixture!.halfScore![i])))status='conflict';
    else if(prior.length===1&&prior[0].conflict&&(prior[0].conflict.kind!=="fixture"||Date.parse(fixture.kickoff)===kickoff))status='conflict';
    else if(prior.length===1&&!fixture.halfScore&&validURL(prior[0].halfSource??prior[0].source))
      fixture={...fixture,halfScore:consistentHalfScore(fixture.score,prior[0].halfScore)};
   }
   else{
    // These are server-written historical outcomes, not screenshot/user claims.
    if(prior.length===1&&prior[0].conflict)status='conflict';
    else if(prior.length===1&&validScore(prior[0].score)&&validURL(prior[0].source))fixture={id:match.fixtureId,home:match.home,away:match.away,kickoff:match.kickoff,score:prior[0].score,halfScore:prior[0].halfScore};
    else status='unverified';
   }
  }
 }
 return match.markets.map((market,i)=>({key:keys[i],status:status??evaluateAccuracyMarket(market,fixture!),origin:'model',group:'personal'}));
}
export async function scanTrackedCoupon(coupon:TrackedCoupon,asOf:number,feeds:AccuracyFeeds):Promise<AccuracyObservation[]>{
 const selections=(await Promise.all(coupon.matches.map(match=>couponMatch(coupon,match,asOf,feeds)))).flat();
 const key='coupon:'+JSON.stringify([...new Set(selections.map(row=>row.key))].sort());
 return [{key,status:couponAccuracyStatus(selections.map(row=>row.status)),origin:'coupon'},...selections];
}
