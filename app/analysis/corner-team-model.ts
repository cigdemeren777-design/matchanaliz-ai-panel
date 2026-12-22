import {teamKey} from "./fixtures";
import type {CountForecast} from "./set-pieces";
import type {Fixture,Score} from "./fixtures";
import {goalRates} from "./ratings";
import {allocateCornerTotal,historicalCornerBaseline} from "./set-pieces";

// Frozen before the two chronological replays in corner-team-validation.json.
const coefficients=[
  0.002992393186868324,0.27769311491263865,-0.2203912074335286,0.0070773106346886695,
  0.0040613446411872116,-0.048357204172536174,-0.06832654896421657,-0.19489420415040803,
  0.11788414960911761,0.07467713739455788,-0.06982517168163557,-0.003030032012567315,
  -0.024794332608102595,0.03992372528316289,
];
const clip=(n:number,bound:number)=>Math.max(-bound,Math.min(bound,n));
const leagueMean=(pairs:Score[]):Score=>[
  pairs.reduce((sum,pair)=>sum+pair[0],0)/pairs.length,
  pairs.reduce((sum,pair)=>sum+pair[1],0)/pairs.length,
];

export function contextualTeamCorners(past:(Fixture&{score:Score;counts:Record<string,string>})[],fixture:Fixture,slug:string,dayStart:number,total?:CountForecast|null) {
  const {home,away}=fixture;
  const base=historicalCornerBaseline(past.map(row=>({...row.counts,home:row.home,away:row.away,
    date:row.kickoff.slice(0,10),time:row.kickoff.slice(11,16)})),home,away,slug);
  if(!base)return null;
  const goalMean=leagueMean(past.map(row=>row.score));
  if(goalMean.some(n=>n<=0))return null;
  const rates=goalRates(past,home,away,slug,dayStart+1);
  const expected=rates?[rates.home,rates.away]:goalMean;
  const ratings=expected.map((n,i)=>clip(Math.log(n/goalMean[i]),2));
  const shots=past.flatMap(row=>row.shots?[{home:teamKey(row.home),away:teamKey(row.away),counts:row.shots}]:[]);
  const shotMean=leagueMean(shots.map(row=>row.counts));
  const shotRatios=(team:string,own:boolean)=>{
    if(!shotMean.every(n=>n>0))return 0;
    const key=teamKey(team);
    let total=0,matches=0;
    for(const row of shots){
      if(row.home!==key&&row.away!==key)continue;
      const venue=row.home===key?0:1;
      const side=own?venue:1-venue;
      total+=row.counts[side]/shotMean[side];
      matches++;
    }
    return Math.log((total+10)/(matches+10));
  };
  const attack=[shotRatios(home,true),shotRatios(away,true)];
  const conceded=[shotRatios(home,false),shotRatios(away,false)];
  const [adjustedHome,adjustedAway]=[base.home,base.away].map((mean,i)=>{
    const j=1-i,r=ratings[i],s=ratings[j],a=attack[i],b=attack[j],c=conceded[i],d=conceded[j];
    const features=[1,r,s,Math.abs(r-s),r*s,r*r,s*s,a,b,c,d,Math.abs(a-b),a*b,c*d];
    const adjustment=features.reduce((sum,n,index)=>sum+n*coefficients[index],0);
    return mean*Math.exp(clip(adjustment,.4));
  });
  return allocateCornerTotal(total?.strengthBaseline?total:base,adjustedHome,adjustedAway);
}
