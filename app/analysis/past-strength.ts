import frozen from "../data/historical-strength.json";
import {sameTeam,teamKey} from "./fixtures";
import type {Candidate,Score} from "./fixtures";
import weights from "./past-strength-weights.json";

export const strengthModelName="Rakip gücü ve lig temposu · 2026-12";
export type StrengthHistory={
  season:number;slug:string;sample:number;teams:Record<string,number[]>;advantage:number;tempo:number;
  asOf:number;proof:string[];through:number;observedAt:number;source:string;digest:string;
};
const pinned:Readonly<Record<string,StrengthHistory>>=frozen;
const day=86_400_000;
export function archivedStrength(slug:string) {
  return Object.hasOwn(pinned,slug)?pinned[slug]:undefined;
}

// A snapshot must agree with the actual league archive in the request.
// A correction, ambiguous duplicate or incomplete feed falls back to that feed's own model.
function evidenceMatches(history:StrengthHistory,{fixture,feed}:Candidate,cutoff:number) {
  const rows=feed.shotHistory?.fixtures??feed.fixtures;
  if(rows.length<history.sample||!Array.isArray(history.proof)||history.proof.length!==history.sample)return false;
  const names=Object.keys(history.teams).sort();
  const indices=new Map(names.map((name,i)=>[name,i+1]));
  const keys=new Map<string,number>();
  const id=(team:string)=>{
    if(!keys.has(team))keys.set(team,indices.get(teamKey(team))??0);
    return keys.get(team);
  };
  const games=new Map<string,string|null>();
  for(const row of rows){
    const time=Date.parse(row.kickoff);
    if(row.id===fixture.id||row.dateOnly||!row.score||row.postponed||row.live||row.neutral||
      row.knockoutStage||row.promotionPlayoff||row.regularTimeVerified===false||!(time<history.asOf)||
      row.scoreObservedAt&&!(Date.parse(row.scoreObservedAt)<=cutoff))continue;
    const key=[Math.floor(time/day),id(row.home),id(row.away)].join(".");
    games.set(key,games.has(key)?null:row.score.join("."));
  }
  return history.proof.every(entry=>{
    const [d,h,a,x,y]=entry.split(".");
    return games.get(d+"."+h+"."+a)===x+"."+y;
  });
}

export function pastStrength({fixture,feed}:Candidate,at:number) {
  const {slug}=feed.league;
  const kickoff=Date.parse(fixture.kickoff);
  const cutoff=Math.min(at,kickoff);
  if(!Number.isFinite(cutoff)||feed.league.cup||fixture.dateOnly||fixture.postponed||fixture.neutral||
    fixture.promotionPlayoff||fixture.knockoutStage||fixture.resumeFrom||fixture.regularTimeVerified===false||
    sameTeam(fixture.home,fixture.away))return null;
  const target=Math.floor(kickoff/day)*day;
  // Never use the price of the predicted game, a same-day report or a later snapshot.
  for(const history of [feed.strengthHistory,archivedStrength(slug)]){
    if(!history||history.slug!==slug||history.season!==feed.season||history.sample<30||
      !(history.through<history.asOf&&history.asOf<=target-6*day&&target-history.through<=22*day&&
        history.asOf<=history.observedAt&&history.observedAt<=cutoff))continue;
    const lookup=(team:string)=>{
      const key=teamKey(team);
      if(Object.hasOwn(history.teams,key))return history.teams[key];
      const matches=Object.keys(history.teams).filter(name=>sameTeam(team,name));
      return matches.length===1?history.teams[matches[0]]:null;
    };
    const h=lookup(fixture.home),a=lookup(fixture.away);
    if(!h||!a||h===a||Math.min(h[0],a[0])<5)continue;
    if(!evidenceMatches(history,{fixture,feed},cutoff))continue;
    const edge=history.advantage+h[1]-a[1];
    const pace=history.tempo+h[2]+a[2]-Math.log(2.65);
    if(!Number.isFinite(edge)||!Number.isFinite(pace)||Math.abs(edge)>4||Math.abs(pace)>1)continue;
    const {advantage,tempo,source,observedAt,through,sample,digest}=history;
    return {edge,pace,advantage,tempo,source,observedAt,through,sample,digest,home:h[0],away:a[0]};
  }
  return null;
}

export type StrengthContext=NonNullable<ReturnType<typeof pastStrength>>;
export function linearPredictor(x:number[],w:number[]) {
  return x.length===w.length?x.reduce((sum,value,i)=>sum+value*w[i],0):NaN;
}

// Parameters were estimated on 2019/20–2022/23 with a shared log-link total
// and logistic goal split. One score grid serves 1X2, X2, halves and combinations.
export function strengthGoalRates(context:StrengthContext,baseline:Score) {
  const [h,a]=baseline;
  if(!(h>0&&a>0))return null;
  const {edge,pace,advantage,tempo}=context;
  const share=1/(1+Math.exp(-linearPredictor([1,Math.log(h/a),edge,edge*pace,advantage-.36],weights.goals.share)));
  const x=[1,Math.log((h+a)/2.65),pace,Math.abs(edge),tempo-Math.log(2.65)];
  const total=Math.exp(linearPredictor(x,weights.goals.total));
  const first=Math.exp(linearPredictor(x,weights.goals.first));
  const goals:Score=[total*share,total*(1-share)];
  if(!goals.every(n=>n>0&&n<=6)||!Number.isFinite(first))return null;
  return {goals,halfShare:Math.min(.65,Math.max(.25,first/total))};
}
