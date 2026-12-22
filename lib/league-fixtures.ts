import {tffCupSlug,readTffCup} from "./tff-cup";
import {cfaCupSlug,readCfaCup} from "./cfa-cup";
import {portugal2Slug,readPortugal2Calendar} from "./liga-portugal-2";
import {hnlSlug,hnlCalendar,recoverHnlFixtures} from "./hnl-score";
import {firstLeagueSlug,readFirstLeagueSchedule} from "./tff-first-league";
import {mergeTffSchedule,readTffSchedule} from "./tff-fixture-schedule";
import {readLeague} from "../app/analysis/feed-source";
import {parseInternationalFixtures} from "../app/analysis/international-source";
import {espnLeagues} from "../app/analysis/match-insights";
import {sameTeam} from "../app/analysis/fixtures";
import {normalizeArgentinePlayoffScore} from "../app/analysis/regulation-scores";
import type {Feed,Fixture,League} from "../app/analysis/fixtures";
const day=86_400_000;
const incompleteSchedules=new Set(["FRA_CUP_coupe-de-france","DEN_1_superliga","NOR_1_eliteserien","POR_CUP_taca-de-portugal","SAU_1_pro-league"]);
const splSchedule={
 slug:"SAU_1_pro-league",
 url:"https://images.spl.com.sa/image/private/fl_attachment/prd/m54jmnwpd2embhoz8bvb.pdf",
 checkedAt:"2026-11-26T17:46:00.000Z",
 fixtures:[
  {id:"spl-2026-112",home:"Al Fateh",away:"Al Riyadh",kickoff:"2026-11-26T14:25:00.000Z",score:null},
  {id:"spl-2026-109",home:"Abha",away:"Al Shabab",kickoff:"2026-11-26T15:05:00.000Z",score:null},
  {id:"spl-2026-115",home:"Al Faisaly",away:"Diriyah",kickoff:"2026-11-26T17:30:00.000Z",score:null},
 ],
};
// The Scottish FA published the Friday broadcast time and the common Saturday
// kickoff. Keep the source's dates bounded to this round.
const scottishCupSchedule={
 slug:"SCO_CUP_scottish-cup",
 url:"https://www.scottishfa.co.uk/en/news/scottish-gas-mens-scottish-cup-third-round-2026-2027-preview",
 checkedAt:"2026-11-27T06:45:00.000Z",
 fixtures:[
  ["Largs Thistle","Ayr"], ["Annan","Morton"], ["Bo'ness United","Brechin"],
  ["Clydebank FC","Livingston"], ["Cumnock Juniors","Arbroath"], ["Dumbarton","Johnstone Burgh"],
  ["East Kilbride","Clyde"], ["Elgin City","Partick Thistle"], ["Inverness","Cove Rangers"],
  ["Montrose","Hamilton"], ["Musselburgh","Airdrieonians"], ["Peterhead","Edinburgh City"],
  ["Queen of South","Dunfermline"], ["Queen's Park","Spartans"], ["Renfrew","Cumbernauld Colts"],
  ["Ross County","Brora Rangers"], ["Stenhousemuir","East Fife"], ["Stranraer","Clachnacuddin"],
  ["Threave Rovers","Alloa"], ["Troon FC","Raith"],
 ].map(([home,away],index)=>({id:`scottish-cup-2026-round3-${index+1}`,home,away,score:null,
  kickoff:index===0?"2026-11-27T19:30:00.000Z":"2026-11-28T15:00:00.000Z"})),
};

// NFF round 30. A short-lived source-backed supplement, not score evidence.
const norwayRound30={
 league:"NOR_1_eliteserien",
 url:"https://www.fotball.no/fotballdata/turnering/hjem/?fiksid=206092",
 checkedAt:"2026-12-13T18:12:00.000Z",
 expiresAt:"2026-12-15T00:00:00.000Z",
 fixtures:[
  ["Bodø/Glimt","Sarpsborg 08"],["Brann","Aalesund"],["Fredrikstad","Molde"],
  ["Lillestrøm","Tromsø"],["Rosenborg","KFUM Oslo"],["Sandefjord","Vålerenga"],
  ["Start","Kristiansund"],["Viking","HamKam"],
 ].map(([home,away],index)=>({id:`nff-${99120001233+index}`,home,away,kickoff:"2026-12-13T16:00:00.000Z",score:null})),
};

// Exact verified occurrences missing from otherwise populated league feeds.
// Bound these snapshots to the current recovery window.
const verifiedScheduleGaps=[
 {slug:"AUT_1_bundesliga",id:"oefbl-56751",home:"LASK",away:"Austria Vienna",
  kickoff:"2026-12-13T16:00:00.000Z",source:"ÖFBL · resmî maç merkezi",
  url:"https://www.bundesliga.at/de/spielbericht/saison-2026-2027/56751/matchcenter"},
 {slug:"CZE_1_chance-liga",id:"slavia-6846",home:"Slavia Praha",away:"Slovan Liberec",
  kickoff:"2026-12-13T17:00:00.000Z",source:"SK Slavia Praha · resmî maç merkezi",
  url:"https://www.slavia.cz/cze/online/6846"},
];
const gapCheckedAt="2026-12-13T20:11:00.000Z";
const cyprusRound14Recovery={
 slug:"CYP_1_first-division",
 checkedAt:"2026-12-15T19:13:00.000Z",
 expiresAt:"2026-12-18T17:00:00.000Z",
 url:"https://www.cfa.com.cy/En/fixtures/68153713",
 fixture:{id:"cfa-2026-r14-aradippou-omonia",home:"Omonia Aradippou",away:"Omonia",kickoff:"2026-12-15T17:00:00.000Z",score:null},
};

function officialSchedule(league:League,season:number,now:number):Feed|null {
 const cyprus=cyprusRound14Recovery;
 if(league.slug===cyprus.slug&&season===2026&&now>=Date.parse(cyprus.checkedAt)&&now<Date.parse(cyprus.expiresAt)){
  const source={name:"CFA · resmî 14. hafta fikstürü",url:cyprus.url};
  return {league,season,fixtures:[{...cyprus.fixture,sourceUrl:cyprus.url}],source,fetchedAt:cyprus.checkedAt,partial:true};
 }
 const gap=verifiedScheduleGaps.find(row=>row.slug===league.slug);
 if(gap&&season===2026&&now>=Date.parse(gapCheckedAt)&&now<Date.UTC(2026,11,15)){
  const {id,home,away,kickoff,url}=gap;
  return {league,season,fixtures:[{id,home,away,kickoff,score:null,sourceUrl:url}],
   source:{name:gap.source,url},fetchedAt:gapCheckedAt,partial:true};
 }
 if(league.slug===norwayRound30.league&&season===2026&&
    now>=Date.parse(norwayRound30.checkedAt)&&now<Date.parse(norwayRound30.expiresAt)){
  const source={name:"NFF · resmî maç programı",url:norwayRound30.url};
  return {league,season,fixtures:norwayRound30.fixtures.map(row=>({...row,sourceUrl:source.url})),
   source,fetchedAt:norwayRound30.checkedAt,partial:true};
 }
 const schedule=league.slug===splSchedule.slug?splSchedule:league.slug===scottishCupSchedule.slug?scottishCupSchedule:null;
 if(!schedule||season!==2026||now<Date.parse(schedule.checkedAt)||now>=Date.UTC(2026,10,schedule===splSchedule?28:29))return null;
 const source={name:schedule===splSchedule?"SPL · resmî maç programı":"Scottish FA · resmî maç programı",url:schedule.url};
 return {league,season,fixtures:schedule.fixtures.map(fixture=>({...fixture,sourceUrl:source.url})),
  source,fetchedAt:schedule.checkedAt,partial:true};
}

function combineSchedules(primary:Fixture[],supplement:Fixture[],source:string) {
 const samePair=(a:Fixture,b:Fixture)=>sameTeam(a.home,b.home)&&sameTeam(a.away,b.away);
 const nearby=(a:Fixture,b:Fixture)=>samePair(a,b)&&Math.abs(Date.parse(a.kickoff)-Date.parse(b.kickoff))<day;
 const sameDate=(a:Fixture,b:Fixture)=>samePair(a,b)&&a.kickoff.slice(0,10)===b.kickoff.slice(0,10);
 const updated=primary.map(fixture=>{
  if(!fixture.dateOnly||fixture.score)return fixture;
  const matches=supplement.filter(other=>sameDate(fixture,other));
  if(matches.length!==1||primary.filter(other=>sameDate(other,matches[0])).length!==1)return fixture;
  return {...fixture,kickoff:matches[0].kickoff,dateOnly:undefined,neutral:matches[0].neutral,sourceUrl:source};
 });
 return [...updated,...supplement.filter(row=>!primary.some(item=>nearby(item,row))).map(row=>({...row,sourceUrl:source}))];
}

/** Fetch sources on the server: mobile browsers need only this site's origin. */
export async function readSearchLeague(league:League,season:number,request:typeof fetch=fetch,now=Date.now(),checkBackup=false):Promise<Feed>{
 if(league.slug===tffCupSlug)return readTffCup(league,season,request,now);
 if(league.slug===firstLeagueSlug)return readFirstLeagueSchedule(league,season,request,now);
 if(league.slug===cfaCupSlug)return readCfaCup(league,season,request,now);
 if(league.slug===portugal2Slug)return readPortugal2Calendar(league,season,request,now);
 const tffRequest=readTffSchedule(league,season,request,now);
 let primary:Feed|null=null;
 try{primary=await readLeague(league,season,request);}catch{}
 if(league.slug===hnlSlug){
  const before=primary?.fixtures??[];
  const fixtures=await recoverHnlFixtures(before,request,now,season);
  if(fixtures!==before){
   const upstream={name:"HNL · resmî fikstür",url:hnlCalendar};
   primary={league,season,fixtures,source:primary?{...primary.source,upstream}:upstream,
    fetchedAt:new Date(now).toISOString(),partial:true};
  }
 }
 const tff=await tffRequest;
 if(tff)primary=mergeTffSchedule(primary,tff,now);
 const official=officialSchedule(league,season,now);
 if(official&&primary){
  const fixtures=combineSchedules(primary.fixtures,official.fixtures,official.source.url);
  if(fixtures.length!==primary.fixtures.length||fixtures.some((row,index)=>row!==primary!.fixtures[index])) {
   primary={...primary,fixtures,source:{...primary.source,upstream:official.source},partial:true};
  }
 }
 const code=espnLeagues[league.slug];
 const untimedUpcoming=primary?.fixtures.some(fixture=>fixture.dateOnly&&!fixture.score&&Date.parse(fixture.kickoff)+day>now&&Date.parse(fixture.kickoff)<=now+30*day);
 const fallback=primary??official;
 if(!code||!checkBackup&&primary&&!primary.partial&&!untimedUpcoming&&!incompleteSchedules.has(league.slug)){
  if(fallback)return fallback;
  throw Error("Fikstür alınamadı.");
 }
 try{
  const stamp=(t:number)=>new Date(t).toISOString().slice(0,10).replaceAll("-","");
  const start=Math.max(now-86400000,Date.UTC(season,0,1)),end=Math.min(now+30*86400000,Date.UTC(season+2,0,1)-1);
  if(start>end)throw Error();
  const url=`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${stamp(start)}-${stamp(end)}&limit=1000`;
  const response=await request(url,{signal:AbortSignal.timeout(10000),cache:"no-store"});if(!response.ok)throw Error();
  const raw=await response.text();if(raw.length>6000000)throw Error();const data=JSON.parse(raw);
  // This supplement provides schedules only; never infer final scores from cup totals.
  const extra=[season,season+1].flatMap(year=>parseInternationalFixtures(data,league,year,league.slug==="FRA_CUP_coupe-de-france")).filter(f=>Date.parse(f.kickoff)>(checkBackup||incompleteSchedules.has(league.slug)?now-day:now)&&Date.parse(f.kickoff)<=end+day)
    .map(f=>league.slug==="ARG_1_liga-profesional"&&season===2026?normalizeArgentinePlayoffScore(f,now):f);
  const base=fallback;
  // TFF has the authority for the scheduled league occurrence. Do not add
  // the same directed matchup on a second date from a delayed mirror.
  const candidates=tff?extra.filter(row=>!tff.fixtures.some(r=>sameTeam(r.home,row.home)&&sameTeam(r.away,row.away))):extra;
  const fixtures=combineSchedules(base?.fixtures??[],candidates,url);
  if(!fixtures.length)throw Error();
  const source=base?.source??{name:"ESPN · maç programı",url};
  return {...base,league,season,fixtures,source:{...source,...(base&&extra.length?{upstream:{name:"ESPN · maç programı",url}}:{})},
   fetchedAt:new Date(now).toISOString(),partial:(base?.partial??true)||data.events.length>=1000};
 }catch{
  if(fallback)return checkBackup?{...fallback,partial:true}:fallback;
  throw Error("Maç programına ulaşılamadı.");
 }
}
