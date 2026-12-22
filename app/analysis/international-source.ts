import type {Feed,Fixture,League} from "./fixtures";
import calendar from "../data/concacaf-november-fixtures.json";
import {sameTeam} from "./fixtures";
import {internationalCodes} from "./international-catalog";
type Entry={id?:unknown;date?:unknown;competitions?:{neutralSite?:boolean;status?:{type?:{name?:string}};competitors?:{homeAway?:string;team?:{displayName?:string}}[]}[]};
const official:Fixture={id:"official-canada-guatemala-6748",home:"Canada",away:"Guatemala",kickoff:"2026-11-17T01:00:00.000Z",score:null,neutral:false};
export const officialFixtureEvidence={...official,checkedOn:"2026-11-16",source:"https://www.canadasoccer.com/match/6748/",confirmation:"https://news.canadasoccer.com/canmnt-to-face-guatemala-in-202627-concacaf-nations-league-quarterfinals"};
export function parseInternationalFixtures(data:unknown,league:League,year:number,includeCupFinals=false):Fixture[]{
 const body=data as {events?:Entry[]};if(!body||!Array.isArray(body.events)||body.events.length>1000)throw new Error("Milli takım fikstürü okunamadı.");
 const rows=new Map<string,Fixture>(),conflicts=new Set<string>();
 for(const row of body.events){
  if(!row||typeof row.id!=="string"||!/^\d{5,12}$/.test(row.id)||typeof row.date!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.date)||!Number.isFinite(Date.parse(row.date))||new Date(row.date).getUTCFullYear()!==year)continue;
  const competitions=row.competitions;if(!Array.isArray(competitions)||competitions.length!==1)continue;
  const c=competitions[0],teams=c?.competitors;if(!Array.isArray(teams)||teams.length!==2)continue;
  const h=teams.filter(t=>t?.homeAway==="home"),a=teams.filter(t=>t?.homeAway==="away");if(h.length!==1||a.length!==1)continue;
  const hn=h[0].team?.displayName,an=a[0].team?.displayName;
  const home=typeof hn==="string"?hn.trim():"",away=typeof an==="string"?an.trim():"";
  if(!home||!away||home.length>100||away.length>100||home===away)continue;
  const state=c.status?.type?.name;
  if(!["STATUS_SCHEDULED","STATUS_FULL_TIME","STATUS_FINAL","STATUS_IN_PROGRESS","STATUS_HALFTIME"].includes(state??"")&&!(includeCupFinals&&["STATUS_FINAL_AET","STATUS_FINAL_PEN","STATUS_FULL_PEN"].includes(state??"")))continue;
  // No verified distinction between regular-time and extra-time score: keep score unknown.
  const fixture:Fixture={id:league.id+"-"+year+"-"+row.id,home,away,kickoff:new Date(row.date).toISOString(),score:null,...(typeof c.neutralSite==="boolean"?{neutral:c.neutralSite}:{})};
  const old=rows.get(fixture.id);if(old&&JSON.stringify(old)!==JSON.stringify(fixture))conflicts.add(fixture.id);rows.set(fixture.id,fixture);
 }
 return [...rows.values()].filter(row=>!conflicts.has(row.id));
}
export function officialConcacafFixtures(year:number,now:number):Fixture[]{
 if(year!==2026||now<Date.parse(calendar.publishedOn))return [];
 return calendar.records.filter(row=>Date.parse(row.kickoff)+6*3_600_000>now&&Date.parse(row.kickoff)<=now+7*86_400_000);
}
export async function readInternationalLeague(league:League,year:number,request:typeof fetch=fetch,now=Date.now()):Promise<Feed>{
 const code=Object.hasOwn(internationalCodes,league.slug)?internationalCodes[league.slug]:null;if(!code)throw new Error("Organizasyon desteklenmiyor.");
 const stamp=(time:number)=>new Date(time).toISOString().slice(0,10).replaceAll("-","");
 const day=86_400_000,from=Date.UTC(year,0,1),last=Date.UTC(year+1,0,1)-1;
 const current=year===new Date(now).getUTCFullYear();
 const start=current?Math.max(from,now-day):from,end=current?now+90*day:last;
 const address=(until:number,limit:number)=>`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${stamp(start)}-${stamp(until)}&limit=${limit}`;
 const get=(url:string)=>request(url,{cache:"no-store",signal:AbortSignal.timeout(10_000)});
 let url=address(end,1000),shortened=false;
 try{
  let response=await get(url);
  if(response.status===400&&current){
   await response.body?.cancel();
   url=address(Math.min(last,now+30*day),250);shortened=true;
   response=await get(url);
  }
  if(!response.ok)throw new Error();
  const raw=await response.text();if(raw.length>6_000_000)throw new Error();
  const data=JSON.parse(raw),fixtures=parseInternationalFixtures(data,league,year);
  // Explicit cancelled/conflicting provider events must never be resurrected by an older calendar.
  const additions=code==="concacaf.nations.league"&&(fixtures.length||data.events.length===0)?officialConcacafFixtures(year,now).filter(scheduled=>!(data.events as Entry[]).some(event=>{
    const c=event?.competitions?.[0],h=c?.competitors?.find(t=>t.homeAway==="home")?.team?.displayName,a=c?.competitors?.find(t=>t.homeAway==="away")?.team?.displayName;
    // Any explicit nearby provider decision (including cancellation or new time)
    // takes precedence over a published calendar for the same directed fixture.
    return typeof h==="string"&&typeof a==="string"&&sameTeam(h,scheduled.home)&&sameTeam(a,scheduled.away)&&typeof event.date==="string"&&Math.abs(Date.parse(event.date)-Date.parse(scheduled.kickoff))<7*86_400_000;
  })):[];
  return {league,season:year,fixtures:[...fixtures,...additions],source:{name:additions.length?"ESPN + CONCACAF tarihli resmî program (yedek kayıtlar canlı değil)":"ESPN · milli takım fikstürü",url},fetchedAt:new Date(now).toISOString(),partial:shortened||data.events.length>=1000||additions.length>0};
 }catch{
  const fallback=code==="concacaf.nations.league"?officialConcacafFixtures(year,now):[];
  if(!fallback.length)throw new Error("Milli takım kaynağına ulaşılamadı.");
  return {league,season:year,fixtures:fallback,source:{name:"CONCACAF · tarihli resmî Kasım programı (canlı değil)",url:calendar.source},fetchedAt:calendar.checkedOn,partial:true};
 }
}
