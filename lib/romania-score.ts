import {liveState,sameTeam} from "../app/analysis/fixtures";
import type {Fixture,Score} from "../app/analysis/fixtures";

export const romaniaSlug="ROU_1_liga-1";
const origin="https://www.superliga.ro", minute=60_000;
type Team={name?:string};
type GameStats={minute?:unknown;score?:{homeTeam?:unknown;awayTeam?:unknown};updatedAt?:string;halftimeScore?:GameStats["score"]};
type Game={_id?:string;date?:string;permalink?:string;status?:string;stage?:string;isResultRegistered?:boolean;
 homeTeam?:Team;awayTeam?:Team;matchStatsData?:GameStats[];matchStats?:GameStats};
type Page={matchesData?:{isRegularSeason?:boolean;regular?:Game[]};match?:Game};
function score(v:GameStats["score"]):Score|null {
 const a=v?.homeTeam,b=v?.awayTeam;
 return typeof a==="number"&&typeof b==="number"&&[a,b].every(x=>Number.isInteger(x)&&x>=0&&x<=30)?[a,b]:null;
}
const club=(name:string)=>{
 for(const aliases of [["Sepsi Sf. Gheorghe","Sepsi OSK"],["Corvinul","FC Corvinul Hunedoara"],
  ["Universitatea Cluj","FC Universitatea Cluj","U. Cluj"],["CFR Cluj","CFR 1907 Cluj","FC CFR 1907 Cluj"],
  ["Dinamo Bucuresti","Dinamo București","FC Dinamo 1948"],["Otelul","Oțelul Galați","SC Oțelul Galați"]]){
  if(aliases.some(alias=>sameTeam(name,alias)))return aliases[0];
 }
 return name;
};
function exact(row:Game,fixture:Fixture,time:number){
 return row&&typeof row.date==="string"&&Date.parse(row.date)===time&&typeof row._id==="string"&&/^[a-f0-9]{24}$/.test(row._id)&&
  typeof row.permalink==="string"&&/^superliga-\d\d-\d\d-regular-[a-z0-9-]{3,32}$/.test(row.permalink)&&
  typeof row.homeTeam?.name==="string"&&typeof row.awayTeam?.name==="string"&&
  sameTeam(club(fixture.home),club(row.homeTeam.name))&&sameTeam(club(fixture.away),club(row.awayTeam.name));
}
async function readPage(path:string,request:typeof fetch):Promise<Page|null>{
 try{
  const response=await request(origin+path,{signal:AbortSignal.timeout(5500),cache:"no-store"});
  if(!response.ok)return null;
  const html=await response.text();
  if(html.length>1_500_000)return null;
  const data=html.match(/<script id="__NEXT_DATA__" type="application\/json">([^<]*)<\/script>/);
  return data?JSON.parse(data[1])?.props?.pageProps??null:null;
 }catch{return null;}
}
export async function readRomaniaScores(fixtures:Fixture[],request:typeof fetch,now:number){
 const pending=fixtures.filter(f=>{const t=Date.parse(f.kickoff);return !f.score&&!f.dateOnly&&!f.postponed&&!f.knockoutStage&&!f.promotionPlayoff&&t<=now&&now-t<=36*60*minute;});
 if(!pending.length)return fixtures;
 const list=(await readPage("/meciuri",request))?.matchesData;
 const rows=list?.regular;
 if(list?.isRegularSeason!==true||!Array.isArray(rows)||rows.length>32)return fixtures;
 const matches=new Map<Fixture,Fixture>();
 const liveJobs:Array<()=>Promise<void>>=[];
 for(const f of pending){
  const t=Date.parse(f.kickoff);
  // An ambiguous match or stale kickoff must leave the fixture untouched.
  const candidates=rows.filter(row=>exact(row,f,t));
  if(candidates.length!==1)continue;
  const row=candidates[0],path="/meci/"+row.permalink;
  const stats=Array.isArray(row.matchStatsData)&&row.matchStatsData.length===1?row.matchStatsData[0]:undefined;
  const official=score(stats?.score);
  if(row.status==="post-match"&&stats?.minute===null&&official&&now-t>=90*minute){
   matches.set(f,{...f,score:official,live:undefined,regularTimeVerified:true,scoreObservedAt:new Date(now).toISOString(),sourceUrl:origin+path});
  }else if(row.status==="live"&&now-t<=125*minute&&!liveState(f,now)){
   liveJobs.push(async()=>{
    const detail=(await readPage(path+"?sectiune=live-blog",request))?.match;
    if(!detail||detail._id!==row._id||detail.permalink!==row.permalink||!exact(detail,f,t)||
      detail.stage!=="regular"||detail.status!=="live"||detail.isResultRegistered!==false)return;
    const raw=detail.matchStats, goals=score(raw?.score),elapsed=raw?.minute,observedAt=Date.parse(raw?.updatedAt??"");
    if(!goals||typeof elapsed!=="number"||!Number.isInteger(elapsed)||elapsed<1||elapsed>120||
      elapsed>Math.floor((now-t)/minute)+2||!Number.isFinite(observedAt)||observedAt<t||observedAt>now||now-observedAt>2*minute)return;
    // A running minute can be authoritative; don't infer halftime from the minute alone.
    matches.set(f,{...f,sourceUrl:origin+path,live:{score:goals,minute:elapsed,source:"SuperLiga România",observedAt}});
   });
  }
 }
 await Promise.all(liveJobs.slice(0,8).map(run=>run()));
 return matches.size?fixtures.map(f=>matches.get(f)??f):fixtures;
}
