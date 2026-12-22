import type {Fixture,Score} from "../app/analysis/fixtures";

export const polandILigaSlug="POL_2_division-1";
const origin="https://sportowefakty.wp.pl";
const schedule=origin+"/pilka-nozna/betclic-i-liga/terminarz";
const localDate=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Warsaw",year:"numeric",month:"2-digit",day:"2-digit"});
const minute=60_000;
const kickoffDay=(timestamp:number)=>localDate.format(timestamp).replaceAll("/",".");
// League-specific provider aliases; do not change model-side identities.
function team(name:string){
 const folded=name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replaceAll("ł","l").replace(/[^a-z0-9]+/g," ").trim();
 if(folded==="podbeskidzie bielsko biala")return "podbeskidzie";
 if(folded==="miedz legnica")return "legnica";
 return /^(?:bruk bet )?termalica(?: b b| nieciecza)?$/.test(folded)?"termalica":folded;
}
const eligible=(f:Fixture,now:number)=>{
 const elapsed=now-Date.parse(f.kickoff);
 return !f.score&&!f.dateOnly&&!f.postponed&&!f.knockoutStage&&!f.promotionPlayoff&&elapsed>=120*minute&&elapsed<=36*60*minute;
};
export function reconcilePolandILigaFinals(fixtures:Fixture[],html:string,now:number,observedAt=now){
 // Only parse rendered competition cards, never arbitrary scripts or scoreboard text.
 const cards=html.replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script>/gi,"");
 const rows:{path:string;day:string;home:string;away:string;score:Score|null}[]=[];
 for(const [,path,body] of cards.matchAll(/<a\b[^>]*href="(\/pilka-nozna\/relacja-na-zywo\/\d{1,12}\/[a-z0-9-]+)"[^>]*class="game__link"[^>]*>([\s\S]*?)<\/a>/g)){
  const day=body.match(/class="game__date"[^>]*>\s*(\d{2}\.\d{2}\.\d{4})\s*</)?.[1];
  const final=/class="game__status"[^>]*>\s*Zakończony\s*</.test(body);
  const names=[...body.matchAll(/class="game__team-name"[^>]*>\s*([^<]+?)\s*<\/span>/g)].map(m=>team(m[1]));
  const goals=[...body.matchAll(/class="game__team-name"[^>]*>[^<]+<\/span>\s*<\/span>\s*<span[^>]*>\s*(\d{1,2})\s*<\/span>/g)].map(m=>Number(m[1]));
  if(day&&names.length===2&&names.every(Boolean)&&names[0]!==names[1]){
   const score=final&&goals.length===2&&goals.every(n=>n<=30)?[goals[0],goals[1]] as Score:null;
   rows.push({path,day,home:names[0],away:names[1],score});
  }
 }
 let changed=false;
 const next=fixtures.map(f=>{
  if(!eligible(f,now))return f;
  const day=kickoffDay(Date.parse(f.kickoff));
  const matches=rows.filter(row=>row.day===day&&row.home===team(f.home)&&row.away===team(f.away));
  if(matches.length!==1||!matches[0].score)return f;
  changed=true;
  return {...f,score:matches[0].score,live:undefined,regularTimeVerified:true,scoreObservedAt:new Date(observedAt).toISOString(),sourceUrl:origin+matches[0].path};
 });
 return changed?next:fixtures;
}
export async function readPolandILigaFinals(fixtures:Fixture[],request:typeof fetch,now:number){
 if(!fixtures.some(f=>eligible(f,now)))return fixtures;
 try{
  const r=await request(schedule,{signal:AbortSignal.timeout(6000),cache:"no-store"});
  if(!r.ok||r.url&&new URL(r.url).origin!==origin)return fixtures;
  const html=await r.text();
  if(html.length>1_000_000)return fixtures;
  return reconcilePolandILigaFinals(fixtures,html,now,Math.max(Date.now(),now));
 }catch{return fixtures;}
}
