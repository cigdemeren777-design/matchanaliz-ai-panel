import {championsLeagueSlug} from "./champions-league";
import {europeanLeaguePhaseFor} from "./european-league-phase";
import {recentCornerMatches} from "./count-history";
import type {CountHistory,CountHistoryMatch,RecentCountMatch,ShotFormMatch} from "./count-history";
import {sameTeam,teamKey} from "./fixtures";
import type {Candidate,Feed,Fixture,Score} from "./fixtures";
import {readCountPair,readFirstHalfCorners} from "./count-source-fields";
import {cardPair,historicalCardBaseline,historicalCornerBaseline,preferLeagueCornerTotals,setPieceForecast} from "./set-pieces";
import type {CountForecast} from "./set-pieces";
import {contextualTeamCorners} from "./corner-team-model";
import {contextualCountDistribution,countCalibrationFrom} from "./count-calibration";

const hour=3_600_000;

function countLeagueSupported(feed:Feed) {
  return !feed.league.cup && /^[A-Z]{3}_(?:\d+|U\d+)_/.test(feed.league.slug) && !feed.league.slug.startsWith("UEFA_");
}

function completedBy(row:Fixture,cutoff:number) {
  const kickoff=Date.parse(row.kickoff);
  return !!row.score && !row.live && !row.postponed && !row.dateOnly && !row.promotionPlayoff && !row.knockoutStage && !row.neutral && row.regularTimeVerified!==false &&
    Number.isFinite(kickoff) && (!row.statisticsObservedAt||row.statisticsObservedAt<=cutoff) && kickoff+2*hour<=cutoff && (!row.scoreObservedAt || Date.parse(row.scoreObservedAt)<=cutoff);
}

function countIdentity(row:Fixture) {
  return JSON.stringify([Date.parse(row.kickoff),teamKey(row.home),teamKey(row.away)]);
}

const teamCornerRelease=Date.parse("2026-12-09T00:00:00Z");
const calibratedCardLeagues=new Set(["GER_1_bundesliga","ITA_1_serie-a","FRA_1_ligue-1","TUR_1_super-lig"]);

function previousCountDays({fixture,feed}:Candidate,cutoff:number) {
  if(feed.league.cup||fixture.dateOnly||fixture.neutral||fixture.knockoutStage||fixture.promotionPlayoff||fixture.postponed||
     sameTeam(fixture.home,fixture.away)||!Number.isFinite(cutoff))return null;
  const kickoff=Date.parse(fixture.kickoff);
  if(!Number.isFinite(kickoff))return null;
  const dayStart=Math.floor(kickoff/86_400_000)*86_400_000;
  const played=(feed.shotHistory?.fixtures??feed.fixtures).filter(row=>
    row.id!==fixture.id&&!row.postponed&&Date.parse(row.kickoff)<dayStart&&completedBy(row,Math.min(cutoff,kickoff)));
  const seen=new Map<string,number>();
  for(const row of played){
    const key=countIdentity(row);
    seen.set(key,(seen.get(key)??0)+1);
  }
  const rows=played.filter((row):row is Fixture&{score:Score;counts:Record<string,string>}=>
    !!row.score&&!!row.counts&&seen.get(countIdentity(row))===1);
  return {rows,dayStart};
}

export function leagueTeamCorners(candidate:Candidate,cutoff:number,total?:CountForecast|null) {
  const slug=candidate.feed.league.slug;
  if(!preferLeagueCornerTotals(slug,false)||cutoff<teamCornerRelease)return null;
  const history=previousCountDays(candidate,cutoff);
  return history?contextualTeamCorners(history.rows,candidate.fixture,slug,history.dayStart,total):null;
}

export function leagueCornerComparison(candidate:Candidate,cutoff:number) {
  const {fixture,feed}=candidate;
  if(!preferLeagueCornerTotals(feed.league.slug,false))return null;
  const history=previousCountDays(candidate,cutoff);
  if(!history)return null;
  const rows=history.rows.map(row=>({...row.counts,home:row.home,away:row.away, date:row.kickoff.slice(0,10),time:row.kickoff.slice(11,16)}));
  const current=historicalCornerBaseline(rows,fixture.home,fixture.away,feed.league.slug);
  const before=historicalCornerBaseline(rows,fixture.home,fixture.away,feed.league.slug,30);
  return current&&before?{total:current.total,baselineTotal:before.total}:null;
}

export function leagueCardTotal(candidate:Candidate,cutoff:number,goals:Score|undefined) {
  if(!goals||!calibratedCardLeagues.has(candidate.feed.league.slug)||cutoff<countCalibrationFrom)return null;
  const history=previousCountDays(candidate,cutoff);
  if(!history)return null;
  const {fixture}=candidate;
  const base=historicalCardBaseline(history.rows.map(row=>({...row.counts,home:row.home,away:row.away,
    date:row.kickoff.slice(0,10),time:row.kickoff.slice(11,16)})),fixture.home,fixture.away);
  if(!base)return null;
  const events=history.rows.flatMap(row=>{
    const counts=cardPair(row.counts);
    return counts?[{...row,counts}]:[];
  });
  const total=contextualCountDistribution(base.total,events,fixture,base.home+base.away,goals);
  return total?{total,baselineTotal:base.total,expected:total.reduce((sum,p,n)=>sum+p*n,0),sample:base.sample}:null;
}

export function leagueCountWindow(feed:Feed,team:string,cutoff:number) {
  const {fixtures,source}=feed.shotHistory??{fixtures:feed.fixtures,source:feed.source.url};
  const completed=fixtures.flatMap(row=>{
    const homeMatch=sameTeam(row.home,team),awayMatch=sameTeam(row.away,team);
    if (!completedBy(row,cutoff) || homeMatch===awayMatch) return [];
    return [{row,side:homeMatch ? 0 as const : 1 as const,key:countIdentity(row)}];
  }).sort((a,b)=>Date.parse(b.row.kickoff)-Date.parse(a.row.kickoff));
  const identities=new Map<string,number>();
  for (const {key} of completed) identities.set(key,(identities.get(key)??0)+1);

  const rows:CountHistoryMatch[]=[],recent:RecentCountMatch[]=[],shotForm:ShotFormMatch[]=[];
  const seen=new Set<string>();
  const window=completed.filter(({key})=>{
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0,16);
  for (const {row,side,key} of window) {
    const match={id:row.id,kickoff:row.kickoff,home:row.home,away:row.away,competition:feed.league.name,sourceUrl:row.statisticsSourceUrl??row.sourceUrl??source,corroborationUrl:row.statisticsCorroborationUrl};
    const values=identities.get(key)===1?row.counts??{}:{};
    const yellow=readCountPair(values,"yellow"),red=readCountPair(values,"red"),corners=readCountPair(values,"corners");
    const firstHalfByTeam=readFirstHalfCorners(values);
    const cardsFirstHalf=identities.get(key)===1&&(!row.periodObservedAt||row.periodObservedAt<=cutoff)?row.firstHalfCardTotal:undefined;
    const stats:CountHistoryMatch|null=yellow||red||corners||firstHalfByTeam||cardsFirstHalf!==undefined?{...match,yellow,red,corners,firstHalfByTeam,cardsFirstHalf,
      ...(cardsFirstHalf!==undefined&&row.periodSourceUrl?{periodSourceUrl:row.periodSourceUrl,periodObservedAt:row.periodObservedAt}:{}),
      cornersFirstHalf:firstHalfByTeam?firstHalfByTeam[0]+firstHalfByTeam[1]:null,
      crosses:null,blocks:null,firstHalfBlocks:null,crossChances:[],directCrossCorners:[]}:null;
    if (stats) rows.push(stats);
    // Preserve one slot for a conflicting match so it cannot be replaced by an older one in a recent window.
    if (recent.length<recentCornerMatches) recent.push({...match,side,stats});
    if (identities.get(key)===1 && row.shots) {
      shotForm.push({id:row.id,kickoff:row.kickoff,count:row.shots[side],side,home:row.home,away:row.away,sourceUrl:match.sourceUrl});
    }
  }
  return {rows,recent,shotForm};
}

export function championsLeagueCountHistory({feed,fixture}:Candidate,cutoff:number):CountHistory|null {
  if (feed.league.slug!==championsLeagueSlug || !fixture.championsLeaguePhase || !Number.isFinite(cutoff)) return null;
  return phaseCountHistory(feed,fixture,cutoff,"championsLeaguePhase");
}

export function europeanLeagueCountHistory({feed,fixture}:Candidate,cutoff:number):CountHistory|null {
  if (!europeanLeaguePhaseFor(feed.league.slug) || !fixture.europeanLeaguePhase || !Number.isFinite(cutoff)) return null;
  return phaseCountHistory(feed,fixture,cutoff,"europeanLeaguePhase");
}

function phaseCountHistory(feed:Feed,fixture:Fixture,cutoff:number,marker:"championsLeaguePhase"|"europeanLeaguePhase"):CountHistory|null {
  const fixtures=feed.fixtures.filter(row=>row[marker] && row.regularTimeVerified===true);
  const phaseFeed={...feed,fixtures,shotHistory:undefined};
  const h=leagueCountWindow(phaseFeed,fixture.home,cutoff),a=leagueCountWindow(phaseFeed,fixture.away,cutoff);
  if (![h,a].some(window=>window.rows.length||window.shotForm.length)) return null;
  return {status:"ready",sourceLabel:"UEFA lig aşaması maç raporları",teams:[h.rows,a.rows],recent:[h.recent,a.recent],shotForm:[h.shotForm,a.shotForm]};
}

export function leagueCountHistory(feed:Feed,home:string,away:string,cutoff:number):CountHistory|null {
  if (!countLeagueSupported(feed) || !Number.isFinite(cutoff)) return null;
  const h=leagueCountWindow(feed,home,cutoff),a=leagueCountWindow(feed,away,cutoff);
  if (![h,a].some(window=>window.rows.length||window.shotForm.length)) return null;
  return {status:"ready",domestic:true,teams:[h.rows,a.rows],recent:[h.recent,a.recent],shotForm:[h.shotForm,a.shotForm]};
}

export function leagueCountForecast({fixture,feed}:Candidate,cutoff:number) {
  if (!countLeagueSupported(feed) || fixture.neutral || fixture.dateOnly || !Number.isFinite(cutoff)) return null;
  const files=feed.shotHistory?.fixtures??feed.fixtures;
  const played=files.filter(row=>row.id!==fixture.id && completedBy(row,cutoff));
  const counts=new Map<string,number>();
  for (const row of played) {
    const key=countIdentity(row);
    counts.set(key,(counts.get(key)??0)+1);
  }
  const rows=played.flatMap(row=>row.counts&&counts.get(countIdentity(row))===1 ? [{...row.counts,kickoff:row.kickoff,
    date:row.kickoff.slice(0,10),time:row.kickoff.slice(11,16),home:row.home,away:row.away}] : []);
  return setPieceForecast(rows,fixture.home,fixture.away,fixture.kickoff,feed.league.slug);
}
