import snapshot from "../app/data/tff-weekly-fixtures.json";
import {sameTeam} from "../app/analysis/fixtures";
import type {Feed,Fixture,League} from "../app/analysis/fixtures";

export const tffLeagueSlug="TUR_1_super-lig";
export const tffScheduleUrl="https://www.tff.org/Default.aspx?pageID=198";
const day=86_400_000;
// Federation club IDs do not change when a sponsor changes the display name.
const teams:Readonly<Record<string,string>>={
 "3199":"Çorum","3678":"Amedspor","4123":"Erzurumspor","39":"Kasimpasa","51":"Alanyaspor","3597":"Samsunspor",
 "3610":"Eyüpspor","3604":"Galatasaray","132":"Kocaelispor","3606":"Gençlerbirligi","3631":"Çaykur Rizespor",
 "3665":"Istanbul Basaksehir","3688":"Göztepe","3600":"Konyaspor","3592":"Fenerbahçe","3596":"Trabzonspor",
 "3672":"Gaziantep","3590":"Besiktas",
};
const clubId=(cell:string)=>cell.match(/href="Default\.aspx\?pageId=28(?:&amp;|&)kulupId=(\d{1,8})"/i)?.[1]??"";
const cell=(row:string,name:string)=>row.match(new RegExp('<td[^>]*class="'+name+'"[^>]*>([\\s\\S]*?)<\\/td>','i'))?.[1]??"";
const label=(html:string)=>html.replace(/<[^>]+>/g," ").replace(/&(?:amp|nbsp);/gi," ").replace(/\s+/g," ").trim();
const samePair=(a:Fixture,b:Fixture)=>sameTeam(a.home,b.home)&&sameTeam(a.away,b.away);

export function parseTffSchedule(html:string,season:number,now:number):Fixture[]{
 if(html.length>700_000||!html.includes(`${season}-${season+1} Sezonu Fikst`))return [];
 const list=[...html.matchAll(/<tr class="haftaninMaclariTr">([\s\S]*?)<\/tr>/gi)];
 if(list.length<1||list.length>12)return [];
 const rows:Fixture[]=[],ids=new Set<string>();
 for(const [,row] of list){
  const match=label(cell(row,"haftaninMaclariTarih")).match(/^(\d{2})\.(\d{2})\.(\d{4}) ([01]\d|2[0-3]):([0-5]\d)$/);
  // The fixture block uses explicit Istanbul wall time. Rows without exact time,
  // rows marked postponed and rows showing an actual score are not added here.
  const scoreCell=cell(row,"haftaninMaclariSkor");
  if(!match||label(scoreCell)!=="-")continue;
  const id=scoreCell.match(/href="Default\.aspx\?pageId=29(?:&amp;|&)macId=(\d{4,9})"/i)?.[1];
  const home=teams[clubId(cell(row,"haftaninMaclariEv"))];
  const away=teams[clubId(cell(row,"haftaninMaclariDeplasman"))];
  if(!id||!home||!away||home===away)continue;
  const [,d,m,y,h,min]=match,local=`${y}-${m}-${d}`;
  const wall=Date.parse(`${local}T${h}:${min}:00Z`),kickoff=wall-3*3_600_000;
  if(!Number.isFinite(wall)||new Date(wall).toISOString().slice(0,10)!==local||(+y!==season&&+y!==season+1)||
   kickoff<=now||kickoff>now+10*day)continue;
  if(ids.has(id))return [];
  ids.add(id);rows.push({id:"tff-"+id,home,away,kickoff:new Date(kickoff).toISOString(),score:null,
   sourceUrl:"https://www.tff.org/Default.aspx?pageID=29&macID="+id});
 }
 return rows.filter(r=>rows.filter(p=>samePair(p,r)).length===1);
}

export async function readTffSchedule(league:League,season:number,request:typeof fetch,now:number):Promise<Feed|null>{
 if(league.slug!==tffLeagueSlug)return null;
 const load=async()=>{
  try{
   const r=await request(tffScheduleUrl,{signal:AbortSignal.timeout(6500),cache:"no-store",redirect:"error"});
   if(!r.ok||r.url&&r.url!==tffScheduleUrl)return [];
   const bytes=await r.arrayBuffer();
   if(bytes.byteLength>700_000)return [];
   // The fixture fields and IDs are ASCII. The TFF site is Windows-1254.
   return parseTffSchedule(new TextDecoder().decode(bytes),season,now);
  }catch{return [];}
 };
 const fixtures=await load();
 if(fixtures.length)return {league,season,fixtures,source:{name:"TFF · resmî haftalık fikstür",url:tffScheduleUrl},
  fetchedAt:new Date(now).toISOString(),partial:true};
 // A checked week snapshot is a short-lived backup, never a new live observation.
 const checked=Date.parse(snapshot.checkedAt);
 if(season!==snapshot.season||now<checked||now-checked>day)return null;
 const lastKnown:Fixture[]=snapshot.fixtures.filter(f=>Date.parse(f.kickoff)>now);
 return lastKnown.length?{league,season,fixtures:lastKnown,source:{name:"TFF · son doğrulanan haftalık fikstür",url:tffScheduleUrl},
  fetchedAt:snapshot.checkedAt,partial:true}:null;
}

export function mergeTffSchedule(primary:Feed|null,official:Feed,now:number):Feed{
 if(!primary)return official;
 const nearby=(a:Fixture,b:Fixture)=>samePair(a,b)&&Math.abs(Date.parse(a.kickoff)-Date.parse(b.kickoff))<=7*day;
 const rows=primary.fixtures.map(f=>{
  if(f.score||f.postponed||f.live||Date.parse(f.kickoff)+day<now)return f;
  const matches=official.fixtures.filter(r=>nearby(f,r));
  if(matches.length!==1||primary.fixtures.filter(p=>nearby(p,matches[0])).length!==1)return f;
  const row=matches[0];
  const offline=official.source.name==="TFF · son doğrulanan haftalık fikstür";
  if(offline&&!f.dateOnly&&Date.parse(f.kickoff)!==Date.parse(row.kickoff))return f;
  // A previously settled or postponed occurrence must not be recreated as a new match.
  // Preserve the provider's stable match ID, already used in saved records.
  return {...f,kickoff:row.kickoff,dateOnly:undefined,sourceUrl:row.sourceUrl};
 });
 for(const r of official.fixtures)if(!primary.fixtures.some(f=>nearby(f,r)))rows.push(r);
 return {...primary,fixtures:rows,source:{...primary.source,upstream:official.source}};
}
