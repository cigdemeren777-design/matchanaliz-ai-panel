import {formSample,blendWindow} from "./form-window";
import {sameTeam,teamKey} from "./fixtures";
import type {Candidate,Fixture,Score} from "./fixtures";
import {cardPair,allocateCornerTotal,setPieceForecast} from "./set-pieces";
import type {CountForecast,SetPieceForecast} from "./set-pieces";
import {readCountPair} from "./count-source-fields";
import {linearPredictor} from "./past-strength";
import type {StrengthContext} from "./past-strength";
import weights from "./past-strength-weights.json";

type Feature="shots"|"attempts"|"fouls"|"cards"|"corners";
const day=86_400_000;
const pair=(row:Fixture,field:Feature):Score|null=>{
  const values=row.counts??{};
  if(field==="cards")return cardPair(values);
  if(field==="shots")return row.shots??null;
  return readCountPair(values,field==="attempts"?"shots":field);
};

// Match form pools both venues, adjusting each observation by the mean
// for its actual role. We never zero-fill missing shots, attempts or fouls.
function form(rows:Fixture[],fixture:Fixture,field:Feature,side?:0|1){
  const target=Math.floor(Date.parse(fixture.kickoff)/day);
  const history=rows.flatMap(row=>{
    const when=Math.floor(Date.parse(row.kickoff)/day);
    const counts=pair(row,field);
    return when<target&&counts&&counts.every(v=>Number.isInteger(v)&&v>=0&&v<=60)?
      [{counts,home:row.home,away:row.away,age:target-when}]:[];
  });
  if(history.length<30)return null;
  const recent=history.filter(r=>r.age<45);
  const mean=[0,1].map(i=>history.reduce((s,row)=>s+row.counts[i],0)/history.length);
  if(!mean.every(v=>v>0))return null;
  const pace=mean.map((v,i)=>(20*v+recent.reduce((s,row)=>s+row.counts[i],0))/(20+recent.length));
  const clubs=[fixture.home,fixture.away].map(name=>{
    let weight=6,attack=6,allowed=6,n=0;
    for(const r of history){
      const i=sameTeam(r.home,name)?0:sameTeam(r.away,name)?1:-1;
      if(i===-1)continue;
      const w=Math.exp(-r.age/90);
      weight+=w;n++;
      attack+=w*r.counts[i]/mean[i];
      allowed+=w*r.counts[1-i]/mean[1-i];
    }
    return {n,attack:attack/weight,allowed:allowed/weight};
  });
  if(clubs.some(c=>c.n<5))return null;
  const [a,b]=mean,[h,u]=clubs;
  const projection=side===undefined
    ?[a+b,(pace[0]+pace[1])/(a+b),(a*h.attack+b*u.attack)/(a+b),(a*u.allowed+b*h.allowed)/(a+b),
      1+Math.abs(h.attack-u.attack),1+Math.abs(h.allowed-u.allowed)]
    :[mean[side],pace[side]/mean[side],clubs[side].attack,clubs[1-side].allowed,clubs[side].allowed,clubs[1-side].attack];
  return projection.map(v=>Math.log(v));
}

export function strengthCountMass(rows:Fixture[],fixture:Fixture,goals:Score,context:StrengthContext,
  kind:"shots"|"cards"|"corners",baseline:number[],side?:0|1){
  const spec=weights[kind];
  if((kind==="shots")!==(side!==undefined)||!goals.every(n=>Number.isFinite(n)&&n>0))return null;
  const stats=form(rows,fixture,kind,side);
  if(!stats)return null;
  const x=[1,...stats.slice(0,4)];
  const [h,a]=goals;
  if(side===undefined)x.push(Math.log((h+a)/2.65),Math.abs(Math.log(h/a)),Math.abs(context.edge),context.pace);
  else x.push(Math.log(goals[side]),Math.log(goals[1-side]),side===0?context.edge:-context.edge,context.pace,side);
  for(const key of spec.fields){
    const extra=form(rows,fixture,key as Feature,side);
    if(!extra)return null;
    x.push(...extra);
  }
  const mu=Math.exp(linearPredictor(x,spec.coef));
  if(!(mu>0&&mu<30))return null;
  // Exact NB survival up to the last bucket, whose mass includes the tail.
  const limit=kind==="shots"?10:78;
  const p=spec.size/(spec.size+mu);
  const mass=[Math.pow(p,spec.size)];
  for(let i=1;i<limit;i++)mass.push(mass[i-1]*(1-p)*(spec.size+i-1)/i);
  mass.push(Math.max(0,1-mass.reduce((a,b)=>a+b,0)));
  if(spec.fraction===1)return mass;
  if(baseline.length<mass.length||!baseline.every(v=>Number.isFinite(v)&&v>=0))return null;
  return mass.map((v,i)=>v*spec.fraction+(1-spec.fraction)*baseline[i]);
}

export function strengthSetPieces({fixture,feed}:Candidate,cutoff:number,goals:Score,context:StrengthContext,
  fallback:SetPieceForecast|null) {
  const dayStart=Math.floor(Date.parse(fixture.kickoff)/day)*day;
  const completed=(feed.shotHistory?.fixtures??feed.fixtures).filter(r=>r.id!==fixture.id&&r.score&&!r.live&&
    !r.postponed&&!r.neutral&&!r.dateOnly&&!r.knockoutStage&&!r.promotionPlayoff&&r.regularTimeVerified!==false&&(!r.statisticsObservedAt||r.statisticsObservedAt<=cutoff)&&
    Date.parse(r.kickoff)<dayStart&&Date.parse(r.kickoff)+3*3_600_000<=cutoff&&(!r.scoreObservedAt||Date.parse(r.scoreObservedAt)<=cutoff));
  const mapped=new Map<string,Fixture|null>();
  for(const row of completed){
    const key=JSON.stringify([row.kickoff.slice(0,10),teamKey(row.home),teamKey(row.away)]);
    mapped.set(key,mapped.has(key)?null:row);
  }
  const history=[...mapped.values()].filter((row):row is Fixture=>!!row);
  const base=setPieceForecast(history.flatMap(row=>row.counts?[{...row.counts,kickoff:row.kickoff,
    date:row.kickoff.slice(0,10),time:row.kickoff.slice(11,16),home:row.home,away:row.away}]:[]),
    fixture.home,fixture.away,fixture.kickoff,feed.league.slug);
  if(!base)return fallback;
  const adjusted=(kind:"cards"|"corners"):CountForecast|null=>{
    const old=base[kind];
    const baseMass=old&&strengthCountMass(history,fixture,goals,context,kind,old.total);
    const total=baseMass&&kind==="cards"?blendWindow(baseMass,formSample(feed.league.slug,"cards",fixture,feed.shotHistory?.fixtures??feed.fixtures,cutoff)):baseMass;
    if(!total||!old)return fallback?.[kind]??old;
    // Preserve conditional team shares when replacing the total distribution.
    const updated=allocateCornerTotal({...old,total},old.home,old.away,kind==="cards"?10:15);
    return {...updated,strengthBaseline:old.total};
  };
  return {...(fallback??base),corners:adjusted("corners"),cards:adjusted("cards")};
}
