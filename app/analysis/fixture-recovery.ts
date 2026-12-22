import type {Feed, League} from "./fixtures";
import {mentionsTeam, sameTeam, searchFixtures, teamKey} from "./fixtures";
import {espnLeagues} from "./match-insights";
import {internationalCodes} from "./international-catalog";
import {isWomensLeague} from "./womens-catalog";
import {nationsLeagueId} from "./nations-source";

const supported=(league:League)=>Boolean(espnLeagues[league.slug])&&!Object.hasOwn(internationalCodes,league.slug)&&
  !isWomensLeague(league.slug)&&league.id!==nationsLeagueId;
type Coverage={feeds:Feed[];missing:string[];partial:string[]};
const recent=24*3600_000;

// Restrict extra reads to the selected league or competitions with evidence for
// both clubs. The caller never sends raw team names to the provider.
export function recoveryLeagues(queries:readonly string[],feeds:Feed[],now:number,selected?:League):League[] {
  const shortlist=new Map<string,League>();
  for(const query of queries){
    if(!query.trim()||query.length>180)continue;
  const mentions=new Map<string,boolean>();
  const named=(team:string)=>{
   if(!mentions.has(team))mentions.set(team,mentionsTeam(query,team));
   return mentions.get(team);
  };
    const dated=/\b(?:\d{4}-\d{2}-\d{2}|\d{2}[./]\d{2}[./]\d{4})\b/.test(query);
    const exact=searchFixtures(query,feeds,now).matches.some(({fixture})=>
      named(fixture.home)&&named(fixture.away)&&
      (dated||Math.abs(Date.parse(fixture.kickoff)-now)<=recent));
    if(exact)continue;
    const paired=/\s(?:[-–—/]|vs\.?|v|ile)\s|[–—]/iu.test(query);
    if(selected){
      if(paired&&supported(selected))shortlist.set(selected.id,selected);
      continue;
    }
    for(const feed of feeds){
      if(!supported(feed.league))continue;
      const clubs=new Set<string>();
      for(const {home,away} of feed.fixtures){
        for(const team of [home,away]) if(named(team)) clubs.add(teamKey(team));
        if(clubs.size>=2){shortlist.set(feed.league.id,feed.league);break;}
      }
    }
  }
  return [...shortlist.values()].slice(0,4);
}

export async function recoverFixtureSearch(result:Coverage,queries:readonly string[],now:number,selected:League|undefined,
 read:(league:League,prior:Feed|undefined)=>Promise<Feed>):Promise<Coverage>{
 const checks=recoveryLeagues(queries,result.feeds,now,selected);
 if(!checks.length)return result;
 const recovered=await Promise.allSettled(checks.map(league=>read(league,result.feeds.find(feed=>feed.league.id===league.id))));
 const replacement=new Map<string,Feed>(), partial=new Set(result.partial), missing=new Set(result.missing);
 for(const [index,answer] of recovered.entries()){
  const league=checks[index];
  if(answer.status==="rejected"){if(!missing.has(league.name))partial.add(league.name);continue;}
  const updated=answer.value;
  const previous=result.feeds.find(feed=>feed.league.id===league.id);
  // A second fetch must not erase good earlier records when the primary
  // provider failed during verification.
  const prior=previous?.fixtures??[];
  const original=new Map(prior.map(f=>[f.id,f]));
  const seen=new Set(updated.fixtures.map(f=>f.id));
  const retained=prior.filter(f=>!seen.has(f.id));
  const reconciled=updated.fixtures.flatMap(f=>{
    const old=original.get(f.id);
    if(old?.score&&!f.score)return [old];
    if(!old&&retained.some(p=>sameTeam(p.home,f.home)&&sameTeam(p.away,f.away)&&
     Math.abs(Date.parse(p.kickoff)-Date.parse(f.kickoff))<60*60_000))return [];
    return [f];
  });
  replacement.set(league.id,{...updated,fixtures:[...retained,...reconciled]});
  missing.delete(league.name);
  if(updated.partial) partial.add(league.name);else partial.delete(league.name);
 }
 const priorIds=new Set(result.feeds.map(feed=>feed.league.id));
 return {feeds:[...result.feeds.map(feed=>replacement.get(feed.league.id)??feed),
  ...Array.from(replacement.values()).filter(feed=>!priorIds.has(feed.league.id))],missing:[...missing],partial:[...partial]};
}
