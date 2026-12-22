import {z} from "zod";
import {marketById} from "./score-markets";
import {championsLeagueSlug} from "./champions-league";
import {europeanLeaguePhaseFor} from "./european-league-phase";
import {sameTeam} from "./fixtures";
import type {Feed,Fixture,League,Score} from "./fixtures";
import {corroboratedResultClock} from "./measured-xg";

export const trackingThreshold = 0.4;
export const minimumCalibration = 30;
export const resultDelay = 120 * 60_000;

export function canTrackLeague(league:League) {
  return !league.forecastUnsupported&&(!league.cup||league.slug===championsLeagueSlug||!!europeanLeaguePhaseFor(league.slug));
}
export function canTrackFixture(league:League,fixture:Fixture) {
  if(!canTrackLeague(league)||fixture.dateOnly||fixture.promotionPlayoff||fixture.regularTimeVerified===false)return false;
  if(!league.cup)return true;
  const phase=league.slug===championsLeagueSlug?fixture.championsLeaguePhase:fixture.europeanLeaguePhase;
  return phase===true&&(!fixture.score||fixture.regularTimeVerified===true);
}

export const trackingInput = z.object({
  manual: z.literal(true).optional(),
  matches:z.array(z.object({
    leagueId:z.string().min(1).max(80),
    season:z.number().int().min(2020).max(2100),
    fixtureId:z.string().min(1).max(300),
    markets:z.array(z.string().max(80).refine(isTrackableMarket)).min(1).max(4),
  })).min(1).max(3).superRefine((matches,context)=>{
    if (new Set(matches.map(match=>match.fixtureId)).size!==matches.length ||
        matches.reduce((total,match)=>total+match.markets.length,0)>4) {
      context.addIssue({code:"custom",message:"Kupon seçimleri geçersiz"});
    }
  }),
});

export type TrackingInput = z.infer<typeof trackingInput>;
export type LockedMatch = TrackingInput["matches"][number] & {
  home:string; away:string; kickoff:string;
  probabilities?:Record<string,number>;
};

export function resolveLockedFixture(fixtures:readonly Fixture[],match:LockedMatch):Fixture|null {
  const kickoff=Date.parse(match.kickoff);
  if(!Number.isFinite(kickoff))return null;
  const candidates=fixtures.filter(fixture=>fixture.id===match.fixtureId);
  if(candidates.length!==1)return null;
  const [fixture]=candidates;
  return !fixture.dateOnly&&Date.parse(fixture.kickoff)===kickoff&&sameTeam(fixture.home,match.home)&&sameTeam(fixture.away,match.away)?fixture:null;
}

export function resolveFinishedLockedFixture(feed:Feed,match:Pick<LockedMatch,"fixtureId"|"kickoff"|"home"|"away">,lockedAt:number,now:number) {
  const kickoff=Date.parse(match.kickoff);
  const candidates=feed.fixtures.filter(fixture=>fixture.id===match.fixtureId);
  if(candidates.length!==1||!Number.isFinite(lockedAt))return null;
  const [fixture]=candidates;
  const current=Date.parse(fixture.kickoff);
  if(fixture.dateOnly||fixture.postponed||!sameTeam(fixture.home,match.home)||!sameTeam(fixture.away,match.away)||
     !(lockedAt<Math.min(kickoff,current)))return null;
  if(current===kickoff)return fixture;
  return corroboratedResultClock({fixture,feed},kickoff,now)?fixture:null;
}
export type MatchOutcome = {fixtureId:string; score:Score; won:boolean|null; source:string; halfScore?:Score; halfSource?:string;
  conflict?:{kind:"fixture"|"regulation"|"score"|"half";source:string;observedAt:number;score?:Score;halfScore?:Score}};
export type TrackedCoupon = {
  id:string; savedAt:number; matches:LockedMatch[]; probability:number; modelVersion:string;
  calibrated:number|null; outcomes:MatchOutcome[]|null; hit:boolean|null;
};
type Observation = Pick<TrackedCoupon,"probability"|"calibrated"> & {hit:boolean};

export function isTrackableMarket(id:string) {
  const segment = marketById.get(id)?.segment;
  return segment!==undefined && segment!=="rest";
}

export function needsHalfTime(id:string) {
  return isTrackableMarket(id) && marketById.get(id)?.segment!=="full";
}

export function consistentHalfScore(score:Score, halfScore?:Score) {
  return halfScore && halfScore.length===2 && halfScore.every((goals,side)=>
    Number.isInteger(goals) && goals>=0 && goals<=score[side]) ? halfScore : undefined;
}

export function settlement(markets:string[],score:Score,halfScore?:Score):boolean|null {
  if (!markets.length || !markets.every(isTrackableMarket)) return null;
  const first = consistentHalfScore(score,halfScore);
  const second:Score|undefined = first ? [score[0]-first[0],score[1]-first[1]] : undefined;
  if (!first && markets.some(needsHalfTime)) return null;
  return markets.every(id=>{
    const rule = marketById.get(id)!;
    switch(rule.segment) {
      case "first": return rule.test(first!);
      case "second": return rule.test(second!);
      case "combined": return rule.combined!(first!,second!,score);
      default: return rule.test(score);
    }
  });
}

export function calibrationBand(probability:number) {
  return Math.max(0,Math.min(5,Math.floor((probability-0.4)*10+1e-10)));
}

export function learnedProbability(probability:number, observations:(Observation & {matches:Pick<LockedMatch,"fixtureId">[]})[]) {
  if (probability<trackingThreshold) return null;
  const seen=new Set<string>();
  const comparable=observations.filter(row=>{
    if (row.probability<trackingThreshold||calibrationBand(row.probability)!==calibrationBand(probability)||row.matches.some(match=>seen.has(match.fixtureId))) return false;
    row.matches.forEach(match=>seen.add(match.fixtureId));
    return true;
  });
  if (comparable.length<minimumCalibration) return null;
  const residual=comparable.reduce((total,row)=>total+Number(row.hit)-row.probability,0);
  return Math.min(.99,Math.max(.01,probability+residual/(comparable.length+30)));
}

export function trackingMetrics(observations:Observation[]) {
  let hits=0, brier=0, calibratedBrier=0, baselineBrier=0, calibrationN=0;
  for (const {hit,probability,calibrated} of observations) {
    hits+=Number(hit);
    const error=(probability-Number(hit))**2;
    brier+=error;
    if (calibrated!==null) {
      calibrationN++;
      baselineBrier+=error;
      calibratedBrier+=(calibrated-Number(hit))**2;
    }
  }
  return {n:observations.length,hits,brier:observations.length?brier/observations.length:null,
    calibrationN,baselineBrier:calibrationN?baselineBrier/calibrationN:null,
    calibratedBrier:calibrationN?calibratedBrier/calibrationN:null};
}

export function trackedCouponSummary(coupons: TrackedCoupon[]) {
  const sizes = new Map<number,{matches:number; played:number; hits:number; expectedHits:number}>();
  const selections = new Map<string,{market:string; result:boolean|null; forecast?:{p:number; at:number}}>();
  for (const coupon of coupons) {
    if (coupon.hit === null || !Number.isFinite(coupon.probability) || coupon.probability < 0 || coupon.probability > 1) continue;
    const matches = coupon.matches.length;
    const size = sizes.get(matches) ?? {matches, played:0, hits:0, expectedHits:0};
    size.played++;
    size.hits += Number(coupon.hit);
    size.expectedHits += coupon.probability;
    sizes.set(matches,size);
    for (const match of coupon.matches) {
      const final = coupon.outcomes?.find(row=>row.fixtureId===match.fixtureId);
      if (!final||final.conflict) continue;
      for (const market of match.markets) {
        const result = settlement([market],final.score,final.halfScore);
        if (result === null) continue;
        const key = JSON.stringify([match.leagueId,match.season,match.fixtureId,market]);
        const prior = selections.get(key);
        const selection = prior ?? {market,result};
        if (selection.result !== result) selection.result = null;
        const p = match.probabilities?.[market];
        if (typeof p === "number" && Number.isFinite(p) && p >= 0 && p <= 1 &&
          (!selection.forecast || coupon.savedAt < selection.forecast.at)) selection.forecast = {p,at:coupon.savedAt};
        selections.set(key,selection);
      }
    }
  }
  const markets = new Map<string,{market:string; played:number; misses:number}>();
  const calibration = new Map<string,{market:string; played:number; hits:number; expectedHits:number}>();
  for (const {market,result,forecast} of selections.values()) {
    if (result === null) continue;
    const row = markets.get(market) ?? {market,played:0,misses:0};
    row.played++;
    row.misses += Number(!result);
    markets.set(market,row);
    if (forecast) {
      const sample = calibration.get(market) ?? {market,played:0,hits:0,expectedHits:0};
      sample.played++;
      sample.hits += Number(result);
      sample.expectedHits += forecast.p;
      calibration.set(market,sample);
    }
  }
  return {
    sizes:[...sizes.values()].sort((a,b)=>a.matches-b.matches),
    misses:[...markets.values()].filter(row=>row.misses>0)
      .sort((a,b)=>b.misses-a.misses||b.played-a.played||a.market.localeCompare(b.market)).slice(0,5),
    calibration:[...calibration.values()].sort((a,b)=>b.played-a.played||a.market.localeCompare(b.market)),
  };
}
