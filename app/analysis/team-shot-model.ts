import {formSample,blendWindow} from "./form-window";
import {sameTeam, teamKey} from "./fixtures";
import type {Candidate, Fixture, Score} from "./fixtures";
import type {CountHistory, ShotFormMatch} from "./count-history";
import {contextualCountDistribution,countCalibrationFrom} from "./count-calibration";
import {strengthCountMass} from "./strength-counts";
import {pastStrength} from "./past-strength";
import {conflictingFinalSource} from "./final-counts";

const valid = (value: unknown): value is Score =>
  Array.isArray(value) && value.length === 2 && value.every(count => Number.isInteger(count) && count >= 0 && count <= 99);

// Sides are evaluated against their own venue average. Existing regions also
// compare the longer window against the previous short-window forecast.
const publishedProfiles: Readonly<Record<string,{sides:readonly number[]; shortHistory?:true}>> = {
  "ENG_1_premier-league": {sides:[0,1]},
  "ENG_2_championship": {sides:[1]},
  "ENG_3_league-one": {sides:[0]},
  "ENG_5_national-league": {sides:[0]},
  "SCO_2_championship": {sides:[0],shortHistory:true},
  "SCO_3_league-one": {sides:[0,1]},
  "GER_1_bundesliga": {sides:[0]},
  "ITA_1_serie-a": {sides:[0,1]},
  "ESP_1_la-liga": {sides:[0,1]},
  "FRA_1_ligue-1": {sides:[0,1]},
};
const contextualShotLeagues=new Set(["ENG_1_premier-league","GER_1_bundesliga","ITA_1_serie-a","ESP_1_la-liga","FRA_1_ligue-1"]);

export function teamShotSideValidated(slug: string, side: number) {
  return Object.hasOwn(publishedProfiles, slug) && publishedProfiles[slug].sides.includes(side);
}

const sides = [0, 1] as const;
const modelThreshold = 4;
const adjustedDistributionWeight = .75;
export const teamShotThresholds = [1,2,3,4,5,6,7,8,9,10] as const;
const countHits = (counts: readonly number[], threshold = modelThreshold) => counts.filter(count => count >= threshold).length;

export function teamShotFrequencies(counts:readonly number[]) {
  return counts.length ? teamShotThresholds.map(threshold=>countHits(counts,threshold)/counts.length) : null;
}

function adjustedShotThresholds(league: readonly number[], attack: readonly number[], defense: readonly number[], fourPlus: number) {
  const sum = (counts: readonly number[]) => counts.reduce((total,count)=>total+count,0);
  const leagueMean = sum(league)/league.length;
  const teamMean = (counts: readonly number[]) => (sum(counts)+4*leagueMean)/(counts.length+4);
  const target = (teamMean(attack)+teamMean(defense))/2;
  const histogram = new Map<number,number>();
  for (const count of league) histogram.set(count,(histogram.get(count)??0)+1);
  const weight = (count:number, frequency:number, tilt:number) => frequency*Math.exp(count*tilt);

  // Tilt the observed count distribution towards the team and opponent mean.
  let low=-2, high=2;
  for (let step=0;step<22;step++) {
    const tilt=(low+high)/2;
    let mass=0, moments=0;
    for (const [count,frequency] of histogram) {
      const weighted=weight(count,frequency,tilt);
      mass+=weighted;
      moments+=count*weighted;
    }
    if (moments/mass<target) low=tilt;
    else high=tilt;
  }
  const tilted=Array.from(histogram,([count,frequency])=>({count,mass:weight(count,frequency,(low+high)/2)}));
  const mass=tilted.reduce((total,row)=>total+row.mass,0);
  const tail = (threshold:number) => {
    const above=tilted.reduce((total,row)=>row.count>=threshold?total+row.mass:total,0);
    return (above/mass*league.length+1)/(league.length+2);
  };
  // Preserve the established 4+ forecast. Use the new distribution within
  // each side of that boundary to keep every displayed probability coherent.
  const split=tail(modelThreshold);
  return teamShotThresholds.map(threshold=>{
    if (threshold===modelThreshold) return fourPlus;
    const probability=tail(threshold);
    return threshold<modelThreshold
      ? fourPlus+(1-fourPlus)*(probability-split)/(1-split)
      : fourPlus*probability/split;
  });
}

function shotHistory(candidate: Candidate, now: number) {
  const {fixture, feed} = candidate;
  const kickoff = Date.parse(fixture.kickoff);
  if (feed.league.cup || fixture.dateOnly || !Number.isFinite(kickoff) || !Number.isFinite(now)) return [];

  // The replay excludes all matches on the prediction day, even if they were scheduled earlier.
  const asOf = Math.min(now, kickoff);
  const cutoffDay = new Date(asOf).toISOString().slice(0, 10);
  const cutoff = asOf - 3 * 60 * 60_000;
  type CompletedShotMatch = Fixture & {score: Score; shots: Score};
  const history = new Map<string,{score:Score; match?:CompletedShotMatch}>();
  const conflicts = new Set<string>();
  for (const row of feed.shotHistory?.fixtures ?? feed.fixtures) {
    const playedAt = Date.parse(row.kickoff);
    if (row.id === fixture.id || row.dateOnly || (row.statisticsObservedAt&&row.statisticsObservedAt>asOf) || row.kickoff.slice(0, 10) >= cutoffDay || !(playedAt <= cutoff) ||
        (row.scoreObservedAt && !(Date.parse(row.scoreObservedAt) <= asOf))) continue;
    const key = JSON.stringify([playedAt,teamKey(row.home),teamKey(row.away)]);
    if (row.neutral || row.promotionPlayoff || row.knockoutStage || row.live || row.postponed || row.regularTimeVerified === false) {
      conflicts.add(key);
      continue;
    }
    const {score,shots}=row;
    if (!valid(score)) continue;
    const match=valid(shots)?{...row,score,shots}:undefined;
    const previous = history.get(key);
    if (!previous) history.set(key,{score,match});
    else if (sides.some(side=>previous.score[side]!==score[side] ||
        (previous.match && match && previous.match.shots[side]!==match.shots[side]))) conflicts.add(key);
    else if (!previous.match && match) previous.match=match;
  }
  return [...history].flatMap(([key,{match}])=>match && !conflicts.has(key)?[match]:[])
    .sort((a,b)=>Date.parse(a.kickoff)-Date.parse(b.kickoff));
}

/** Same venue, opponent and league sample for every cumulative shot line. */
export function teamShotForecast(candidate:Candidate,now:number,goals?:Score,referenceOnly=false) {
  const {fixture,feed} = candidate;
  if (fixture.neutral || fixture.promotionPlayoff || fixture.knockoutStage || fixture.postponed || fixture.regularTimeVerified === false) return null;
  const history = shotHistory(candidate, now);
  if (history.length < 30) return null;
  const slug = feed.league.slug;
  const extended = Object.hasOwn(publishedProfiles, slug) && !publishedProfiles[slug].shortHistory;
  const window = extended ? 12 : 5;
  const prior = extended ? 4 : 8;
  const strength=!referenceOnly&&goals&&pastStrength(candidate,now);
  const context=goals&&Math.min(now,Date.parse(fixture.kickoff))>=countCalibrationFrom&&contextualShotLeagues.has(slug)
    ?history.map(row=>({...row,counts:row.shots})):null;

  type Estimate={team:string;opponent:string;probability:number;probabilities:number[];
    strengthAdjusted?:true;calibrated?:true;baselineProbability?:number;attack:number[];defense:number[];leagueMatches:number};
  return sides.map((side):Estimate|null => {
    const attackingTeam = side === 0 ? fixture.home : fixture.away;
    const defendingTeam = side === 0 ? fixture.away : fixture.home;
    const attack = history.filter(row => sameTeam(side === 0 ? row.home : row.away, attackingTeam))
      .slice(-window).map(row => row.shots[side]);
    const defense = history.filter(row => sameTeam(side === 0 ? row.away : row.home, defendingTeam))
      .slice(-window).map(row => row.shots[side]);
    if (attack.length < 3 || defense.length < 3) return null;

    const leagueCounts = history.map(row => row.shots[side]);
    const empirical = teamShotThresholds.map(threshold=>{
      const baseline = (countHits(leagueCounts,threshold) + 1) / (leagueCounts.length + 2);
      const estimate = (counts: number[]) => (countHits(counts,threshold) + prior * baseline) / (counts.length + prior);
      return (estimate(attack) + estimate(defense)) / 2;
    });
    const anchor = teamShotThresholds.indexOf(modelThreshold);
    const probability = empirical[anchor];
    const adjusted = adjustedShotThresholds(leagueCounts,attack,defense,probability);
    const baseline = empirical.map((value,index)=>index===anchor?value:
      (1-adjustedDistributionWeight)*value+adjustedDistributionWeight*adjusted[index]);
    const mass=[1-baseline[0],...baseline.map((p,i)=>p-(baseline[i+1]??0))];
    const updated=context&&goals&&teamShotSideValidated(slug,side)
      ? contextualCountDistribution(mass,context,fixture,baseline.reduce((sum,p)=>sum+p,0),goals,side):null;
    const adjustedMass=strength&&goals?strengthCountMass(history,fixture,goals,strength,"shots",mass,side):null;
    const distribution=adjustedMass&&side===1?blendWindow(adjustedMass,
      formSample(slug,"awayShots",fixture,feed.shotHistory?.fixtures??feed.fixtures,now)):adjustedMass??updated;
    const probabilities=distribution?teamShotThresholds.map(n=>Math.min(1,distribution.slice(n).reduce((sum,p)=>sum+p,0))):baseline;
    return {team: attackingTeam, opponent: defendingTeam, probability:probabilities[anchor], probabilities,
      ...(adjustedMass?{strengthAdjusted:true as const,calibrated:true as const,
        baselineProbability:updated?updated.slice(modelThreshold).reduce((sum,p)=>sum+p,0):probability}:
        updated?{calibrated:true as const,baselineProbability:probability}:{}),
      attack, defense, leagueMatches: history.length};
  });
}

type ShotResult = {status:"verified"; counts:Score; source:string;sources?:string[]} | {status:"conflict"; sources:string[]};

export function finalTeamShots({fixture, feed}: Candidate, now: number, espn: CountHistory | null): ShotResult | null {
  const kickoff = Date.parse(fixture.kickoff);
  if (fixture.dateOnly || fixture.live || fixture.postponed || fixture.regularTimeVerified===false ||
      !Number.isFinite(kickoff) || !Number.isFinite(now) || kickoff + 2 * 3_600_000 > now) return null;
  const reports: {counts:Score; source:string}[] = [];
  if (espn?.finalShots && /^\d+$/.test(espn.finalShots.id) && valid(espn.finalShots.counts)) {
    reports.push({counts:espn.finalShots.counts,source:espnShotSource(espn.finalShots.id)});
  }
  const needsRegulation = feed.league.cup || fixture.promotionPlayoff || fixture.knockoutStage;
  const fromFeed = (row:Fixture, fallback:string) => {
    if (row.dateOnly || row.live || row.postponed || row.regularTimeVerified === false ||
        ((needsRegulation || row.promotionPlayoff || row.knockoutStage) && row.regularTimeVerified !== true) ||
        (row.scoreObservedAt && !(Date.parse(row.scoreObservedAt) <= now)) ||
        (row.statisticsObservedAt && row.statisticsObservedAt>now) ||
        !valid(row.score) || !valid(row.shots)) return;
    reports.push({counts:row.shots,source:row.statisticsSourceUrl??row.sourceUrl??fallback});
  };
  fromFeed(fixture,feed.source.url);
  const archive=feed.shotHistory;
  if (archive) for (const row of archive.fixtures) {
    if (Date.parse(row.kickoff) === kickoff && sameTeam(row.home,fixture.home) && sameTeam(row.away,fixture.away) &&
        (!fixture.score || fixture.score.every((value,side)=>value===row.score?.[side]))) fromFeed(row,archive.source);
  }
  if (((fixture.disputedFields??0)&2)&&(!feed.details||feed.details.observedAt<=now)) {
    const refs=[feed.source.url,fixture.statisticsSourceUrl,fixture.statisticsCorroborationUrl,feed.details?.source,feed.details?.corroboration];
    return {status:"conflict",sources:[...new Set(refs.filter((s):s is string=>!!s))]};
  }
  const first=reports[0];
  if (!first) return null;
  const disputed=conflictingFinalSource(fixture,espn,now);
  const sources=[...new Set([...reports.map(report=>report.source),...(disputed?[disputed]:[])])];
  if (disputed||reports.some(report=>report.counts.some((count,side)=>count!==first.counts[side]))) {
    return {status:"conflict",sources};
  }
  return {status:"verified",...first,...(sources.length>1?{sources}:{})};
}

function mergeShotForm(rows:ShotFormMatch[], cutoff:number, team:string) {
  const dated=rows.flatMap(row=>{
    const kickoff=Date.parse(row.kickoff);
    const recordedTeam=row.side===0?row.home:row.away;
    const opponent=row.side===0?row.away:row.home;
    return kickoff<=cutoff && (row.side===0||row.side===1) && Number.isInteger(row.count) &&
      row.count>=0 && row.count<=99 && (!recordedTeam||sameTeam(recordedTeam,team)) &&
      (!opponent||!sameTeam(opponent,team)) ? [{row,kickoff,opponent}] : [];
  }).sort((a,b)=>a.kickoff-b.kickoff);
  const groups:(typeof dated)[]=[];
  for (const observation of dated) {
    const previous=groups.at(-1);
    if (previous && observation.kickoff-previous[0].kickoff<=5*60_000) previous.push(observation);
    else groups.push([observation]);
  }
  return groups.flatMap(group=>{
    const first=group[0];
    const opponent=group.find(item=>item.opponent)?.opponent;
    if (group.at(-1)!.kickoff!==first.kickoff && group.some(item=>!item.opponent)) return [];
    if (group.some(item=>item.row.count!==first.row.count || item.row.side!==first.row.side ||
        (opponent && item.opponent && !sameTeam(opponent,item.opponent)))) return [];
    return [first.row];
  });
}

export function teamShotReferences(candidate: Candidate, now: number, espn: CountHistory | null,
    supplemental: readonly (CountHistory|null)[] = []) {
  const {fixture, feed} = candidate;
  const history = shotHistory(candidate, now);
  const source = feed.shotHistory?.source ?? feed.source.url;
  const cutoff = Math.min(now, Date.parse(fixture.kickoff)) - 2 * 3_600_000;
  return sides.map(side => {
    const team = side === 0 ? fixture.home : fixture.away;
    const local = history.flatMap<ShotFormMatch>(row => {
      const home = sameTeam(row.home, team), away = sameTeam(row.away, team);
      if (home === away) return [];
      const venue = home ? 0 : 1;
      return [{id:row.id,kickoff:row.kickoff,home:row.home,away:row.away,side:venue,
        count:row.shots[venue],sourceUrl:row.statisticsSourceUrl??row.sourceUrl??source}];
    });
    const remote=[espn,...supplemental].flatMap(history=>history?.shotForm?.[side]??[]);
    const combined=mergeShotForm([...remote,...local],cutoff,team);
    const venue=fixture.neutral?[]:combined.filter(row=>row.side===side).slice(-5);
    const recent=combined.slice(-5);
    const selected=venue.length>=3||venue.length>=recent.length?venue:recent;
    const last=selected.at(-1);
    if (last) {
      const counts=selected.map(row=>row.count);
      return {scope:selected===venue?"venue":"recent",hits:countHits(counts),total:counts.length,
        source:last.sourceUrl??espnShotSource(last.id),counts} as const;
    }
    if (fixture.neutral || !history.length) return null;
    return {scope: "league", hits: countHits(history.map(row => row.shots[side])), total: history.length, source} as const;
  });
}

function espnShotSource(id: string) {
  return "https://www.espn.com/soccer/match/_/gameId/" + id;
}
