import priorFile from "./prior.json";
import {teamKey, sameTeam} from "./fixtures";
import type {Fixture, Score} from "./fixtures";

// Team strength model v0.2 (walk-forward tested on 22 leagues, 2012–2026; see the project roadmap).
// Each team has an attack and a defence value on the log scale. They start from the end of the previous
// seasons (prior.json) and are updated after every match by the gap between the observed and expected goals.
// Where the source reports shots on target, the observed value mixes goals with shot-based goals.
type LeaguePrior = {cH:number; cA:number; conv:number; teams:Record<string,number[]>};
const priors = (priorFile as {leagues:Record<string,LeaguePrior>}).leagues;
// The frozen state already includes results through this date. It must never
// inform an earlier prediction or be updated with those results a second time.
export const priorAvailableAt=Date.parse(priorFile.builtFrom+"T00:00:00Z")+86_400_000;
// Tuned on 2012–2022 only. "warm": earlier seasons known. "cold": this season only.
const warm = {k:0.02, boost:1, shots:0.4, newcomer:-0.25};
const cold = {k:0.03, boost:3, shots:0.7, newcomer:0};
const leagueRate = 0.002;
// Dixon–Coles low-score correction for the full-time score table.
export const lowScoreRho = -0.08;

type Played = Fixture & {score:Score};
export type GoalRates = {home:number; away:number; basis:"history"|"season"; known:[boolean,boolean]};

export function hasPrior(slug:string) { return slug in priors; }

/** Expected goals for home and away from all matches finished before the fixture (any order). */
export function goalRates(history:Played[], home:string, away:string, slug:string, cutoff=Date.now()):GoalRates|null {
  const prior = cutoff>=priorAvailableAt?priors[slug]:undefined;
  const rows = history.filter(row=>{
    const time=Date.parse(row.kickoff);
    return Number.isFinite(time)&&time+(row.dateOnly?48:2)*3_600_000<=cutoff&&(!prior||time>=priorAvailableAt);
  }).sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
  const set = prior ? warm : cold;
  let cH:number, cA:number, conv:number;
  if (prior) ({cH,cA,conv} = prior);
  else {
    if (!rows.length) return null;
    let h=0, a=0, shots=0, goals=0;
    for (const row of rows) {
      h+=row.score[0]; a+=row.score[1];
      if (row.shots) { shots+=row.shots[0]+row.shots[1]; goals+=row.score[0]+row.score[1]; }
    }
    if (h<=0||a<=0) return null;
    cH=Math.log(h/rows.length); cA=Math.log(a/rows.length); conv=shots>0?goals/shots:0.3;
  }
  const start = new Map<string,number[]>();
  if (prior) for (const [name,value] of Object.entries(prior.teams)) start.set(teamKey(name),value);
  const state = new Map<string,{att:number; def:number; n:number; known:boolean}>();
  const team = (name:string) => {
    const key = teamKey(name);
    let value = state.get(key);
    if (!value) {
      let seed = start.get(key);
      if (!seed&&prior) seed = Object.entries(prior.teams).find(([other])=>sameTeam(other,name))?.[1];
      value = {att:seed?.[0]??set.newcomer, def:seed?.[1]??set.newcomer, n:0, known:!!seed};
      state.set(key,value);
    }
    return value;
  };
  const expected = (h:{att:number;def:number}, a:{att:number;def:number}):Score =>
    [Math.min(6,Math.exp(cH+h.att-a.def)), Math.min(6,Math.exp(cA+a.att-h.def))];
  for (const row of rows) {
    const h=team(row.home), a=team(row.away);
    const [l1,l2]=expected(h,a);
    let [y1,y2]:Score=row.score;
    if (row.shots) {
      y1=(1-set.shots)*y1+set.shots*conv*row.shots[0];
      y2=(1-set.shots)*y2+set.shots*conv*row.shots[1];
      const total=row.shots[0]+row.shots[1];
      if (total>0) conv+=0.01*(row.score[0]+row.score[1]-conv*total)/total;
    }
    const e1=y1-l1, e2=y2-l2;
    const kh=set.k*(1+set.boost/(1+h.n/4)), ka=set.k*(1+set.boost/(1+a.n/4));
    h.att+=kh*e1; a.def-=ka*e1; a.att+=ka*e2; h.def-=kh*e2;
    cH+=leagueRate*(row.score[0]-l1)/Math.max(l1,0.3)*0.5;
    cA+=leagueRate*(row.score[1]-l2)/Math.max(l2,0.3)*0.5;
    h.n++; a.n++;
  }
  const h=team(home), a=team(away);
  const [homeGoals,awayGoals]=expected(h,a);
  return {home:homeGoals, away:awayGoals, basis:prior?"history":"season", known:[h.known,a.known]};
}
