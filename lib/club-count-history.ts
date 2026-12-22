import prior from "../app/analysis/prior.json";
import {readLeague,seasonStart} from "../app/analysis/feed-source";
import {leagues,teamKey} from "../app/analysis/fixtures";
import {leagueCountWindow} from "../app/analysis/league-count-history";
import type {CountHistory} from "../app/analysis/count-history";

const topLeagues = Object.entries(prior.leagues).flatMap(([slug,data])=>{
  const league = /^[A-Z]{3}_1_/.test(slug) ? leagues.find(row=>row.slug===slug&&!row.cup) : undefined;
  return league ? [{league,teams:new Set(Object.keys(data.teams).map(teamKey))}] : [];
});

export async function readClubCountHistory(home:string,away:string,kickoff:number,now:number):Promise<CountHistory> {
  const cutoff=Math.min(now,kickoff);
  const season=seasonStart(new Date(kickoff));
  const feeds=new Map<string,ReturnType<typeof readLeague>>();
  const windows=await Promise.all([home,away].map(async team=>{
    const possible=topLeagues.filter(row=>row.teams.has(teamKey(team)));
    if (possible.length!==1) return null;
    const {league}=possible[0];
    let pending=feeds.get(league.id);
    if (!pending) {pending=readLeague(league,season);feeds.set(league.id,pending);}
    const feed=await pending.catch(()=>null);
    return feed ? leagueCountWindow(feed,team,cutoff) : null;
  }));
  if (windows.every(window=>!window)) return {status:"unavailable"};
  const [h,a]=windows;
  return {status:"ready",domestic:true,teams:[h?.rows??[],a?.rows??[]],
    recent:[h?.recent??[],a?.recent??[]],shotForm:[h?.shotForm??[],a?.shotForm??[]]};
}
