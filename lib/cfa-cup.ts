import {applyOfficialScoreEvidence} from "./official-score-evidence";
import type {Feed,Fixture,League} from "../app/analysis/fixtures";

export const cfaCupSlug="CYP_CUP_cyprus-cup";
const origin="https://www.cfa.com.cy",round="69033682";
const url=`${origin}/En/fixtures/${round}`;
const checkedAt="2026-12-16T04:10:00.000Z";
const day=86_400_000, limit=500_000;
const teams:Record<string,string>={
 "KRASAVA Ε.Ν.Y.":"Krasava ENY","ΑΣΙΛ ΛΥΣΗΣ":"ASIL Lysis",
 "ΟΜΟΝΟΙΑ ΛΕΥΚΩΣΙΑΣ":"Omonia Nicosia","ΟΛΥΜΠΙΑΚΟΣ ΛΕΥΚΩΣΙΑΣ":"Olympiakos Nicosia",
 "ΑΠΟΕΛ ΛΕΥΚΩΣΙΑΣ":"APOEL","ΑΡΗΣ ΛΕΜΕΣΟΥ":"Aris Limassol",
 "ΑΕΚ ΛΑΡΝΑΚΑΣ":"AEK Larnaca","ΑΝΟΡΘΩΣΗ ΑΜΜΟΧΩΣΤΟΥ":"Anorthosis",
 "ΟΜΟΝΟΙΑ ΑΡΑΔΙΠΠΟΥ":"Omonia Aradippou","ΑΛΣ ΟΜΟΝΟΙΑ 29 Μ":"Omonia 29 May",
 "ΚΑΡΜΙΩΤΙΣΣΑ ΠΟΛΕΜΙΔΙΩΝ":"Karmiotissa","ΑΠΟΛΛΩΝΑΣ ΛΕΜΕΣΟΥ":"Apollon Limassol",
 "ΝΕΑ ΣΑΛΑΜΙΝΑ ΑΜΜΟΧΩΣΤΟΥ":"Nea Salamina","ΠΑΦΟΣ F.C.":"Pafos FC",
};
const fallback:Fixture={id:"cfa-69033750",home:"Krasava ENY",away:"ASIL Lysis",
 kickoff:"2026-12-16T17:00:00.000Z",score:null,sourceUrl:origin+"/En/game_details/69033682/69033750"};

// This particular verified CFA round runs in Dec/Jan, when Cyprus is UTC+2.
// Read only explicitly timed fixture rows, never the unlabeled knockout score.
export function parseCfaCupRound(html:string):Fixture[]{
 if(html.length>limit||!html.includes('data-id="69033682" class="item active"'))return [];
 const blocks=html.split(/<h5 class="fixures-game-date">(\d{2}-[A-Za-z]{3}-\d{4})<\/h5>/);
 const rows=new Map<string,Fixture>(),ambiguous=new Set<string>();
 for(let i=1;i<blocks.length;i+=2){
  const [date,month,year]=blocks[i].split("-");
  if(!(month==="Dec"&&year==="2026"||month==="Jan"&&year==="2027"))continue;
  const local=`${year}-${month==="Dec"?"12":"01"}-${date}`;
  for(const [,row] of blocks[i+1].matchAll(/<div class="mob-fixtures row"([\s\S]*?)<hr class="half-rule">/g)){
   const names=[...row.matchAll(/<div class="\s*col-xs-7"[^>]*>\s*([^<]+)<\/div>/g)].map(x=>teams[x[1].trim()]);
   const times=[...row.matchAll(/<br>\s+([01]\d|2[0-3]):([0-5]\d)\s*</g)];
   const links=[...row.matchAll(/href="(\/En\/game_details\/69033682\/(690337(?:4[5-9]|5[0-2])))"/g)];
   if(names.length!==2||!names[0]||!names[1]||names[0]===names[1]||times.length!==1||links.length!==1)continue;
   const wall=Date.parse(`${local}T${times[0][1]}:${times[0][2]}:00Z`);
   if(!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,10)!==local)continue;
   const [,path,key]=links[0],id="cfa-"+key;
   const fixture:Fixture={id,home:names[0],away:names[1],kickoff:new Date(wall-2*3600_000).toISOString(),score:null,sourceUrl:origin+path};
   const prev=rows.get(id);
   if(prev&&(prev.home!==fixture.home||prev.away!==fixture.away||prev.kickoff!==fixture.kickoff))ambiguous.add(id);
   else rows.set(id,fixture);
  }
 }
 return [...rows.values()].filter(row=>!ambiguous.has(row.id));
}

export async function readCfaCup(league:League,season:number,request:typeof fetch,now:number):Promise<Feed>{
 let fixtures:Fixture[]=[];
 if(season!==2026)throw Error("Kıbrıs Kupası arşivi doğrulanmadı.");
 try{
  const r=await request(url,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(6500),cache:"no-store"});
  if(r.ok&&(!r.url||r.url===url))fixtures=parseCfaCupRound(await r.text());
 }catch{}
 // The association can replace the time with an unlabeled score. Keep the
 // one verified final even if that row no longer parses or the feed is down.
 const archived=applyOfficialScoreEvidence({league,season,fixtures:[fallback],source:{name:"CFA",url:fallback.sourceUrl!},fetchedAt:checkedAt},now).fixtures[0];
 const hasFinal=archived.regularTimeVerified===true;
 const useBackup=!fixtures.length&&(hasFinal||now>=Date.parse(checkedAt)&&now-Date.parse(checkedAt)<day);
 if(useBackup)fixtures=[hasFinal?archived:fallback];
 else if(hasFinal&&!fixtures.some(f=>f.id===fallback.id||f.home===fallback.home&&f.away===fallback.away&&f.kickoff===fallback.kickoff))fixtures.push(archived);
 if(!fixtures.length)throw Error("Kıbrıs Kupası fikstürü doğrulanamadı.");
 return applyOfficialScoreEvidence({league,season,fixtures,partial:true,
  source:{name:useBackup?"CFA · son doğrulanan kupa maçı":"CFA · resmî Kıbrıs Kupası fikstürü",url:useBackup?fallback.sourceUrl!:url},
  fetchedAt:useBackup?(archived.scoreObservedAt??checkedAt):new Date(now).toISOString()},now);
}
