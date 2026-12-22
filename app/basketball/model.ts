import type {HalfQuote} from "../../lib/iddaa-source";
import {jointForecast,leagueReference,type Scenarios} from "./scenarios";
import ratings from "./ratings.json";
import trained from "./validated-form-model.json";
export const nbaSource="https://www.espn.com/nba/scoreboard";
const provider="https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const dayMs=86_400_000;
type Team={id:string;name:string};
type State="upcoming"|"live"|"final"|"postponed"|"unknown";
export type Game={id:string;tipoff:string;home:Team;away:Team;state:State;score:[number,number]|null;halfTotal?:number;neutral:boolean;regular:boolean};
export type Form={games:number;wins:number;scored:number;allowed:number};
export type Projection={halfForecast?:{points:number;quote?:HalfQuote};scenarios?:Scenarios;homeChance:number;awayChance:number;homePoints:number;awayPoints:number;homeForm:Form;awayForm:Form;
 method?:"validated-form";expectedMargin?:number;totalInterval?:[number,number];marginInterval?:[number,number];pointThresholds?:{total:{points:number;chance:number}[];homeBySix:number}};
export type Card=Game&{projection:Projection|null;reason?:string};
export type Board={date:string;checkedAt:string;partial:boolean;games:Card[]};
type RawTeam={linescores?:{period?:number;value?:unknown}[];id?:unknown;team?:{id?:unknown;displayName?:unknown};score?:unknown;homeAway?:unknown};
type RawGame={id?:unknown;date?:unknown;season?:{type?:unknown};seasonType?:{id?:unknown};status?:Status;competitions?:{date?:unknown;status?:Status;neutralSite?:unknown;competitors?:RawTeam[];notes?:{headline?:unknown}[]}[]};
type Status={type?:{state?:unknown;name?:unknown;completed?:unknown}};

export function parseDay(date:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return NaN;
 const t=Date.parse(date+"T00:00:00Z");
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===date?t-3*3_600_000:NaN;
}
export function turkeyDay(now:number){return new Date(now+3*3_600_000).toISOString().slice(0,10);}
function team(raw:RawTeam|undefined):Team|null{
 const id=raw?.team?.id??raw?.id,name=raw?.team?.displayName;
 return typeof id==="string"&&/^\d{1,5}$/.test(id)&&typeof name==="string"&&name.trim().length>=2&&name.length<70?{id,name:name.trim()}:null;
}
function points(raw:unknown):number|null{
 const v=raw&&typeof raw==="object"?(raw as {value?:unknown}).value:raw;
 const num=typeof v==="number"?v:typeof v==="string"&&/^\d{1,3}$/.test(v)?Number(v):NaN;
 return Number.isInteger(num)&&num>=0&&num<=250?num:null;
}
function firstHalf(team:RawTeam|undefined,final:number|null){
 const periods=team?.linescores;
 if(!Array.isArray(periods)||final===null)return null;
 let sum=0;
 for(const period of [1,2]){
  const ordered=periods.length>=4&&periods.every(row=>row&&row.period===undefined);
  const rows=ordered?[periods[period-1]]:periods.filter(row=>row?.period===period);
  const value=points(rows[0]?.value);
  if(rows.length!==1||value===null)return null;
  sum+=value;
 }
 return sum<=final?sum:null;
}
export function parseGame(raw:RawGame,history=false):Game|null{
 if(!raw||typeof raw!=="object"||typeof raw.id!=="string"||!/^\d{1,14}$/.test(raw.id)||raw.competitions?.length!==1)return null;
 const comp=raw.competitions[0], ts=Date.parse(typeof (comp?.date??raw.date)==="string"?String(comp?.date??raw.date):"");
 if(!Number.isFinite(ts)||!Array.isArray(comp.competitors)||comp.competitors.length!==2)return null;
 const h=comp.competitors.find(r=>r?.homeAway==="home"),a=comp.competitors.find(r=>r?.homeAway==="away");
 const home=team(h),away=team(a);if(!home||!away||home.id===away.id)return null;
 const type=(comp.status??raw.status)?.type;
 const hp=points(h?.score),ap=points(a?.score);
 const stop=typeof type?.name==="string"&&/(POSTPONED|CANCELED|CANCELLED|SUSPENDED|DELAYED|FORFEIT)/.test(type.name);
 const state:State=stop?"postponed":type?.state==="post"&&type.completed===true&&type.name==="STATUS_FINAL"&&hp!==null&&ap!==null&&hp>0&&ap>0&&hp!==ap?"final":
  type?.state==="in"?"live":type?.state==="pre"&&type.name==="STATUS_SCHEDULED"?"upcoming":"unknown";
 const cupFinal=["401607495","401734908","401809839","401909456"].includes(raw.id)||Array.isArray(comp.notes)&&
  comp.notes.some(note=>typeof note?.headline==="string"&&/^NBA (?:Cup|In-Season Tournament) Championship$/i.test(note.headline.trim()));
 const seasonType=raw.season?.type??raw.seasonType?.id;
 const homeHalf=firstHalf(h,hp),awayHalf=firstHalf(a,ap);
 return {...(state==="final"&&homeHalf!==null&&awayHalf!==null?{halfTotal:homeHalf+awayHalf}:{}),id:raw.id,tipoff:new Date(ts).toISOString(),home,away,state,score:(state==="live"||state==="final")&&hp!==null&&ap!==null?[hp,ap]:null,
  neutral:comp.neutralSite===true,regular:!cupFinal&&(seasonType===2||seasonType==="2"||(history&&seasonType===undefined))};
}
function unique(games:Game[]){
 const found=new Map<string,Game>(),bad=new Set<string>();
 for(const game of games){const old=found.get(game.id);if(old&&JSON.stringify(old)!==JSON.stringify(game))bad.add(game.id);else found.set(game.id,game);}
 return [...found.values()].filter(g=>!bad.has(g.id));
}
function historyRows(teamId:string,games:Game[],cutoff:number,skipId:string,neutral=true){
 return unique(games).filter(g=>g.id!==skipId&&g.regular&&g.state==="final"&&g.score&&
  (neutral||!g.neutral)&&Date.parse(g.tipoff)+4*3_600_000<=cutoff&&
  (g.home.id===teamId||g.away.id===teamId)).sort((a,b)=>Date.parse(b.tipoff)-Date.parse(a.tipoff));
}
function summarize(teamId:string,rows:Game[]):Form|null{
 if(rows.length<5)return null;
 let totalFor=0,totalAgainst=0,wins=0;
 for(const g of rows){const [s,c]=g.home.id===teamId?g.score!:[g.score![1],g.score![0]];
  totalFor+=s;totalAgainst+=c;wins+=Number(s>c);}
 return {games:rows.length,wins,scored:totalFor/rows.length,allowed:totalAgainst/rows.length};
}
export function form(teamId:string,games:Game[],cutoff:number,skipId:string):Form|null{
 return summarize(teamId,historyRows(teamId,games,cutoff,skipId).slice(0,10));
}
const shrink=(value:number,n:number)=>(value*n+114*4)/(n+4);
// Only count short turnarounds with a recent final on both schedules.
export function restEdge(g:Game,home:Game[],away:Game[],now:number){
 const start=Date.parse(g.tipoff);
 if(g.neutral||start-now>24*3600000)return 0;
 const hours=[home,away].map(rows=>(start-Date.parse(rows[0]?.tipoff))/3600000);
 if(!hours.every(h=>h>=16&&h<=7*24))return 0;
 return Number(hours[1]<=32)-Number(hours[0]<=32);
}
const snapshots:Record<string,number[]>=ratings;
const epochs=Object.keys(snapshots).map(Number).sort((a,b)=>b-a);
export function scheduleMargin(g:Game,now:number){
 const tip=Date.parse(g.tipoff);
 const epoch=epochs.find(t=>t<=now);
 if(!epoch||tip-epoch>14*dayMs||now>=tip||g.neutral||!g.regular)return null;
 const row=snapshots[epoch];
 if(![g.home.id,g.away.id].every(id=>/^[1-9]\d?$/.test(id)&&Number.isFinite(row[Number(id)])))return null;
 return row[Number(g.home.id)]-row[Number(g.away.id)]+2;
}
// Standard normal CDF (A&S 26.2.17). Use the continuous line with overtime included.
function normalCdf(z:number){
 if(z===0)return 0.5;
 const t=1/(1+0.2316419*Math.abs(z));
 const poly=t*(0.319381530+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 const tail=Math.exp(-z*z/2)*poly/Math.sqrt(2*Math.PI);
 return z<0?tail:1-tail;
}
function learned(g:Game,homeRows:Game[],awayRows:Game[],now:number) {
 if(g.neutral)return null;
 const teams=[g.home.id,g.away.id];
 const past=[historyRows(teams[0],homeRows,now,g.id,false),historyRows(teams[1],awayRows,now,g.id,false)];
 const recent=past.map((rows,i)=>summarize(teams[i],rows.slice(0,10)));
 const season=past.map((rows,i)=>summarize(teams[i],rows));
 if(!recent[0]||!recent[1]||!season[0]||!season[1])return null;
 const shortTotal=recent.reduce((sum,f)=>sum+(shrink(f!.scored,f!.games)+shrink(f!.allowed,f!.games))/2,0);
 // Equal team weights even when one side has played fewer games.
 const extended=past.every(rows=>rows.length>=10);
 const longTotal=extended?past.reduce((sum,rows)=>{
  const sample=rows.slice(0,20);
  return sum+sample.reduce((v,r)=>v+r.score![0]+r.score![1],0)/(2*sample.length);
 },0):shortTotal;
 const total=(shortTotal+longTotal)/2;
 const features=[...recent.flatMap(x=>[x!.scored,x!.allowed]),...season.flatMap(x=>[
  (x!.scored*x!.games+1140)/(x!.games+10),(x!.allowed*x!.games+1140)/(x!.games+10)])];
 const predict=(coef:number[],bias:number)=>features.reduce((value,f,i)=>value+f*coef[i],bias);
 const rest=restEdge(g,past[0],past[1],now);
 // Limit blowout leverage, remove home advantage, shrink small samples.
 const strength=(i:number,n:number)=>{
  const rows=past[i].slice(0,n);
  return rows.reduce((sum,row)=>{
   const margin=row.score![0]-row.score![1];
   const adjusted=Math.max(-20,Math.min(20,margin))-2;
   return sum+(row.home.id===teams[i]?adjusted:-adjusted);
  },0)/(rows.length+8);
 };
 const alternative=0.21562084+0.10837499*(strength(0,82)-strength(1,82))
  +0.06871743*(strength(0,20)-strength(1,20))+0.41717852*rest;
 const baseLogit=0.75*predict(trained.win_coef,trained.win_intercept)+0.25*alternative;
 const baseMargin=predict(trained.point_coef[0],trained.point_intercept[0])-predict(trained.point_coef[1],trained.point_intercept[1])+rest*2;
 // A partial feed of repeated matchups cannot represent a season schedule.
 const diverse=past.every((rows,i)=>new Set(rows.map(r=>r.home.id===teams[i]?r.away.id:r.home.id)).size>=3);
 const adjusted=diverse?scheduleMargin(g,now):null;
 const weight=adjusted===null?0:0.5*Math.max(0,1-Math.max(...past.map(rows=>rows.length))/30);
 const logit=(1-weight)*baseLogit+weight*((adjusted??0)+2*rest)/8;
 const expectedMargin=(1-weight)*baseMargin+weight*((adjusted??0)+2*rest);
 if(!Number.isFinite(logit)||!Number.isFinite(expectedMargin)||Math.abs(expectedMargin)>=total)return null;
 const homeChance=1/(1+Math.exp(-logit));
 const interval=(center:number,offsets:number[]):[number,number]=>[center+offsets[0],center+offsets[1]];
 const above=(center:number,threshold:number,residuals:number[])=>residuals.filter(r=>r>threshold-center).length/residuals.length;
 // Keep the original calibration for lines without repeatable gains.
 const lines=[210.5,220.5,230.5].map(points=>({points,chance:above(shortTotal,points,trained.calibration.panelTotalResiduals)}));
 if(extended)lines[2].chance=Math.min(lines[1].chance,normalCdf((total-230.5)/19));
 const homeBySix=above(expectedMargin,5.5,trained.calibration.candidateMarginResiduals);
 const tipoff=Date.parse(g.tipoff);
 const modern=tipoff>=Date.UTC(2022,9,1);
 const scenarioInput=(form:Form)=>form.scored-form.allowed;
 const scenarioEdge=(.375*(scenarioInput(recent[0])-scenarioInput(recent[1])+
    scenarioInput(season[0])-scenarioInput(season[1]))+2+2*rest)/8;
 if(modern&&extended){
  // Blend the original 220.5 estimate with the teams' season-relative scoring pace.
  const ten=(recent[0].scored+recent[0].allowed+recent[1].scored+recent[1].allowed)/2;
  const seasonTotal=(season[0].scored+season[0].allowed+season[1].scored+season[1].allowed)/2;
  const center=(ten+longTotal+seasonTotal-leagueReference(now,tipoff))/2;
  const chance=(lines[1].chance+normalCdf((center-220.5)/19))/2;
  lines[1].chance=Math.max(lines[2].chance,Math.min(lines[0].chance,chance));
 }
 return {homeChance,awayChance:1-homeChance,homePoints:(total+expectedMargin)/2,awayPoints:(total-expectedMargin)/2,
  expectedMargin,method:"validated-form" as const,totalInterval:interval(total,trained.calibration.total80),
  marginInterval:interval(expectedMargin,trained.calibration.margin80),
  pointThresholds:{total:lines,homeBySix},
  ...(modern?{scenarios:jointForecast(homeChance,lines[1].chance,homeBySix,scenarioEdge)}:{})};
}
export function project(g:Game,homeRows:Game[],awayRows:Game[],now:number,quote?:HalfQuote):Projection|null{
 const tipoff=Date.parse(g.tipoff);
 if(!g.regular||g.state!=="upcoming"||!(now<tipoff))return null;
 const homeForm=form(g.home.id,homeRows,now,g.id),awayForm=form(g.away.id,awayRows,now,g.id);
 if(!homeForm||!awayForm)return null;
 const edge=g.neutral?0:1.25;
 const homePoints=(shrink(homeForm.scored,homeForm.games)+shrink(awayForm.allowed,awayForm.games))/2+edge;
 const awayPoints=(shrink(awayForm.scored,awayForm.games)+shrink(homeForm.allowed,homeForm.games))/2-edge;
 const homeChance=1/(1+Math.exp(-(homePoints-awayPoints)/7.5));
 const base={homeChance,awayChance:1-homeChance,homePoints,awayPoints,homeForm,awayForm};
 const projection={...base,...learned(g,homeRows,awayRows,now)};
 const samples=[homeRows,awayRows].map((rows,index)=>{
  const teamId=index===0?g.home.id:g.away.id;
  return historyRows(teamId,rows,now,g.id).filter(row=>row.halfTotal!==undefined).slice(0,10);
 });
 if(samples.some(rows=>rows.length<5))return projection;
 const totals=unique(samples.flat()).map(row=>row.halfTotal!);
 if(totals.length<5)return projection;
 const average=(values:number[])=>values.reduce((sum,n)=>sum+n,0)/values.length;
 let estimate=average(totals);
 if(quote){
  const high=totals.filter(n=>n>quote.line),low=totals.filter(n=>n<quote.line);
  if(high.length>=2&&low.length>=2){
   const above=quote.under/(quote.under+quote.over);
   estimate=above*average(high)+(1-above)*average(low);
   return {...projection,halfForecast:{points:Math.round(estimate),quote}};
  }
 }
 return {...projection,halfForecast:{points:Math.round(estimate)}};
}
async function retrieve(url:string,request:typeof fetch){
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),7500);
 try{
  const r=await request(url,{headers:{accept:"application/json"},signal:controller.signal});
  if(!r.ok)throw new Error("NBA source");
  const json=await r.json() as {events?:RawGame[];team?:{id?:unknown};season?:{year?:unknown;type?:unknown}};
  if(!Array.isArray(json.events)||json.events.length>140)throw new Error("NBA response");
  return {...json,events:json.events};
 }finally{clearTimeout(timeout);}
}
export async function readBoard(date:string,now:number,request:typeof fetch=fetch,loadQuotes?:()=>Promise<(home:string,away:string,start:number)=>Promise<HalfQuote|undefined>>):Promise<Board>{
 const start=parseDay(date);
 if(!Number.isFinite(start)||Math.abs(start-parseDay(turkeyDay(now)))>7*dayMs)throw new RangeError("date");
 const days=[new Date(start).toISOString().slice(0,10),date];
 let partial=false;
 const feeds=await Promise.allSettled(days.map(d=>retrieve(provider+"/scoreboard?dates="+d.replaceAll("-",""),request)));
 if(feeds.every(r=>r.status==="rejected"))throw new Error("NBA scoreboard unavailable");
 const valid=feeds.flatMap(r=>{
   if(r.status==="rejected"){partial=true;return [];}
   return r.value.events.flatMap(raw=>{const parsed=parseGame(raw);if(!parsed){partial=true;return [];}return [parsed];});
 });
 const games=unique(valid).filter(g=>{const t=Date.parse(g.tipoff);return t>=start&&t<start+dayMs;})
 .sort((a,b)=>Date.parse(a.tipoff)-Date.parse(b.tipoff));
 const upcoming=games.filter(g=>g.regular&&g.state==="upcoming"&&Date.parse(g.tipoff)>now);
 const ids=[...new Set(upcoming.flatMap(g=>[g.home.id,g.away.id]))];
 const season=Number(date.slice(0,4))+(Number(date.slice(5,7))>=7?1:0);
 const quoteReader=upcoming.length?loadQuotes?.().catch(()=>undefined):undefined;
 const histories=new Map<string,Game[]>();
 for(let i=0;i<ids.length;i+=6) await Promise.all(ids.slice(i,i+6).map(async id=>{
  try{
   const response=await retrieve(provider+"/teams/"+id+"/schedule?season="+season+"&seasontype=2",request);
   if(response.team?.id!==id||response.season?.year!==season||response.season?.type!==2)throw new Error();
   histories.set(id,response.events.flatMap(raw=>{const g=parseGame(raw,true);return g?[g]:[];}));
  }catch{partial=true;}
 }));
 const reader=await quoteReader;
 return {date,checkedAt:new Date(now).toISOString(),partial,games:await Promise.all(games.map(async g=>{
  const quote=reader&&upcoming.includes(g)?await reader(g.home.name,g.away.name,Date.parse(g.tipoff)).catch(()=>undefined):undefined;
  const projection=project(g,histories.get(g.home.id)??[],histories.get(g.away.id)??[],now,quote);
  return {...g,projection,...(projection?{}:{reason:!g.regular?"Model yalnızca NBA normal sezonu için çalışır.":g.state!=="upcoming"||Date.parse(g.tipoff)<=now?"Maç önü tahmini artık üretilmez.":"Takım başına en az 5 tamamlanmış maç gerekli."})};
 }))};
}
