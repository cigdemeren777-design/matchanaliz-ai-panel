import captured from "../app/data/tff-cup-round-five.json";
import type {Feed,Fixture,League} from "../app/analysis/fixtures";
import {applyOfficialScoreEvidence} from "./official-score-evidence";

export const tffCupSlug="TUR_CUP_turkiye-kupasi";
export const tffCupPage="https://www.tff.org/Default.aspx?grupID=2728&pageID=598";
const sourceUrl=(id:string)=>`https://www.tff.org/Default.aspx?pageID=29&macID=${id}`;
const round=new Map(captured.rows.map(row=>[row[0],row]));
const observed=Date.parse(captured.checkedAt);
const expires=Date.parse("2026-12-26T00:00:00+03:00");
const maxBytes=850_000;
const months=["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
function asFixture(row:string[],time=row[5]):Fixture{
 return {id:"tff-"+row[0],home:row[3],away:row[4],kickoff:new Date(time).toISOString(),score:null,sourceUrl:sourceUrl(row[0])};
}
function decode(bytes:Uint8Array){
 const utf=new TextDecoder().decode(bytes);
 if(!utf.includes("\uFFFD"))return utf;
 // The federation sends Windows-1254. The Cloudflare worker only guarantees UTF-8.
 const turkish:Record<number,string>={208:"Ğ",221:"İ",222:"Ş",240:"ğ",253:"ı",254:"ş"};
 return Array.from(bytes,x=>turkish[x]??String.fromCharCode(x)).join("");
}
export function parseTffCupRound(html:string):Fixture[]{
 if(html.length>maxBytes)return [];
 const list=new Map<string,Fixture>(), conflicts=new Set<string>();
 for(const [,row] of html.matchAll(/<tr align="center">([\s\S]*?)<\/tr>/gi)){
  const time=row.match(/_kupaMaclari_ctl\d+_lblTarih"[^>]*>\s*(\d{1,2})\s+([^\s<]+)\s+(2026|2027)\s+([01]\d|2[0-3]):([0-5]\d)\s*<\/span>/);
  const id=row.match(/_lblSkor"[^>]*href="Default\.aspx\?pageID=29&amp;macId=(\d+)"[^>]*>/i)?.[1];
  const home=row.match(/_lblTakim1"[^>]*href="Default\.aspx\?pageID=28&amp;kulupID=(\d+)"/i)?.[1];
  const away=row.match(/_lblTakim2"[^>]*href="Default\.aspx\?pageID=28&amp;kulupID=(\d+)"/i)?.[1];
  const known=id?round.get(id):undefined;
  if(!id||!known||!time||known[1]!==home||known[2]!==away)continue;
  const month=months.indexOf(time[2])+1;
  if(!month)continue;
  const local=`${time[3]}-${String(month).padStart(2,"0")}-${time[1].padStart(2,"0")}`;
  const wall=Date.parse(`${local}T${time[4]}:${time[5]}:00Z`);
  if(!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,10)!==local)continue;
  const f=asFixture(known,new Date(wall-3*3_600_000).toISOString());
  const previous=list.get(id);
  if(previous&&previous.kickoff!==f.kickoff)conflicts.add(id);
  else list.set(id,f);
 }
 return [...list.entries()].filter(([id])=>!conflicts.has(id)).map(([,row])=>row);
}
export async function readTffCup(league:League,season:number,request:typeof fetch,now:number):Promise<Feed>{
 if(season!==2026)throw Error("Türkiye Kupası fikstürü bu sezon için doğrulanmadı.");
 let fresh:Fixture[]=[];
 try{
  const r=await request(tffCupPage,{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(6500),cache:"no-store"});
  if(r.ok&&(!r.url||r.url===tffCupPage)){
   const bytes=new Uint8Array(await r.arrayBuffer());
   if(bytes.length<=maxBytes)fresh=parseTffCupRound(decode(bytes));
  }
 }catch{}
 const recent=now>=observed&&now<expires;
 const byId=new Map(fresh.map(row=>[row.id,row]));
 const source={name:fresh.length===round.size?"TFF · resmî kupa fikstürü":"TFF · son doğrulanan kupa fikstürü (5. tur)",url:tffCupPage};
 // Never promote a knockout scoreboard to a 90-minute result.
 const archived=applyOfficialScoreEvidence({league,season,fixtures:captured.rows.map(row=>asFixture(row)),source,fetchedAt:captured.checkedAt},now);
 for(const row of archived.fixtures)if(!byId.has(row.id)&&(recent||row.regularTimeVerified===true))byId.set(row.id,row);
 if(!byId.size)throw Error("Türkiye Kupası fikstürü doğrulanamadı.");
 const fixtures=[...byId.values()].sort((a,b)=>a.kickoff.localeCompare(b.kickoff));
 return applyOfficialScoreEvidence({league,season,fixtures,source,partial:true,
  fetchedAt:fresh.length===round.size?new Date(now).toISOString():captured.checkedAt},now);
}
