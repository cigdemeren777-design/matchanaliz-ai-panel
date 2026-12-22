import {teamKey} from "./fixtures";
import type {Fixture,Score} from "./fixtures";

/** Records must already be proven to describe normal 90-minute results. A final
 * tournament score alone is not sufficient; goal reconstruction/provenance is
 * handled by the source normalizer. Unknown venue rows are not training data. */
export type NationalHistory=Fixture & {neutral?:boolean;regularTimeVerified?:boolean;dateOnly?:boolean;nationalTrainingEligible?:boolean};
type Played=NationalHistory & {score:Score;neutral:boolean};
export type NationalRates={home:number;away:number;leagueSample:number;homeSample:number;awaySample:number;homeLast:Played[];awayLast:Played[];model:"Milli takım Poisson v1 · deneysel";basis:"national"};
const day=86_400_000,window=4*366*day,minDuration=120*60_000;
const validScore=(score:unknown):score is Score=>Array.isArray(score)&&score.length===2&&score.every(n=>Number.isInteger(n)&&n>=0&&n<=30);
const rate=(value:number)=>Math.max(.05,Math.min(6,value));

/** Experimental, fixed-parameter cold start. No club priors, betting prices,
 * shots or future results enter this function. Team attack/defence is updated
 * against the current opponent strength, with shrinkage toward league rates.
 * Probability calibration is not established merely by producing goal rates. */
export function nationalRates(history:NationalHistory[],home:string,away:string,cutoff:number,neutral=false):NationalRates|null{
 if(!Number.isFinite(cutoff)||!home.trim()||!away.trim()||teamKey(home)===teamKey(away))return null;
 const seen=new Map<string,Played>(),conflicts=new Set<string>();
 for(const row of history){
  const time=Date.parse(row.kickoff);
  if(row.regularTimeVerified!==true||typeof row.neutral!=="boolean"||!validScore(row.score)||!Number.isFinite(time)||time+(row.dateOnly?2*day:minDuration)>cutoff||time<cutoff-window||!row.home?.trim()||!row.away?.trim()||teamKey(row.home)===teamKey(row.away))continue;
  const key=JSON.stringify([new Date(time).toISOString().slice(0,10),teamKey(row.home),teamKey(row.away)]);
  const prior=seen.get(key);
  if(prior&&(prior.score.join()!==row.score.join()||prior.neutral!==row.neutral)){conflicts.add(key);continue;}
  if(!prior)seen.set(key,row as Played);
  else if(prior.nationalTrainingEligible!==row.nationalTrainingEligible)seen.set(key,{...prior,nationalTrainingEligible:false});
 }
 const evidence=[...seen.entries()].filter(([key])=>!conflicts.has(key)).map(([,row])=>row).sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
 // Verified individual games are useful evidence but cannot populate the rate
 // fit merely because their goals happened to be fully recorded. Only complete
 // competition/year or outcome-independent group-stage coverage is admitted
 // to avoid zero-score selection bias.
 const rows=evidence.filter(row=>row.nationalTrainingEligible===true);
 if(rows.length<30)return null;
 const homeKey=teamKey(home),awayKey=teamKey(away),involving=(items:Played[],key:string)=>items.filter(row=>teamKey(row.home)===key||teamKey(row.away)===key);
 const hRows=involving(rows,homeKey),aRows=involving(rows,awayKey),hEvidence=involving(evidence,homeKey),aEvidence=involving(evidence,awayKey);
 if(hRows.length<5||aRows.length<5||hEvidence.length<5||aEvidence.length<5||cutoff-Date.parse(hEvidence.at(-1)!.kickoff)>180*day||cutoff-Date.parse(aEvidence.at(-1)!.kickoff)>180*day)return null;
 const goals=rows.reduce((n,row)=>n+row.score[0]+row.score[1],0);
 if(goals<=0)return null;
 const base=goals/(2*rows.length),venues=rows.filter(row=>!row.neutral);
 const homeGoals=venues.reduce((n,row)=>n+row.score[0],5*base),awayGoals=venues.reduce((n,row)=>n+row.score[1],5*base);
 // Symmetric log home effect; neutral matches receive no venue advantage.
 const advantage=Math.max(-.35,Math.min(.35,.5*Math.log(homeGoals/awayGoals)));
 const states=new Map<string,{attack:number;defence:number;n:number}>();
 const team=(key:string)=>{let state=states.get(key);if(!state){state={attack:0,defence:0,n:0};states.set(key,state);}return state;};
 const expected=(h:ReturnType<typeof team>,a:ReturnType<typeof team>,onNeutral:boolean):Score=>[
  rate(base*Math.exp((onNeutral?0:advantage)+h.attack-a.defence)),
  rate(base*Math.exp((onNeutral?0:-advantage)+a.attack-h.defence)),
 ];
 for(const row of rows){
  const h=team(teamKey(row.home)),a=team(teamKey(row.away)),[lh,la]=expected(h,a,row.neutral);
  const kh=.03*(1+3/(1+h.n/4)),ka=.03*(1+3/(1+a.n/4));
  h.attack+=kh*(row.score[0]-lh);a.defence-=ka*(row.score[0]-lh);
  a.attack+=ka*(row.score[1]-la);h.defence-=kh*(row.score[1]-la);
  for(const state of [h,a]){state.attack=Math.max(-1.5,Math.min(1.5,state.attack*.995));state.defence=Math.max(-1.5,Math.min(1.5,state.defence*.995));state.n++;}
 }
 const [h,a]=expected(team(homeKey),team(awayKey),neutral);
 if(!Number.isFinite(h)||!Number.isFinite(a))return null;
 return {home:h,away:a,leagueSample:rows.length,homeSample:hRows.length,awaySample:aRows.length,homeLast:hEvidence.slice(-5).reverse(),awayLast:aEvidence.slice(-5).reverse(),model:"Milli takım Poisson v1 · deneysel",basis:"national"};
}
