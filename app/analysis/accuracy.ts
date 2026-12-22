import {marketById} from "./score-markets";
import {readCountPair,readFirstHalfCorners} from "./count-source-fields";
import {teamKey} from "./fixtures";
import type {Fixture,Score} from "./fixtures";
export type AccuracyStatus="correct"|"incorrect"|"pending"|"unverified"|"unsupported"|"conflict";
export type AccuracyGroup="personal"|"first500"|"daily500";
export const monitoredMarkets = [
 {market:"over-1.5",label:"Maç 1,5 gol üstü"},
 {market:"1x",label:"Çifte şans 1X"},
 {market:"iy-over-0.5",label:"İlk yarı 0,5 gol üstü"},
 {market:"x2",label:"Çifte şans X2"},
] as const;
type MonitoredMarket = typeof monitoredMarkets[number]["market"];
export type AccuracyObservation={key:string;status:AccuracyStatus;origin:"coupon"|"model";group?:AccuracyGroup; calibration?:{market:MonitoredMarket;probability:number}};
/** Locked archive cohort is decided by the frozen record id, never by date or model output. */
export const archiveGroup=(id:string):AccuracyGroup|null=>/^TEST-\d{4}$/.test(id)?"first500":/^DAILY-\d{4}$/.test(id)?"daily500":null;
export type AccuracyTotals={total:number;correct:number;incorrect:number;pending:number;unverified:number;unsupported:number;conflict:number;rate:number|null};
export type AccuracyPage={accountScope:string;asOf:number;observations:AccuracyObservation[];scanned:number;next:{phase:"coupons"|"model";cursor:string}|null;sourceFailures:number};
export function accuracyTotals(rows:AccuracyObservation[]):AccuracyTotals{
 const unique=new Map<string,AccuracyObservation>();
 for(const row of rows){const prior=unique.get(row.key);if(!prior){unique.set(row.key,row);continue;}
  if(prior.status===row.status)continue;
  const settled=(s:AccuracyStatus)=>s==="correct"||s==="incorrect";
  if(prior.status==="conflict"||row.status==="conflict"||settled(prior.status)&&settled(row.status))unique.set(row.key,{...row,status:"conflict"});
  else if(settled(row.status))unique.set(row.key,row);
 }
 const result:AccuracyTotals={total:unique.size,correct:0,incorrect:0,pending:0,unverified:0,unsupported:0,conflict:0,rate:null};
 for(const row of unique.values())result[row.status]++;
 const n=result.correct+result.incorrect;result.rate=n?result.correct/n:null;return result;
}
export function dailyCalibration(rows: AccuracyObservation[]) {
 return monitoredMarkets.map(({market,label})=>{
  const unique = new Map<string, AccuracyObservation>();
  const inconsistent = new Set<string>();
  for(const row of rows){
   if(row.origin!=="model"||row.group!=="daily500"||row.calibration?.market!==market)continue;
   const previous=unique.get(row.key);
   if(previous&&(previous.status!==row.status||previous.calibration?.probability!==row.calibration.probability))inconsistent.add(row.key);
   unique.set(row.key,row);
  }
  let count=0, hits=0, probability=0, squaredError=0, negativeLogLikelihood=0;
  for(const row of unique.values()){
   const p=row.calibration?.probability;
   if(inconsistent.has(row.key)||p===undefined||!Number.isFinite(p)||p<0||p>1||
       (row.status!=="correct"&&row.status!=="incorrect"))continue;
   count++;
   const outcome=Number(row.status==="correct");
   hits+=outcome;
   probability+=p;
   squaredError+=(p-outcome)**2;
   negativeLogLikelihood-=Math.log(Math.max(1e-8,outcome?p:1-p));
  }
  return {market,label,count,hits,meanProbability:count?probability/count:null,hitRate:count?hits/count:null,
   brier:count?squaredError/count:null,logLoss:count?negativeLogLikelihood/count:null};
 });
}
export const accuracyDay=(time:number)=>new Date(time+3*3600000).toISOString().slice(0,10);
export function selectionKey(home:string,away:string,day:string,market:string,leagueId?:string){
 return JSON.stringify([day,teamKey(home),teamKey(away),market,leagueId??null]);
}
const validScore=(value:unknown):value is Score=>Array.isArray(value)&&value.length===2&&value.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99);
/** Evaluate the frozen selection, never today's recomputed model prediction. */
export function evaluateAccuracyMarket(market:string,fixture:Pick<Fixture,"score"|"halfScore"|"counts">):AccuracyStatus{
 const count=market.match(/^count:(corners|cornersFirstHalf):(under|over):(\d+(?:\.5)?)$/);
 if(count){
  const fields=fixture.counts??{};
  const values=count[1]==="corners"?readCountPair(fields,"corners"):readFirstHalfCorners(fields);
  if(!values)return "unverified";
  const line=Number(count[3]);if(line%1!==.5)return "unsupported";
  const total=values[0]+values[1];return (count[2]==="over"?total>line:total<line)?"correct":"incorrect";
 }
 const rule=marketById.get(market);if(!rule||rule.segment==="rest")return "unsupported";
 if(!validScore(fixture.score))return "unverified";
 if(rule.segment==="full")return rule.test(fixture.score)?"correct":"incorrect";
 if(!validScore(fixture.halfScore)||fixture.halfScore.some((n,i)=>n>fixture.score![i]))return "unverified";
 const second:Score=[fixture.score[0]-fixture.halfScore[0],fixture.score[1]-fixture.halfScore[1]];
 const hit=rule.segment==="first"?rule.test(fixture.halfScore):rule.segment==="second"?rule.test(second):rule.combined?.(fixture.halfScore,second,fixture.score);
 return hit===undefined?"unsupported":hit?"correct":"incorrect";
}

/** A verified final can settle an early market when every feasible half-time score agrees. */
export function evaluateVerifiedAccuracyMarket(market:string,fixture:Pick<Fixture,"score"|"halfScore"|"counts">):AccuracyStatus {
 const status=evaluateAccuracyMarket(market,fixture);
 const rule=marketById.get(market);
 if(status!=="unverified"||rule?.segment!=="first"||fixture.halfScore||!validScore(fixture.score))return status;
 const [home,away]=fixture.score;
 const hit=rule.test([0,0]);
 for(let h=0;h<=home;h++)for(let a=0;a<=away;a++)if(rule.test([h,a])!==hit)return status;
 return hit?"correct":"incorrect";
}
export function couponAccuracyStatus(rows:AccuracyStatus[]):AccuracyStatus{
 if(!rows.length)return "unsupported";
 // A full-coupon percentage is measured only after every frozen leg is resolved.
 for(const status of ["conflict","unsupported","unverified","pending"] as const)if(rows.includes(status))return status;
 return rows.every(status=>status==="correct")?"correct":"incorrect";
}
