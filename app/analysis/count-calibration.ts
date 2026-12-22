import {teamKey} from "./fixtures";
import type {Fixture,Score} from "./fixtures";

export const countCalibrationFrom=Date.parse("2026-12-09T11:00:00Z");
export const cardTotalCalibrationName="Lig ve takım bağlamı · toplam kart";
export type MatchRates=Pick<Fixture,"kickoff"|"home"|"away">;
type Observation=MatchRates&{counts:Score};

const day=86_400_000;
const sides=[0,1] as const;
const clip=(n:number,max:number)=>Math.max(-max,Math.min(max,n));
const cardWeights=[-.03723917783050036,.06767760426724818,.07973654848251395,.02021897896791282,-.21869903071174615,.20750923769943008,-.1058013722908479];
const shotWeights=[.021162545840163666,.22339571423496302,-.0018048154248671668,.004231928076080893,.356387028664486,-.26723456719251015,-.10532046426393371];

/** Reweight a count distribution using the league's recent level, team form and pre-match goal rates. */
export function contextualCountDistribution(
  mass:number[],history:Observation[],fixture:MatchRates,expected:number,goals:Score,side?:0|1,
) {
  const card=side===undefined;
  const kickoff=Date.parse(fixture.kickoff);
  const recent=history.filter(row=>Date.parse(row.kickoff)>kickoff-45*day);
  const league=sides.map(i=>history.reduce((sum,row)=>sum+row.counts[i],0)/history.length);
  if(!league.every(n=>n>0)||!goals.every(n=>Number.isFinite(n)&&n>0)||!(expected>0))return null;
  const recentLevel=sides.map(i=>(recent.reduce((sum,row)=>sum+row.counts[i],0)+20*league[i])/(recent.length+20));
  const keys=[teamKey(fixture.home),teamKey(fixture.away)];
  const form=keys.map(key=>{
    let weight=5,forTeam=5,allowed=5;
    for(const row of history){
      const home=teamKey(row.home)===key;
      if(!home&&teamKey(row.away)!==key)continue;
      const i=home?0:1,j=1-i;
      const w=Math.exp((Date.parse(row.kickoff)-kickoff)/(90*day));
      weight+=w;
      forTeam+=w*row.counts[i]/league[i];
      allowed+=w*row.counts[j]/league[j];
    }
    return {made:forTeam/weight,allowed:allowed/weight};
  });
  const estimate=sides.map(i=>league[i]*form[i].made*form[1-i].allowed);
  const total=(values:number[])=>card?values[0]+values[1]:values[side];
  const logRatio=(a:number,b:number)=>clip(Math.log(Math.max(.01,a)/Math.max(.01,b)),1);
  const strong=card?Math.max(...goals):goals[side];
  const weak=card?Math.min(...goals):goals[1-side];
  const typical=side===0?[1.5,1.25]:[1.25,1.5];
  const features=[1,logRatio(total(estimate),expected),logRatio(total(recentLevel),total(league)),logRatio(total(league),expected),
    logRatio(strong,card?1.65:typical[0]),logRatio(weak,card?1:typical[1])];
  const weights=card?cardWeights:shotWeights;
  const tilt=features.reduce((sum,n,i)=>sum+n*weights[i],0);
  const adjusted=mass.map((p,n)=>{
    const position=clip((Math.min(n,card?13:10)-4.4)/(card?2.4:2.8),2.5);
    return p*Math.exp(tilt*position+weights[6]*position*position/2);
  });
  const sum=adjusted.reduce((a,b)=>a+b,0);
  return sum>0&&Number.isFinite(sum)?adjusted.map(p=>p/sum):null;
}
