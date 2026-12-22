import {teamKey} from "./fixtures";
import type {Fixture,Score} from "./fixtures";
import selected from "./form-windows.json";
import {readCountPair} from "./count-source-fields";

type Market="cards"|"awayShots"|"half";
const table:Record<string,Partial<Record<Market,number>>>=selected;
const start=Date.parse("2026-12-21T12:00:00Z");

export function formSample(slug:string,market:Market,fixture:Fixture,rows:Fixture[],at:number){
  const n=Object.hasOwn(table,slug)?table[slug][market]:undefined;
  const time=Date.parse(fixture.kickoff),cut=Math.min(time,at);
  if(n===undefined||!(cut>=start)||fixture.score||fixture.dateOnly||fixture.live||fixture.postponed||
    fixture.neutral||fixture.knockoutStage||fixture.promotionPlayoff||fixture.resumeFrom||fixture.regularTimeVerified===false)return null;
  const teams=[teamKey(fixture.home),teamKey(fixture.away)];
  if(!teams[0]||!teams[1]||teams[0]===teams[1])return null;
  const sorted=rows.filter(r=>r.id!==fixture.id&&r.score&&!r.live&&!r.postponed&&!r.dateOnly&&!r.neutral&&
    !r.knockoutStage&&!r.promotionPlayoff&&!r.resumeFrom&&r.regularTimeVerified!==false&&
    Date.parse(r.kickoff)<Math.floor(time/86400000)*86400000&&Date.parse(r.kickoff)+10800000<=cut)
    .sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff));
  const values:number[]=[];
  for(const i of [0,1]){
    const games=sorted.filter(r=>teamKey(r.home)===teams[i]||teamKey(r.away)===teams[i]);
    if(games.length<(n||20)||new Set(games.map(r=>r.kickoff.slice(0,10))).size!==games.length)return null;
    for(const [j,row] of games.slice(0,n||games.length).entries()){
      if(row.scoreObservedAt&&!(Date.parse(row.scoreObservedAt)<=cut)||row.statisticsObservedAt!==undefined&&!(row.statisticsObservedAt<=cut))return null;
      const fields=row.counts??{};
      const yellow=readCountPair(fields,"yellow"),red=readCountPair(fields,"red");
      const pair:Score|undefined=market==="half"?row.halfScore:market==="awayShots"?row.shots:
        yellow&&red?[yellow[0]+red[0],yellow[1]+red[1]]:undefined;
      if(!pair||pair.length!==2||!pair.every(v=>Number.isInteger(v)&&v>=0&&v<=60)||
        ((row.disputedFields??0)&(market==="half"?1:market==="awayShots"?2:32))||
        market==="half"&&pair.some((v,k)=>v>row.score![k]))return null;
      if(!n||j<n)values.push(market==="awayShots"?pair[teamKey(row.home)===teams[i]?1-i:i]:pair[0]+pair[1]);
    }
  }
  return values;
}

export function blendWindow(mass:number[],sample:number[]|null){
  if(!sample?.length)return mass;
  const result=mass.map(p=>.9*p);
  for(const value of sample)result[Math.min(value,result.length-1)]+=.1/sample.length;
  return result;
}

// Invert the same first-half zero probability as the joint score engine.
export function formHalfShare(goals:Score,share:number,rho:number,sample:number[]|null){
  if(!sample?.length)return share;
  const [h,a]=goals;
  const over=(s:number)=>1-Math.exp(-(h+a)*s)+rho*h*a*Math.exp(-h-a)*s*s;
  const target=.9*over(share)+.1*sample.filter(v=>v>0).length/sample.length;
  let left=.25,right=.65;
  if(target<over(left)||target>over(right))return share;
  for(let step=0;step<42;step++){
    const mid=(left+right)/2;
    if(over(mid)<target)left=mid;else right=mid;
  }
  return (left+right)/2;
}
