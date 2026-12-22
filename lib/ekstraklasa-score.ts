import {sameTeam} from "../app/analysis/fixtures";
import type {Fixture} from "../app/analysis/fixtures";

export const ekstraklasaSlug="POL_1_ekstraklasa";
const origin="https://ekstraklasa.org";
const schedule=origin+"/terminarz/";
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
type Side={name?:string;officialName?:string;clubSlug?:string};
type Row={matchId?:string;stage?:string;status?:string;matchDatetime?:string;postponed?:boolean;showsScore?:boolean;
 homeScore?:number;awayScore?:number;homeTeam?:Side;awayTeam?:Side};

// The organizer embeds the same schedule JSON that it renders into fixture cards.
// Treat a markup/schema change as missing evidence, not as a zero score.
function jsonArray(text:string,start:number):unknown {
 let depth=0,quoted=false,escaped=false;
 for(let i=start;i<text.length;i++){
  const c=text[i];
  if(quoted){if(escaped)escaped=false;else if(c==="\\")escaped=true;else if(c==='"')quoted=false;continue;}
  if(c==='"')quoted=true;
  else if(c==='[')depth++;
  else if(c===']'&&--depth===0)return JSON.parse(text.slice(start,i+1));
 }
 return null;
}
export function reconcileEkstraklasaScores(fixtures:Fixture[],html:string,now:number,observedAt=now) {
 const rows=new Map<string,Row>();
 const conflicts=new Set<string>();
 for(const [,literal] of html.matchAll(/<script>self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)<\/script>/g)){
  if(!literal.includes("enrichedMatches"))continue;
  const chunk=JSON.parse(literal) as string;
  for(const marker of chunk.matchAll(/"enrichedMatches":\[/g)){
   const list=jsonArray(chunk,marker.index!+marker[0].length-1);
   if(!Array.isArray(list)||list.length>100)continue;
   for(const row of list as Row[]){
    if(!row||typeof row.matchId!=="string"||!uuid.test(row.matchId))continue;
    const prior=rows.get(row.matchId);
    if(prior&&JSON.stringify(prior)!==JSON.stringify(row))conflicts.add(row.matchId);
    rows.set(row.matchId,row);
   }
  }
 }
 const candidates=[...rows.values()].filter(row=>!conflicts.has(row.matchId!)&&row.stage==="Regular Season"&&row.status==="played"&&
  row.postponed===false&&row.showsScore===true&&typeof row.matchDatetime==="string"&&/(?:Z|[+-]\d\d:\d\d)$/.test(row.matchDatetime)&&
  [row.homeScore,row.awayScore].every(s=>typeof s==="number"&&Number.isInteger(s)&&s>=0&&s<=30));
 // The fixture feed may use ASCII names; NFKD does not decompose Ł.
 // Keep this transliteration local to Polish league score matching.
 const foldL=(s:string)=>s.replace(/[Łł]/g,"l");
 const leagueName=(s:string)=>/^Legia(?: Warszawa)?$/i.test(s.trim())?"Legia Warszawa":foldL(s);
 const fits=(side:Side|undefined,name:string)=>[side?.name,side?.officialName].some(s=>typeof s==="string"&&
  (sameTeam(s,name)||sameTeam(leagueName(s),leagueName(name))));
 return fixtures.map(f=>{
  const kickoff=Date.parse(f.kickoff);
  if(f.score||f.dateOnly||!Number.isFinite(kickoff)||now-kickoff<90*60_000||now-kickoff>36*3600_000)return f;
  const matches=candidates.filter(row=>Math.abs(Date.parse(row.matchDatetime!)-kickoff)<=5*60_000&&fits(row.homeTeam,f.home)&&fits(row.awayTeam,f.away));
  if(matches.length!==1)return f;
  const row=matches[0],safe=(s:unknown)=>typeof s==="string"&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s);
  const h=row.homeTeam?.clubSlug,a=row.awayTeam?.clubSlug;
  const sourceUrl=safe(h)&&safe(a)?`${origin}/mecz/${row.matchId}/${h}-${a}/przeglad/`:schedule;
  return {...f,score:[row.homeScore!,row.awayScore!] as [number,number],live:undefined,regularTimeVerified:true,
    scoreObservedAt:new Date(observedAt).toISOString(),sourceUrl};
 });
}
export async function readEkstraklasaScores(fixtures:Fixture[],request:typeof fetch,now:number){
 const r=await request(schedule,{signal:AbortSignal.timeout(4500),cache:"no-store"});
 if(!r.ok)return fixtures;
 const html=await r.text();if(html.length>1_500_000)return fixtures;
 return reconcileEkstraklasaScores(fixtures,html,now,Math.max(now,Date.now()));
}
