import {sameTeam} from "../app/analysis/fixtures";
import type {Fixture,Score} from "../app/analysis/fixtures";

export const cyprusSlug="CYP_1_first-division";
const origin="https://www.cfa.com.cy", competition2026="68153713", minute=60_000;
const months="Ιανουαρίου Φεβρουαρίου Μαρτίου Απριλίου Μαΐου Ιουνίου Ιουλίου Αυγούστου Σεπτεμβρίου Οκτωβρίου Νοεμβρίου Δεκεμβρίου".split(" ");
const date=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Nicosia",year:"numeric",month:"2-digit",day:"2-digit"});
const aliases:Record<string,string[]>={
 "ΟΜΟΝΟΙΑ ΑΡΑΔΙΠΠΟΥ":["Omonia Aradippou"],"ΑΡΗΣ ΛΕΜΕΣΟΥ":["Aris","Aris Limassol"],
 "ΑΝΟΡΘΩΣΗ ΑΜΜΟΧΩΣΤΟΥ":["Anorthosis","Anorthosis Famagusta"],"ΑΕΚ ΛΑΡΝΑΚΑΣ":["AEK Larnaca"],
 "ΑΛΣ ΟΜΟΝΟΙΑ 29 Μ":["Omonia 29th May","ALS Omonia 29 May"],"ΟΜΟΝΟΙΑ ΛΕΥΚΩΣΙΑΣ":["Omonia","Omonia Nicosia"],
 "ΑΕΛ ΛΕΜΕΣΟΥ":["AEL Limassol"],"ΑΠΟΛΛΩΝΑΣ ΛΕΜΕΣΟΥ":["Apollon Limassol"],
 "ΑΠΟΕΛ ΛΕΥΚΩΣΙΑΣ":["APOEL","APOEL Nicosia"],"ΝΕΑ ΣΑΛΑΜΙΝΑ ΑΜΜΟΧΩΣΤΟΥ":["Nea Salamina","Nea Salamis"],
 "ΠΑΦΟΣ F.C.":["Pafos","Pafos FC"],"ΟΛΥΜΠΙΑΚΟΣ ΛΕΥΚΩΣΙΑΣ":["Olympiakos Nicosia","Ol. Nicosia"],
 "ΚΑΡΜΙΩΤΙΣΣΑ ΠΟΛΕΜΙΔΙΩΝ":["Karmiotissa","Karmiotissa Polemidion"],"KRASAVA Ε.Ν.Y.":["Krasava ENY Ypsonas","Krasava"],
};
type Entry={day:string;home:string;away:string;score:Score;path:string};
async function page(path:string,request:typeof fetch){
 try{
  const r=await request(origin+path,{signal:AbortSignal.timeout(9000),cache:"no-store"});
  if(!r.ok||r.url&&new URL(r.url).origin!==origin)return "";
  const html=await r.text();
  return html.length<=1_800_000?html.replace(/<!--[\s\S]*?-->/g,""):"";
 }catch{return "";}
}
function calendar(html:string):Entry[]{
 const timeline=html.matchAll(/<h5 class="fixures-game-date">\s*([^<]+?)\s*<\/h5>|<tr class="fixures-game-table">([\s\S]*?)<\/tr>/g);
 const rows:Entry[]=[];
 let day="";
 for(const match of timeline){
  if(match[1]){day=match[1].trim();continue;}
  if(!day)continue;
  const cells=[...match[2].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(m=>m[1].trim());
  const [home,,score,,away]=cells;
  const goals=score?.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/)?.slice(1).map(Number);
  const path=match[2].match(/href="(\/Gr\/game_details\/68153713\/\d{8})"/)?.[1];
  if(path&&goals?.every(n=>n<=30)&&Object.hasOwn(aliases,home)&&Object.hasOwn(aliases,away))rows.push({day,home,away,path,score:[goals[0],goals[1]]});
 }
 return rows;
}
function sameResult(html:string,row:Entry){
 const heading=/<h2 class="fpHeader1">\s*<span>\s*([^<]+?)\s*<\/span>\s*<\/h2>/.exec(html);
 if(!heading||heading[1].trim()!==row.home+" - "+row.away)return false;
 const details=html.slice(heading.index,heading.index+5000).split("Αρχικές Ενδεκάδες");
 if(details.length<2)return false;
 const scores=[...details[0].matchAll(/<div[^>]*style="[^"]*font-size\s*:\s*30px[^"]*"[^>]*>\s*(?:&nbsp;\s*)?(\d{1,2})(?:\s*&nbsp;)?\s*<\/div>/g)].map(m=>Number(m[1]));
 return scores.length===2&&scores[0]===row.score[0]&&scores[1]===row.score[1];
}
export async function readCyprusFinals(fixtures:Fixture[],request:typeof fetch,now:number,season:number){
 if(season!==2026)return fixtures; // schedule ID is scoped to this league-season.
 const pending=fixtures.filter(f=>{
  const age=now-Date.parse(f.kickoff);
  return !f.score&&!f.dateOnly&&!f.postponed&&!f.knockoutStage&&!f.promotionPlayoff&&age>=120*minute&&age<=36*60*minute;
 });
 if(!pending.length)return fixtures;
 const entries=calendar(await page("/Gr/fixtures/"+competition2026,request)),changes=new Map<Fixture,Fixture>();
 await Promise.all(pending.slice(0,10).map(async f=>{
  const p=Object.fromEntries(date.formatToParts(Date.parse(f.kickoff)).map(v=>[v.type,v.value]));
  const key=p.day+"-"+months[Number(p.month)-1]+"-"+p.year;
  const found=entries.filter(e=>e.day===key&&aliases[e.home].some(n=>sameTeam(f.home,n))&&aliases[e.away].some(n=>sameTeam(f.away,n)));
  if(found.length!==1)return;
  const row=found[0];
  if(!sameResult(await page(row.path,request),row))return;
  changes.set(f,{...f,score:row.score,live:undefined,regularTimeVerified:true,scoreObservedAt:new Date(now).toISOString(),sourceUrl:origin+row.path});
 }));
 return changes.size?fixtures.map(f=>changes.get(f)??f):fixtures;
}
