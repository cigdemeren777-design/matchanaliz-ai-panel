import {applyOfficialScoreEvidence} from "./official-score-evidence";
import type {Feed,Fixture,League} from "../app/analysis/fixtures";

export const portugal2Slug="POR_2_liga-portugal-2";
export const portugal2Calendar="https://www.ligaportugal.pt/calendars-ics/ligaportugalmeusuper.ics";
const origin="https://www.ligaportugal.pt";
const day=86_400_000;

export function parsePortugal2Calendar(ics:string,season:number):Fixture[]{
 if(ics.length>400_000)return [];
 const lines=ics.replace(/\r?\n[ \t]/g,"").split(/\r?\n/).map(line=>line.trimEnd());
 if(lines[0]!=="BEGIN:VCALENDAR"||lines.filter(Boolean).at(-1)!=="END:VCALENDAR")return [];
 const rows=new Map<string,Fixture>(),conflicts=new Set<string>();
 let block:string[]|null=null;
 for(const line of lines){
  if(line==="BEGIN:VEVENT"){block=[];continue;}
  if(line!=="END:VEVENT"){block?.push(line);continue;}
  if(!block)continue;
  const entry=block;block=null;
  const fields=(key:string)=>entry.filter(l=>l.startsWith(key+":")).map(l=>l.slice(key.length+1));
  const [url]=fields("URL"),[stamp]=fields("DTSTART"),[summary]=fields("SUMMARY");
  if(fields("URL").length!==1||fields("DTSTART").length!==1||fields("SUMMARY").length!==1
     ||fields("STATUS").some(s=>s!=="CONFIRMED"))continue;
  const link=/^https:\/\/www\.ligaportugal\.pt\/match\/(\d{8})\/ligaportugalmeusuper\/(\d{1,2})\/(\d{1,4})$/.exec(url);
  const time=/^(\d{4})(\d{2})(\d{2})T([01]\d|2[0-3])([0-5]\d)([0-5]\d)Z$/.exec(stamp);
  const teams=summary?.split(" - ").map(n=>n.trim())??[];
  if(!link||link[1]!==`${season}${season+1}`||+link[2]<1||+link[2]>34||!time
    ||teams.length!==2||teams.some(n=>!n||n.length>90)||teams[0]===teams[1])continue;
  const raw=`${time[1]}-${time[2]}-${time[3]}T${time[4]}:${time[5]}:${time[6]}`;
  const ms=Date.parse(raw+"Z");
  if(!Number.isFinite(ms)||ms<Date.UTC(season,6,1)||ms>=Date.UTC(season+1,6,1))continue;
  const kickoff=new Date(ms).toISOString();
  if(!kickoff.startsWith(raw+"."))continue;
  const id=`lp2-${link.slice(1).join("-")}`;
  const row={id,kickoff,home:teams[0],away:teams[1],score:null,sourceUrl:origin+new URL(url).pathname};
  const existing=rows.get(id);
  if(existing&&(existing.kickoff!==kickoff||existing.home!==row.home||existing.away!==row.away))conflicts.add(id);
  else rows.set(id,row);
 }
 return [...rows.values()].filter(f=>!conflicts.has(f.id));
}

// Preserve this independently confirmed match if the public calendar drops
// past events or is temporarily unreachable. Never fabricate other fixtures.
const archivedMatches:Fixture[]=[{id:"lp2-20262027-15-1",home:"Académica",away:"AFS",
 kickoff:"2026-12-18T20:15:00.000Z",score:null,
 sourceUrl:origin+"/match/20262027/ligaportugalmeusuper/15/1"},
 {id:"lp2-20262027-15-5",home:"FC Porto B",away:"Sporting CP B",
 kickoff:"2026-12-22T18:00:00.000Z",score:null,
 sourceUrl:origin+"/match/20262027/ligaportugalmeusuper/15/5"}];

export async function readPortugal2Calendar(league:League,season:number,request:typeof fetch,now:number):Promise<Feed>{
 let fixtures:Fixture[]=[];
 try {
  const r=await request(portugal2Calendar,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(6500),cache:"no-store"});
  if(r.ok&&(!r.url||r.url===portugal2Calendar))fixtures=parsePortugal2Calendar(await r.text(),season)
   .filter(f=>{const t=Date.parse(f.kickoff);return t>=now-7*day&&t<=now+30*day;});
 }catch{}
 const fetchedAt=new Date(now).toISOString(),hasCalendar=fixtures.length>0;
 for(const archivedMatch of archivedMatches)if(season===2026&&now>=Date.parse(archivedMatch.kickoff)&&now-Date.parse(archivedMatch.kickoff)<=7*day
    &&!fixtures.some(f=>f.id===archivedMatch.id)){
  const verified=applyOfficialScoreEvidence({league,season,fixtures:[archivedMatch],source:{name:"Liga Portugal",url:archivedMatch.sourceUrl!},fetchedAt},now).fixtures[0];
  if(verified.regularTimeVerified)fixtures.push(verified);
 }
 if(!fixtures.length)throw Error("Portekiz 2. Lig takviminde doğrulanmış kayıt bulunamadı.");
 return applyOfficialScoreEvidence({league,season,fixtures,source:hasCalendar?
  {name:"Liga Portugal · resmî fikstür",url:portugal2Calendar}:
  {name:"Liga Portugal · son doğrulanan sonuç (takvim alınamadı)",url:fixtures[0].sourceUrl!},
  partial:true,fetchedAt:hasCalendar?fetchedAt:fixtures[0].scoreObservedAt??fetchedAt},now);
}
