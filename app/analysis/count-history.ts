import type {EspnEvent, EspnSummary,EspnCommentaryPlay} from "./match-insights";
import {sameTeam,teamKey} from "./fixtures";
import type {DetailSourceIssue} from "./detail-source";
import type {SourceStorageUsage} from "./source-data-types";
import {samePhaseCardFixture} from "./champions-league-cards";
import type {PhaseCardEvidence} from "./champions-league-cards";
import {matchReferee} from "./referee-profile";
import type {MatchReferee,RefereeProfile} from "./referee-profile";

type Pair = [number, number];

export type CountHistoryMatch = {
  id: string;
  sourceUrl?:string;
  corroborationUrl?:string;
  kickoff: string;
  competition: string;
  referee?:MatchReferee;
  home: string;
  away: string;
  yellow: Pair | null;
  red: Pair | null;
  corners: Pair | null;
  shotsOnTarget?: Pair;
  cornersFirstHalf: number | null;
  cardsFirstHalf?: number | null;
  periodSourceUrl?: string;
  periodObservedAt?: number;
  cardsFirstHalfDetails?:CardVerification;
  firstHalfByTeam: Pair | null;
  crosses: Pair | null;
  blocks: Pair | null;
  firstHalfBlocks: Pair | null;
  crossChances: CrossChance[];
  directCrossCorners: CornerCause[];
};

type CrossChance = {team: number; player: string; wide: boolean; period: number};
type CornerCause = {team: number; period: number};
export type RecentCountMatch = {
  id: string;
  sourceUrl?:string;
  kickoff: string;
  competition: string;
  home: string;
  away: string;
  side: 0 | 1;
  stats: CountHistoryMatch | null;
  conflict?:true;
};

export type CountHistory = {
  status: "ready" | "unmatched" | "unavailable";
  domestic?:true;
  sourceLabel?:string;
  teams?: [CountHistoryMatch[], CountHistoryMatch[]];
  partial?: boolean;
  sourceIssues?: DetailSourceIssue[];
  sourceStorage?: SourceStorageUsage;
  recent?: [RecentCountMatch[], RecentCountMatch[]];
  shotForm?: [ShotFormMatch[], ShotFormMatch[]];
  finalShots?: {id: string; counts: Pair};
  finalCounts?: {id:string;kickoff:string;totals:FinalCountTotals};
  finalScore?: {id:string;kickoff:string;score:Pair;halfScore?:Pair;halfConflict?:true};
  referee?:RefereeProfile;
};

export type ShotFormMatch = {id: string; kickoff: string; side: 0 | 1; count: number; sourceUrl?:string; home?:string; away?:string};

export const countKinds = ["cards", "cardsFirstHalf", "corners", "cornersFirstHalf"] as const;
export type FinalCountTotals = Record<(typeof countKinds)[number],number|null>;

export const minimumCountMatches = 5;
export const targetCountMatches = 8;
export const recentCornerMatches = 5;
export function countHistorySample(source:CountHistory,kind:typeof countKinds[number],cutoff:number,phase:readonly PhaseCardEvidence[]=[]){
  if(kind==="cardsFirstHalf")return Math.min(...(source.recent??[[],[]]).map(rows=>
    recentFirstHalfCards(rows,cutoff,phase).filter(row=>row.total!==null).length));
  return Math.min(...(source.teams??[[],[]]).map(rows=>rows.filter(row=>countMatchTotal(row,kind)!==null).length));
}
type RecentCardRecord = RecentCountMatch & {total:number|null;phaseEvidence?:PhaseCardEvidence;phaseConflict?:true};
/** Preserve the latest five physical fixtures, including any disputed slot. */
export function recentCountWindow(rows:RecentCountMatch[],cutoff:number,read:(row:RecentCountMatch)=>number|Pair|null) {
  if (!Number.isFinite(cutoff)) return [];
  const unique=new Map<string,RecentCountMatch>();
  for (const row of rows) {
    const time=Date.parse(row.kickoff);
    if (!Number.isFinite(time)||time+120*60_000>cutoff) continue;
    const key=row.home&&row.away ? JSON.stringify([time,teamKey(row.home),teamKey(row.away)]) : row.id;
    const previous=unique.get(key);
    if (!previous) {unique.set(key,row.conflict?{...row,stats:null}:row);continue;}
    const first=read(previous),next=read(row);
    if (previous.conflict||row.conflict||previous.side!==row.side||
        (first!==null&&next!==null&&String(first)!==String(next))) {
      unique.set(key,{...previous,stats:null,conflict:true});
    } else if (first===null&&next!==null) unique.set(key,row);
  }
  return [...unique.values()].sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff)).slice(0,recentCornerMatches);
}

export function recentFirstHalfCards(rows:RecentCountMatch[],cutoff:number,phase:readonly PhaseCardEvidence[] = []):RecentCardRecord[] {
  return recentCountWindow(rows,cutoff,row=>row.stats?.cardsFirstHalf??null)
    .map(row=>{
      if(row.conflict)return {...row,total:null,phaseConflict:true};
      const total=row.stats?.cardsFirstHalf??null;
      const evidence=phase.find(card=>samePhaseCardFixture(card,row));
      if (!evidence) return {...row,total};
      const {yellow,red,cardsFirstHalfDetails}=row.stats??{};
      const conflictingTotals=yellow?.some((value,side)=>value!==evidence.yellow[side]) || red?.some(value=>value!==0);
      if (conflictingTotals || cardsFirstHalfDetails?.reason==="extra-time" || (total!==null && total!==evidence.total)) {
        return {...row,total:null,phaseConflict:true};
      }
      return total===null ? {...row,total:evidence.total,phaseEvidence:evidence} : {...row,total};
    });
}
export const validEspnId = (id: unknown): id is string => typeof id === "string" && /^\d{1,12}$/.test(id);
// Match/team IDs are numeric; action IDs may also contain provider prefixes.
const validEspnActionId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9:_-]{1,100}$/.test(id);

const completedStatus = (status: string | undefined) =>
  status === "STATUS_FULL_TIME" || status === "STATUS_FINAL_AET" || status === "STATUS_FINAL_PEN";

export function completedCountEvents(events: EspnEvent[], team: string, cutoff: number) {
  return events.filter(event => {
    const date = Date.parse(event.date);
    const competition = event.competitions?.[0];
    const teams = competition?.competitors ?? [];
    return validEspnId(event.id) && date + (competition?.status?.type?.name === "STATUS_FULL_TIME" ? 2 : 3) * 3_600_000 <= cutoff && date >= cutoff - 730 * 86_400_000
      && completedStatus(competition?.status?.type?.name)
      && teams.some(side => side.team?.id === team);
  });
}

function readCornerEvents(data: EspnSummary, fullTime: Pair | null, teamNames: PairNames, blocks: Pair | null, extraTime: boolean) {
  const plays = Array.isArray(data.commentary) ? data.commentary.flatMap(entry => entry.play ? [entry.play] : []) : [];
  const markers = (Array.isArray(data.commentary) ? data.commentary : []).map(entry => entry.text?.trim().toLowerCase());
  const start = plays.some(play => play.period?.number === 1 && play.type?.type === "kickoff")
    || markers.includes("first half begins.");
  const restart = plays.some(play => play.period?.number === 2 && play.type?.type === "start-2nd-half")
    || markers.some(text => /^second half begins(?:[., ]|$)/.test(text ?? ""));
  const completeHalves = start && restart;
  const sideOf = (name: string | undefined) => name
    ? teamNames.findIndex(names => names.some(alias => alias?.toLowerCase() === name.trim().toLowerCase()))
    : -1;
  const cornerText = /^Corner, (.+?)\.(?= Conceded by |$)/i;
  const corners = new Map<string, {period: number; side: number}>();
  const crossChances: CrossChance[] = [], directCrossCorners: CornerCause[] = [];
  const seen = new Set<string>();
  const loggedBlocks: Pair = [0, 0], firstHalfBlocks: Pair = [0, 0];
  let consistent = true, validBlocks = true;
  for (const play of plays) {
    const period = play.period?.number, type = play.type?.type, id = play.id;
    if (type === "corner-awarded") {
      if (!validEspnActionId(id) || (period !== 1 && period !== 2 && !(extraTime && (period === 3 || period === 4)))) {
        consistent = false;
        continue;
      }
      // The structured team sometimes identifies the defender. The text names the awarded team.
      const side = sideOf(play.text?.match(cornerText)?.[1]);
      const prior = corners.get(id);
      if (prior && (prior.period !== period || prior.side !== side)) consistent = false;
      corners.set(id, {period, side});
      if (!prior && side >= 0 && period <= 2 && /\b(?:cross (?:was )?(?:blocked|deflected)|(?:blocked|deflected) cross)\b/i.test(play.text ?? "")) {
        directCrossCorners.push({team: side, period});
      }
    }
    if (type === "shot-blocked" && (!validEspnActionId(id) || (period !== 1 && period !== 2))) validBlocks = false;
    if (!validEspnActionId(id) || (period !== 1 && period !== 2) || seen.has(id)) continue;
    seen.add(id);
    const attack = sideOf(play.team?.displayName);
    if (type === "shot-blocked" && attack < 0) validBlocks = false;
    if (type === "shot-blocked" && attack >= 0) {
      loggedBlocks[1 - attack]++;
      if (period === 1) firstHalfBlocks[1 - attack]++;
    }
    if (attack < 0 || !["shot-on-target", "shot-off-target", "shot-blocked", "goal"].includes(type ?? "")) continue;
    const text = play.text ?? "";
    const player = text.match(/\bAssisted by (.+?) with a cross\b/i)?.[1];
    if (!player || /\b(?:following|after) (?:a |the )?(?:corner|free kick|set piece)\b/i.test(text)) continue;
    const names = (data.rosters ?? []).find(roster => roster.homeAway === (attack === 0 ? "home" : "away"))?.roster ?? [];
    const wide = names.some(row => row.athlete?.displayName === player
      && /^(?:LB|RB|LWB|RWB|WB-L|WB-R|LM|RM|LW|RW|F-L|F-R|AM-L|AM-R)$/.test(row.position?.abbreviation ?? ""));
    crossChances.push({team: attack, player, wide, period});
  }
  const cornerLog = [...corners.values()];
  const verified = completeHalves && consistent && !!fullTime && corners.size === fullTime[0] + fullTime[1];
  const first = cornerLog.filter(play => play.period === 1);
  const regular = cornerLog.filter(play => play.period <= 2);
  const verifiedSides = verified && cornerLog.every(play => play.side >= 0)
    && cornerLog.filter(play => play.side === 0).length === fullTime[0];
  return {
    corners: extraTime ? (verifiedSides ? [regular.filter(play => play.side === 0).length, regular.filter(play => play.side === 1).length] as Pair : null) : fullTime,
    cornersFirstHalf: verified ? first.length : null,
    firstHalfByTeam: verifiedSides ? [first.filter(play => play.side === 0).length, first.filter(play => play.side === 1).length] as Pair : null,
    firstHalfBlocks: completeHalves && validBlocks && blocks?.every((value, side) => value === loggedBlocks[side]) ? firstHalfBlocks : null,
    crossChances, directCrossCorners: consistent ? directCrossCorners : [],
  };
}

type PairNames = [Array<string | undefined>, Array<string | undefined>];

export type CardVerification={value:number|null;source:"keyEvents"|"commentary"|null;eventCount:number;
  reason?:"missing-card-totals"|"missing-event-log"|"incomplete-commentary"|"unsupported-card-convention"|
    "invalid-card-event"|"conflicting-card-event"|"card-total-mismatch"|"conflicting-sources"|"unverified-zero"|"extra-time"};

export function cardEventPeriod(play:EspnCommentaryPlay):1|2|null {
  const declared=play.period?.number;
  if (declared!==undefined&&declared!==1&&declared!==2) return null;
  const raw=play.clock?.displayValue;
  if (raw===undefined||raw==="") return declared===1||declared===2?declared:null;
  if (typeof raw!=="string") return null;
  // ESPN soccer display clocks preserve the base minute: 45'+3' belongs to
  // half one even when clock.value is 2880 seconds. Never infer from seconds.
  const parsed=raw.trim().replace(/[’′]/g,"'").match(/^(\d{1,2})'?(?:\s*\+\s*(\d{1,2})'?)?$/);
  if (!parsed) return null;
  const base=Number(parsed[1]),added=parsed[2]===undefined?null:Number(parsed[2]);
  if (base>90||added!==null&&((base!==45&&base!==90)||added<1||added>30)) return null;
  // Minute 45 without an added-time marker is a half boundary. Only an explicit
  // period can resolve it; do not invent a period for a half-time booking.
  const fromClock:1|2|null=base===45&&added===null?null:base<=45?1:2;
  if (declared!==undefined) return fromClock!==null&&fromClock!==declared?null:declared;
  return fromClock;
}

export function verifyFirstHalfCards(data:EspnSummary,yellow:Pair|null,red:Pair|null,ids:[string,string]):CardVerification {
  if (!yellow||!red) return {value:null,source:null,eventCount:0,reason:"missing-card-totals"};
  const entries=Array.isArray(data.commentary)?data.commentary:[];
  const plays=entries.flatMap(entry=>entry.play?[entry.play]:[]);
  const keyEvents=Array.isArray(data.keyEvents)?data.keyEvents:[];
  const markers=entries.map(entry=>entry.text?.trim().toLowerCase()??"");
  const complete=(markers.includes("first half begins.")||plays.some(play=>play.period?.number===1&&play.type?.type==="kickoff"))&&
    (markers.some(text=>/^second half begins(?:[., ]|$)/.test(text))||plays.some(play=>play.period?.number===2&&play.type?.type==="start-2nd-half"));
  // A provider can use all-zero placeholders when detailed stats are missing.
  // Non-card coverage is a guard against that case, not proof of a perfect feed.
  const coverageFields=new Set(["totalShots","shotsOnTarget","foulsCommitted","wonCorners","possessionPct"]);
  const coverage=ids.map(id=>{
    const rows=data.boxscore?.teams?.filter(row=>row.team?.id===id)??[];
    return rows.length===1?(rows[0].statistics??[]).flatMap(stat=>{
      const raw=stat.displayValue?.trim()??"";
      return coverageFields.has(stat.name??"")&&/^\d+(?:\.\d+)?%?$/.test(raw)?[Number(raw.replace("%",""))]:[];
    }):[];
  });
  const nonCardCoverage=coverage.every(values=>values.length>0)&&coverage.flat().some(value=>value>0);
  const sideOf=(play:EspnCommentaryPlay)=>{
    // An explicit conflicting ID must not be rescued by a convenient name match.
    if (play.team?.id) return ids.indexOf(play.team.id);
    const name=play.team?.displayName??play.team?.name??play.team?.shortDisplayName;
    if (!name) return -1;
    const teams=[...(data.header?.competitions?.[0]?.competitors??[]),...(data.boxscore?.teams??[])];
    const matched=ids.flatMap((id,index)=>teams.some(row=>row.team?.id===id&&
      [row.team.displayName,row.team.shortDisplayName,row.team.name].some(alias=>alias&&sameTeam(alias,name)))?[index]:[]);
    return matched.length===1?matched[0]:-1;
  };
  function verify(events:EspnCommentaryPlay[],source:"keyEvents"|"commentary",covered:boolean):CardVerification {
    const bad=(reason:NonNullable<CardVerification["reason"]>,eventCount=0):CardVerification=>({value:null,source,eventCount,reason});
    if (!covered) return bad(source==="commentary"&&events.length?"incomplete-commentary":"missing-event-log");
    const totals={yellow:[0,0],red:[0,0]},seen=new Map<string,string>();
    // ESPN sometimes excludes the prior yellow of a player sent off for two
    // bookings from the box score. The timeline still lists that caution and
    // the sending-off as distinct physical events.
    const bookings:{type:string;side:number;athlete:string;period:number;seconds:number;secondYellow:boolean}[]=[];
    let first=0;
    for (const play of events) {
      const type=(play.type?.type||play.type?.text||"").trim().toLowerCase().replace(/\s+/g,"-");
      if (!/card|booking/.test(type)) continue;
      if (type!=="yellow-card"&&type!=="red-card") return bad("unsupported-card-convention",seen.size);
      const side=sideOf(play),period=cardEventPeriod(play);
      const clockPeriod=cardEventPeriod({...play,period:undefined});
      if ((play.period?.number===1||play.period?.number===2)&&clockPeriod!==null&&clockPeriod!==play.period.number)
        return bad("conflicting-card-event",seen.size);
      // Play IDs are opaque ESPN action IDs, unlike the numeric match/team IDs.
      if (!validEspnActionId(play.id)||side<0||(period!==1&&period!==2)) return bad("invalid-card-event",seen.size);
      const secondYellow=type==="red-card"&&/^second yellow card to\s+\S/i.test(play.text?.trim()??"");
      const athlete=play.participants?.length===1?play.participants[0]?.athlete?.id:undefined;
      const seconds=play.clock?.value;
      const identified=validEspnId(athlete)&&typeof seconds==="number"&&Number.isFinite(seconds)&&seconds>=0;
      const signature=[type,side,period,secondYellow,athlete??"",seconds??""].join(":");
      if (seen.has(play.id)) {if(seen.get(play.id)!==signature)return bad("conflicting-card-event",seen.size);continue;}
      seen.set(play.id,signature);
      totals[type==="yellow-card"?"yellow":"red"][side]++;
      if (identified) bookings.push({type,side,athlete,period,seconds,secondYellow});
      if (period===1) first++;
    }
    if (source==="keyEvents"&&seen.size===0&&yellow!.every(value=>value===0)&&red!.every(value=>value===0)&&!nonCardCoverage)
      return bad("unverified-zero");
    if (!red!.every((value,side)=>value===totals.red[side])) return bad("card-total-mismatch",seen.size);
    const verifiedSecondYellows=[0,0];
    for (const dismissal of bookings.filter(row=>row.secondYellow)) {
      const samePlayer=bookings.filter(row=>row.athlete===dismissal.athlete);
      const previous= samePlayer.filter(row=>row.type==="yellow-card");
      if (samePlayer.length!==2||previous.length!==1||previous[0].side!==dismissal.side||
          previous[0].period>dismissal.period||previous[0].seconds>=dismissal.seconds) continue;
      verifiedSecondYellows[dismissal.side]++;
    }
    const exactOrPaired=yellow!.every((value,side)=>value===totals.yellow[side]||
      (bookings.length===seen.size&&verifiedSecondYellows[side]>0&&totals.yellow[side]-value===verifiedSecondYellows[side]));
    return exactOrPaired?{value:first,source,eventCount:seen.size}:bad("card-total-mismatch",seen.size);
  }
  const primary=verify(keyEvents,"keyEvents",keyEvents.length>0),fallback=verify(plays,"commentary",!!complete);
  if (primary.reason==="unsupported-card-convention"||fallback.reason==="unsupported-card-convention")
    return primary.reason==="unsupported-card-convention"?primary:fallback;
  if (primary.reason==="conflicting-card-event"||fallback.reason==="conflicting-card-event")
    return primary.reason==="conflicting-card-event"?primary:fallback;
  if (primary.value!==null&&fallback.value!==null&&primary.value!==fallback.value)
    return {value:null,source:null,eventCount:primary.eventCount,reason:"conflicting-sources"};
  if (primary.value!==null) return primary;
  if (fallback.value!==null) return fallback;
  return keyEvents.length?primary:fallback;
}

export function firstHalfCards(data:EspnSummary,yellow:Pair|null,red:Pair|null,ids:[string,string]) {
  return verifyFirstHalfCards(data,yellow,red,ids).value;
}

export function readCountMatch(event: EspnEvent, data: EspnSummary, competition: string): CountHistoryMatch | null {
  const scheduled = event.competitions?.[0]?.competitors ?? [];
  const match = data.header?.competitions?.[0];
  const status = match?.status?.type?.name;
  if (data.header?.id !== event.id || !match || !completedStatus(status)
      || Date.parse(match.date ?? "") !== Date.parse(event.date)) return null;
  const extraTime = status !== "STATUS_FULL_TIME";
  const teams = (["home", "away"] as const).map(side => {
    const id = scheduled.find(row => row.homeAway === side)?.team?.id;
    const official = match.competitors?.find(row => row.homeAway === side)?.team;
    const box = data.boxscore?.teams?.filter(row => row.team?.id === id && row.homeAway === side) ?? [];
    return id && official?.id === id && box.length === 1 ? {team: official, box: box[0]} : null;
  });
  const names = teams.map(row => row?.team.displayName ?? row?.team.name ?? "");
  const [home, away] = teams;
  if (!home?.team.id || !away?.team.id || names.some(name => !name) || home.team.id === away.team.id) return null;

  const pair = (key: string): [number, number] | null => {
    const values = teams.map(row => {
      const stats = row?.box.statistics?.filter(stat => stat.name === key) ?? [];
      const value = stats[0]?.displayValue;
      return stats.length === 1 && typeof value === "string" && /^\d{1,2}$/.test(value) ? Number(value) : null;
    });
    return values[0] === null || values[1] === null ? null : [values[0], values[1]];
  };
  const yellow = extraTime ? null : pair("yellowCards"), red = extraTime ? null : pair("redCards");
  const shots = !extraTime && event.competitions?.[0]?.status?.type?.name === "STATUS_FULL_TIME" &&
    event.competitions.length === 1 && data.header.competitions?.length === 1 &&
    scheduled.length === 2 && match.competitors?.length === 2 &&
    (data.boxscore?.teams?.length ?? 0) === 2 ? pair("shotsOnTarget") : null;
  const totalShots = pair("totalShots");
  const shotsOnTarget = shots &&
    (!totalShots || shots.every((value, side) => value <= totalShots[side])) &&
    (shots.some(value => value > 0) || totalShots?.some(value => value > 0)) ? shots : undefined;
  const crosses = extraTime ? null : pair("totalCrosses"), blockedAttempts = extraTime ? null : pair("blockedShots");
  // ESPN credits blocked shot attempts to the shooting side. Orient blocks to the defense.
  const blocks: Pair | null = blockedAttempts ? [blockedAttempts[1], blockedAttempts[0]] : null;
  const teamNames: PairNames = [home, away].map(({team}) => [team.displayName, team.shortDisplayName, team.name]) as PairNames;
  const details = readCornerEvents(data, pair("wonCorners"), teamNames, blocks, extraTime);
  const cardsFirstHalfDetails:CardVerification=extraTime?{value:null,source:null,eventCount:0,reason:"extra-time"}:
    verifyFirstHalfCards(data,yellow,red,[home.team.id,away.team.id]);
  return yellow || red || shotsOnTarget || cardsFirstHalfDetails.value!==null || details.corners || details.cornersFirstHalf !== null || crosses || blocks || details.crossChances.length || details.directCrossCorners.length ? {
    id: event.id, kickoff: event.date, competition, home: names[0], away: names[1],
    yellow, red, crosses, blocks, ...details,
    referee:matchReferee(data.gameInfo?.officials),
    ...(shotsOnTarget ? {shotsOnTarget} : {}),
    cardsFirstHalf:cardsFirstHalfDetails.value,cardsFirstHalfDetails,
  } : null;
}

export function countMatchTotal(row: CountHistoryMatch, kind: typeof countKinds[number]) {
  if (kind === "cardsFirstHalf") return row.cardsFirstHalf ?? null;
  if (kind === "cornersFirstHalf") return row.cornersFirstHalf ?? null;
  if (kind === "corners") return row.corners ? row.corners[0] + row.corners[1] : null;
  return row.yellow && row.red ? row.yellow[0] + row.yellow[1] + row.red[0] + row.red[1] : null;
}
