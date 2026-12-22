import {countKinds} from "./count-history";
import type {FinalCountTotals} from "./count-history";
import {teamKey} from "./fixtures";

export const shotJournalKinds=["homeShots","awayShots"] as const;
export const journalKinds=[...countKinds,...shotJournalKinds] as const;
export const teamShotJournalLine=3.5;
export type CountKind=keyof FinalCountTotals|typeof shotJournalKinds[number];
export type CountFixture={id:string;leagueId:string;season:number;home:string;away:string;kickoff:string;
  evidence?:{source:string;digest:string;observedAt:number;through:number;sample:number;
    previous:number[];current:number[]}};
export type CountObservation={value:number|null;sources:string[]};
export type CountResults=Partial<Record<CountKind,CountObservation>>;
export const countFixtureKey=(match:CountFixture)=>JSON.stringify([
  match.leagueId,match.season,teamKey(match.home),teamKey(match.away),Date.parse(match.kickoff),
]);
export const countLabels:Record<CountKind,string>={
  cards:"Maç kart adedi",cardsFirstHalf:"İlk yarı kart adedi",corners:"Maç korneri",cornersFirstHalf:"İlk yarı korneri",
  homeShots:"Ev sahibi isabetli şut",awayShots:"Deplasman isabetli şut",
};
export function combineCountObservation(before?:CountObservation,after?:CountObservation):CountObservation|undefined {
  if(!before||!after)return after??before;
  const agree=before.value===after.value;
  const corroborated=after.value!==null&&new Set(after.sources.flatMap(source=>{
    if(!URL.canParse(source))return [];
    const url=new URL(source);
    // Open Matchday can mirror ESPN. A second URL is not necessarily a second report.
    return url.pathname.includes("/open-matchday/")?[]:[url.hostname.replace(/^www\./,"")];
  })).size>=2;
  return {value:agree||corroborated?after.value:null,sources:[...new Set([...before.sources,...after.sources])].slice(0,6)};
}

export function combineCountResults(previous:CountResults,current:CountResults):CountResults {
  const out={...previous};
  for(const kind of journalKinds) {
    const result=combineCountObservation(previous[kind],current[kind]);
    if(result)out[kind]=result;
  }
  return out;
}

export type CountPick={kind:CountKind;label:string;league:string;line:number;direction:"over"|"under";p:number;outcome?:CountObservation;model?:string};
export function countPickHit(pick:CountPick) {
  const value=pick.outcome?.value;
  return value===undefined||value===null?null:pick.direction==="over"?value>pick.line:value<pick.line;
}

export function countJournalMetrics(rows:CountPick[]) {
  const grouped=new Map<string,{league:string;kind:CountKind;line:number;model?:string;n:number;hits:number;expectation:number;brier:number;logLoss:number}>();
  for(const row of rows) {
    const hit=countPickHit(row);
    if(hit===null)continue;
    if(!Number.isFinite(row.p)||row.p<0||row.p>1)continue;
    const key=JSON.stringify([row.league,row.kind,row.line,row.model]);
    const group=grouped.get(key)??{league:row.league,kind:row.kind,line:row.line,...(row.model?{model:row.model}:{}),n:0,hits:0,expectation:0,brier:0,logLoss:0};
    group.n++;
    group.hits+=Number(hit);
    group.expectation+=row.p;
    group.brier+=(row.p-Number(hit))**2;
    group.logLoss-=Math.log(Math.max(1e-8,hit?row.p:1-row.p));
    grouped.set(key,group);
  }
  return [...grouped.values()].sort((a,b)=>b.n-a.n).map(row=>({...row,expectation:row.expectation/row.n,brier:row.brier/row.n,logLoss:row.logLoss/row.n}));
}
