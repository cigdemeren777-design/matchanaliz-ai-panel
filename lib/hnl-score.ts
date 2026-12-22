import {sameTeam} from "../app/analysis/fixtures";
import type {Fixture,Score} from "../app/analysis/fixtures";

export const hnlSlug="CRO_1_hnl";
const origin="https://hnl.hr", calendar="/statistika/rezultati/", minute=60_000, day=1440*minute;
export const hnlCalendar=origin+calendar;
const time=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Zagreb",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const providerAliases=new Map([["Dinamo","Dinamo Zagreb"],["Lokomotiva","Lokomotiva Zagreb"],["Hajduk","Hajduk Split"]]);
const club=(s:string)=>providerAliases.get(s)??s;
const clock=(ms:number)=>{
 const parts=Object.fromEntries(time.formatToParts(ms).map(x=>[x.type,x.value]));
 return parts.day+"."+parts.month+"."+parts.year+". "+parts.hour+":"+parts.minute;
};
function scheduleTime(stamp:string){
 const [date,hour]=stamp.split(" "),[d,m,y]=date.split(".");
 const local=Date.parse(`${y}-${m}-${d}T${hour}:00Z`);
 if(!Number.isFinite(local))return null;
 const candidates=[local-60*minute,local-120*minute].filter(ts=>clock(ts)===stamp);
 return candidates.length===1?candidates[0]:null;
}
type CalendarRow={stamp:string;home:string;away:string;cell:string[]};
function calendarRows(html:string):CalendarRow[]{
 return [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].flatMap(([,body])=>{
  const cell=[...body.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1].trim());
  if(cell.length!==8||cell[3]!==":"||!cell[1]||!cell[5]||/[<>&]/.test(cell[1]+cell[5]))return [];
  const stamp=cell[0].match(/^(\d{2}\.\d{2}\.\d{4}\. \d{2}:\d{2})\s*<div class="natjecanje">SuperSport HNL<\/div>/)?.[1];
  return stamp?[{stamp,home:cell[1],away:cell[5],cell}]:[];
 });
}
type Entry={stamp:string;home:string;away:string;score:Score;path:string};
function rows(html:string):Entry[]{
 return calendarRows(html).flatMap(({stamp,home,away,cell})=>{
  // The calendar also publishes interim goals, but only a published match report can settle the fixture.
  const path=cell[6].match(/^<a href="(\/matches\/\d{6,12}\/[a-z0-9-]{5,100}\/)">/i)?.[1];
  if(!stamp||!path||![cell[2],cell[4]].every(v=>/^\d{1,2}$/.test(v)&&Number(v)<=30))return [];
  return [{stamp,home,away,score:[Number(cell[2]),Number(cell[4])],path}];
 });
}
async function page(path:string,request:typeof fetch){
 try{
  const r=await request(origin+path,{signal:AbortSignal.timeout(6500),cache:"no-store"});
  if(!r.ok||r.url&&new URL(r.url).origin!==origin&&new URL(r.url).origin!=="https://www.hnl.hr")return "";
  const raw=await r.text();
  return raw.length<=600_000?raw:"";
 }catch{return "";}
}
function verified(raw:string,e:Entry){
 const h=raw.match(/<div id="news1title">\s*<h4>Statistika<\/h4>\s*<h2>\s*<b>\s*([^<>]+?)\s*<\/b>\s*<\/h2>/i)?.[1];
 const date=raw.match(/<table class="table1 match"[^>]*>\s*(?:<thead>\s*)?(?:<tr>\s*)?<th class="info" colspan="4">(\d{2}\.\d{2}\.\d{4}\.),/i)?.[1];
 return h===e.home+" - "+e.away+" "+e.score.join(":")&&date===e.stamp.slice(0,11);
}
export async function recoverHnlFixtures(primary:Fixture[],request:typeof fetch,now:number,season:number):Promise<Fixture[]>{
 if(!Number.isFinite(now))return primary;
 const candidates=calendarRows(await page(calendar,request)).flatMap(row=>{
  const ts=scheduleTime(row.stamp),home=club(row.home),away=club(row.away);
  if(ts===null||ts<now-day||ts>now+7*day||sameTeam(home,away))return [];
  const kickoff=new Date(ts).toISOString(),year=Number(kickoff.slice(0,4));
  if(year!==season&&year!==season+1)return [];
  return [{id:"hnl-"+ts+"-"+home+"-"+away,home,away,kickoff,score:null,sourceUrl:hnlCalendar} as Fixture];
 });
 const samePair=(a:Fixture,b:Fixture)=>sameTeam(a.home,b.home)&&sameTeam(a.away,b.away);
 const extra=candidates.filter(f=>candidates.filter(g=>samePair(f,g)).length===1&&
  !primary.some(g=>samePair(f,g)&&Math.abs(Date.parse(f.kickoff)-Date.parse(g.kickoff))<7*day));
 return extra.length?[...primary,...extra]:primary;
}

export async function readHnlFinals(fixtures:Fixture[],request:typeof fetch,now:number){
 const pending=fixtures.filter(f=>{
  const age=now-Date.parse(f.kickoff);
  return !f.score&&!f.dateOnly&&!f.postponed&&!f.knockoutStage&&!f.promotionPlayoff&&age>=90*minute&&age<=36*60*minute;
 });
 if(!pending.length)return fixtures;
 const entries=rows(await page(calendar,request)), changed=new Map<Fixture,Fixture>();
 await Promise.all(pending.slice(0,8).map(async f=>{
  const stamp=clock(Date.parse(f.kickoff));
  const options=entries.filter(e=>e.stamp===stamp&&sameTeam(f.home,club(e.home))&&sameTeam(f.away,club(e.away)));
  if(options.length!==1)return;
  const e=options[0];
  if(!verified(await page(e.path,request),e))return;
  changed.set(f,{...f,score:e.score,live:undefined,regularTimeVerified:true,scoreObservedAt:new Date(now).toISOString(),sourceUrl:origin+e.path});
 }));
 return changed.size?fixtures.map(f=>changed.get(f)??f):fixtures;
}
