import type {Feed,Fixture,League,Score} from "./fixtures";
import {sameTeam,womensTeamName} from "./fixtures";
import {womensChampionsCode,womensChampionsId,isWomensLeague} from "./womens-catalog";
import calendar from "../data/uwcl-official-fixtures.json";

type Board={leagues?:{slug?:string}[];events:Event[]};
type Event={id?:string;date?:string;competitions?:{date?:string;status?:{type?:{name?:string}};competitors?:{homeAway?:string;score?:unknown;team?:{id?:string;displayName?:string}}[]}[]};
const states=new Set(["STATUS_SCHEDULED","STATUS_FULL_TIME","STATUS_FINAL_AET","STATUS_FINAL_PEN","STATUS_FINAL","STATUS_IN_PROGRESS","STATUS_FIRST_HALF","STATUS_HALFTIME","STATUS_SECOND_HALF"]);
const regularScore=(value:unknown)=>typeof value==="string"&&/^\d{1,2}$/.test(value)&&Number(value)<=30?Number(value):null;
function competitionOf(event:Event){
 const rows=event?.competitions;
 return Array.isArray(rows)&&rows.length===1&&rows[0]&&typeof rows[0]==="object"?rows[0]:null;
}

export function parseWomensChampions(data:unknown,season:number):Fixture[]{
 const leagues=(data as {leagues?:{slug?:string}[]}|null)?.leagues;
 if(leagues!==undefined&&(!Array.isArray(leagues)||!leagues.some(league=>league?.slug===womensChampionsCode)))throw new Error("Organizasyon eşleşmedi.");
 const events=(data as {events?:Event[]}|null)?.events;
 if(!Array.isArray(events)||events.length>500)throw new Error("Kadınlar Şampiyonlar Ligi fikstürü okunamadı.");
 const rows=new Map<string,Fixture>(),conflicts=new Set<string>();
 const start=Date.UTC(season-1,6,1),end=Date.UTC(season+1,6,1);
 for(const event of events){
  if(!event||typeof event.id!=="string"||!/^\d{5,12}$/.test(event.id)||typeof event.date!=="string"||
   !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(event.date))continue;
  const time=Date.parse(event.date),competitions=event.competitions;
  if(!Number.isFinite(time)||time<start||time>=end||!Array.isArray(competitions)||competitions.length!==1)continue;
  const c=competitionOf(event);if(!c)continue;const teams=c.competitors;
  if(!states.has(c.status?.type?.name??"")){conflicts.add(`${womensChampionsId}-${event.id}`);continue;}
  if(!Array.isArray(teams)||teams.length!==2||!teams.every(side=>side&&typeof side==="object"&&side.team&&typeof side.team==="object")||c.date&&Date.parse(c.date)!==time)continue;
  const home=teams.filter(side=>side.homeAway==="home"),away=teams.filter(side=>side.homeAway==="away");
  if(home.length!==1||away.length!==1)continue;
  const raw=[home[0].team?.displayName,away[0].team?.displayName];
  if(raw.some(name=>typeof name!=="string"||!name.trim()||name.length>90))continue;
  const names=raw.map(name=>womensTeamName(name!));if(sameTeam(names[0],names[1]))continue;
  const score=home.concat(away).map(side=>regularScore(side.score));
  const verified=c.status?.type?.name==="STATUS_FULL_TIME"&&score.every(value=>value!==null);
  const row:Fixture={id:`${womensChampionsId}-${event.id}`,home:names[0],away:names[1],kickoff:new Date(time).toISOString(),
   score:verified?score as Score:null,...(verified?{regularTimeVerified:true}:{}),sourceUrl:`https://www.espn.com/soccer/match/_/gameId/${event.id}`};
  const prior=rows.get(row.id);if(prior&&JSON.stringify(prior)!==JSON.stringify(row))conflicts.add(row.id);rows.set(row.id,row);
 }
 return [...rows.values()].filter(row=>!conflicts.has(row.id));
}

export function officialWomensFixtures(season:number,now:number):Fixture[]{
 if(season!==2026||now<Date.parse(calendar.checkedOn))return [];
 return calendar.records.filter(row=>Date.parse(row.kickoff)+6*3_600_000>now)
  .map(row=>({id:row.id,home:womensTeamName(row.home),away:womensTeamName(row.away),kickoff:row.kickoff,score:null,sourceUrl:calendar.source}));
}

export async function readWomensChampions(league:League,season:number,request:typeof fetch=fetch,now=Date.now()):Promise<Feed>{
 if(!isWomensLeague(league.slug))throw new Error("Organizasyon eşleşmedi.");
 const base=`https://site.api.espn.com/apis/site/v2/sports/soccer/${womensChampionsCode}/scoreboard`;
 const url=(date:string)=>`${base}?dates=${date}&limit=500`;
 const fallback=officialWomensFixtures(season,now);
 const options={credentials:"omit" as const,cache:"no-store" as const,signal:AbortSignal.timeout(11_000)};
 const payload=async(response:Response):Promise<Board>=>{
  if(!response.ok)throw new Error("Kadınlar Şampiyonlar Ligi kaynağı yanıt vermedi.");
  const text=await response.text();if(text.length>8_000_000)throw new Error("Beklenmeyen fikstür boyutu.");
  const board=JSON.parse(text) as Board;
  if(!Array.isArray(board?.events)||board.events.length>500||
    board.leagues!==undefined&&(!Array.isArray(board.leagues)||!board.leagues.some(l=>l?.slug===womensChampionsCode)))
   throw new Error("Organizasyon veya fikstür eşleşmedi.");
  return board;
 };
 try{
  const response=await request(url(`${season-1}0701-${season+1}0630`),options);
  let data:Board,partial=false;
  if(response.status===400){
   // This endpoint rejects date ranges but supports calendar-year archives.
   // Keep full-year histories together so venue and verified-score gates stay intact.
   const years=[season-1,season,season+1];
   const boards=await Promise.all(years.map(async year=>{
    try{return await payload(await request(url(String(year)),{...options,signal:AbortSignal.timeout(8_000)}));}
    catch{return null;}
   }));
   if(!boards.some(board=>board?.events.length))throw new Error("Kadınlar Şampiyonlar Ligi geçmişi okunamadı.");
   partial=boards.some(board=>!board||board.events.length>=500);
   data={events:boards.flatMap((board,i)=>(board?.events??[]).filter(event=>typeof event?.date==="string"&&event.date.slice(0,4)===String(years[i])))};
  }else data=await payload(response);
  const fixtures=parseWomensChampions(data,season);
  // A current provider cancellation or reschedule wins over the dated calendar.
  const additions=fallback.filter(row=>!(data.events as Event[]).some(event=>{
   const teams=competitionOf(event)?.competitors;if(!Array.isArray(teams))return false;
   const home=teams.find(side=>side?.homeAway==="home")?.team?.displayName,away=teams.find(side=>side?.homeAway==="away")?.team?.displayName;
   return typeof home==="string"&&typeof away==="string"&&sameTeam(womensTeamName(home),row.home)&&sameTeam(womensTeamName(away),row.away)&&
    typeof event.date==="string"&&Math.abs(Date.parse(event.date)-Date.parse(row.kickoff))<7*86_400_000;
  }));
  if(!fixtures.length&&!additions.length&&!data.events.length)throw new Error("Fikstür bulunamadı.");
  return {league,season,fixtures:[...fixtures,...additions],source:{name:additions.length?"ESPN + UEFA tarihli kadınlar programı":"ESPN · Kadınlar Şampiyonlar Ligi",url:base,
   ...(additions.length?{upstream:{name:"UEFA resmî programı",url:calendar.source}}:{})},fetchedAt:new Date(now).toISOString(),partial:partial||additions.length>0||data.events.length>=500};
 }catch{
  if(!fallback.length)throw new Error("Kadınlar Şampiyonlar Ligi kaynağına ulaşılamadı.");
  return {league,season,fixtures:fallback,source:{name:"UEFA · tarihli kadınlar programı (canlı değil)",url:calendar.source},fetchedAt:calendar.checkedOn,partial:true};
 }
}
