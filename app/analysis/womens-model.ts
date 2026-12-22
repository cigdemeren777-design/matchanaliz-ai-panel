import {sameTeam,teamKey} from "./fixtures";
import type {Feed,Fixture,Score} from "./fixtures";
import {womensChampionsSlug} from "./womens-catalog";

export const womensChampionsLeagueSlug=womensChampionsSlug;
export const womensModelName="Kadınlar Şampiyonlar Ligi Poisson · deneysel";
const day=86_400_000;
type Played=Fixture&{score:Score;regularTimeVerified:true};
export type WomensRates={
  model:string;homeGoals:number;awayGoals:number;history:Played[];homeVenue:Played[];awayVenue:Played[];
  leagueSample:number;homeSample:number;awaySample:number;homeTeamSample:number;awayTeamSample:number;
  latestScore:string;leagueGoals:Score;
};
const validScore=(score:Fixture["score"]):score is Score=>Array.isArray(score)&&score.length===2&&
  score.every(value=>Number.isSafeInteger(value)&&value>=0);

/** Experimental raw venue/league Poisson rates. Only the separately loaded
 * women's competition feed supplies observations; no men's ratings, priors,
 * learned correction, first-half split or live conditioning are imported. */
export function womensGoalRates(feed:Feed,home:string,away:string,cutoff:number):WomensRates|null {
  if(feed.league.slug!==womensChampionsLeagueSlug||!Number.isFinite(cutoff)||!home.trim()||!away.trim()||sameTeam(home,away))return null;
  const unique=new Map<string,Played>(),ids=new Map<string,string>();
  for(const row of feed.fixtures){
    const time=Date.parse(row.kickoff);
    if(row.regularTimeVerified!==true||!validScore(row.score)||!Number.isFinite(time)||
      time+(row.dateOnly?48:2)*3_600_000>cutoff||!row.home?.trim()||!row.away?.trim()||sameTeam(row.home,row.away))continue;
    const key=JSON.stringify([time,teamKey(row.home),teamKey(row.away)]);
    if(ids.has(row.id)&&ids.get(row.id)!==key)return null;
    ids.set(row.id,key);
    const prior=unique.get(key);
    if(prior&&(prior.score[0]!==row.score[0]||prior.score[1]!==row.score[1]))return null;
    if(!prior)unique.set(key,row as Played);
  }
  const history=[...unique.values()].sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff)||a.id.localeCompare(b.id));
  if(history.length<30||cutoff-Date.parse(history[0].kickoff)>28*day)return null;
  const involves=(row:Played,team:string)=>sameTeam(row.home,team)||sameTeam(row.away,team);
  const homeTeamSample=history.filter(row=>involves(row,home)).length;
  const awayTeamSample=history.filter(row=>involves(row,away)).length;
  const homeVenue=history.filter(row=>sameTeam(row.home,home));
  const awayVenue=history.filter(row=>sameTeam(row.away,away));
  if(homeTeamSample<5||awayTeamSample<5||homeVenue.length<3||awayVenue.length<3)return null;
  const average=(rows:Played[],side:0|1)=>rows.reduce((sum,row)=>sum+row.score[side],0)/rows.length;
  const leagueGoals:Score=[average(history,0),average(history,1)];
  if(leagueGoals.some(value=>value<=0))return null;
  const homeGoals=average(homeVenue,0)*average(awayVenue,0)/leagueGoals[0];
  const awayGoals=average(awayVenue,1)*average(homeVenue,1)/leagueGoals[1];
  // The existing finite score grid supports these rates. Reject larger raw
  // estimates instead of silently clipping them to a men's model coefficient.
  if([homeGoals,awayGoals].some(value=>!Number.isFinite(value)||value<=0||value>10))return null;
  return {model:womensModelName,homeGoals,awayGoals,history,homeVenue,awayVenue,leagueGoals,
    leagueSample:history.length,homeSample:homeVenue.length,awaySample:awayVenue.length,
    homeTeamSample,awayTeamSample,latestScore:history[0].kickoff};
}

