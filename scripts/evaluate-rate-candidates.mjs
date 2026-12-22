// Candidates are chosen on 2022/23 and 2023/24 and frozen for all holdouts.
const markets = {
  "over-1.5": (h,a) => h+a>=2,
  "over-2.5": (h,a) => h+a>=3,
  "over-3.5": (h,a) => h+a>=4,
  btts: (h,a) => h>0&&a>0,
  "1x": (h,a) => h>=a,
  x2: (h,a) => a>=h,
  "12": (h,a) => h!==a,
};
const ids=Object.keys(markets);
const mean=values=>values.reduce((a,b)=>a+b,0)/values.length;
const bound=p=>Math.max(1e-12,Math.min(1-1e-12,p));

function over15(distribution){
  return distribution.reduce((sum,cell)=>sum+(cell.home+cell.away>=2?cell.p:0),0);
}

function losses(distribution,score){
  const probabilities=ids.map(id=>distribution.reduce((sum,cell)=>sum+(markets[id](cell.home,cell.away)?cell.p:0),0));
  return Object.fromEntries(ids.map((id,index)=>{
    const hit=Number(markets[id](...score)),p=probabilities[index];
    return [id,{brier:(p-hit)**2,logLoss:-Math.log(bound(hit?p:1-p))}];
  }));
}

function interval(rows,id,metric){
  const byDay=new Map();
  for(const row of rows){
    const key=row.date, item=byDay.get(key)??{sum:0,n:0};
    item.sum+=row.changed[id][metric]-row.baseline[id][metric];
    item.n++;
    byDay.set(key,item);
  }
  const blocks=[...byDay.values()];
  let seed=73842;
  const values=Array.from({length:2000},()=>{
    let sum=0,n=0;
    for(let index=0;index<blocks.length;index++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const block=blocks[Math.floor(seed/2**32*blocks.length)];
      sum+=block.sum;n+=block.n;
    }
    return sum/n;
  }).sort((a,b)=>a-b);
  return [values[50],values[1949]];
}

function summarize(rows,withIntervals=false){
  return Object.fromEntries(ids.map(id=>[id,Object.fromEntries(["brier","logLoss"].map(metric=>[
    metric,{baseline:mean(rows.map(row=>row.baseline[id][metric])),
      candidate:mean(rows.map(row=>row.changed[id][metric])),
      ...(withIntervals?{difference95:interval(rows,id,metric)}:{})},
  ]))]));
}

const steps=[.1,.2,.3];
const grids={
  "over-1.5":steps.map(weight=>({axis:"total",weight})),
  x2:steps.flatMap(weight=>[{axis:"balance",weight},{axis:"venue",weight}]),
};

function revised(row,{axis,weight},goalForecast){
  const {homeGoals:h,awayGoals:a,rho}=row.forecast;
  const [lh,la]=row.leagueRates;
  const sum=h+a;
  let home=h,away=a;
  if(axis==="opponent"){
    home*=row.form[0]**weight;
    away*=row.form[1]**weight;
  }else if(axis==="total"||axis==="band-league"||axis==="band-rate"){
    const p=row.over15;
    const taper=axis==="total"?1:Math.min(1,Math.max(0,(p-.60)/.05),Math.max(0,(.80-p)/.05));
    const excess=axis==="band-rate"?sum:Math.max(0,sum-lh-la);
    const scale=1-taper*weight*excess/sum;
    home*=scale;away*=scale;
  }else{
    const target=axis==="balance"?.5:lh/(lh+la);
    home=(1-weight)*h+weight*sum*target;
    away=sum-home;
  }
  return losses(goalForecast(home,away,undefined,rho).distribution,row.score);
}

export function evaluateRateCandidates(dataset,goalForecast,band=false,next=false){
  if(band)for(const [season,rows] of Object.entries(dataset)){
    dataset[season]=rows.map(row=>({...row,over15:over15(row.forecast.distribution)}))
      .filter(row=>row.over15>.60&&row.over15<.80);
  }
  const training=[...dataset["2223"],...dataset["2324"]];
  const matchLoss=(row,settings)=>({...row,changed:revised(row,settings,goalForecast)});
  for(const rows of Object.values(dataset))for(const row of rows)row.baseline=losses(row.forecast.distribution,row.score);
  const holdout=["2425","2526","2627"];
  if(next){
    const select=(rows,axis)=>[0,...steps].map(weight=>({axis,weight,
      loss:mean(rows.map(row=>{const m=revised(row,{axis,weight},goalForecast);return (m["over-1.5"].logLoss+m["over-2.5"].logLoss)/2;})),
    })).sort((a,b)=>a.loss-b.loss)[0].weight;
    const leagueWeights=Object.fromEntries([...new Set(training.map(row=>row.code))].map(code=>{
      const rows=training.filter(row=>row.code===code);
      return [code,rows.length>=150?select(rows,"total"):0];
    }));
    const opponentWeight=select(training,"opponent");
    return Object.fromEntries([
      ["league",{axis:"total",weights:leagueWeights}],["opponent",{axis:"opponent",weight:opponentWeight}],
    ].map(([key,settings])=>{
      const seasons=holdout.map(season=>({season,rows:dataset[season].map(row=>matchLoss(row,{
        axis:settings.axis,weight:settings.weights?.[row.code]??settings.weight,
      }))}));
      const rows=seasons.flatMap(season=>season.rows), metrics=summarize(rows,true);
      const bySeason=Object.fromEntries(seasons.map(({season,rows})=>[season,{n:rows.length,metrics:summarize(rows)}]));
      const leagues=[...new Set(rows.map(row=>row.code))];
      const byLeague=Object.fromEntries(leagues.map(code=>{
        const sample=rows.filter(row=>row.code===code);
        return [code,{n:sample.length,metrics:summarize(sample)}];
      }));
      const withoutLeague=Object.fromEntries(leagues.map(code=>[code,summarize(rows.filter(row=>row.code!==code))["over-1.5"]]));
      const decreases=m=>Object.values(m).every(loss=>loss.candidate<loss.baseline);
      const eligible=Object.values(metrics["over-1.5"]).every(loss=>loss.difference95[1]<0)&&
        decreases(bySeason["2627"].metrics["over-1.5"])&&Object.values(withoutLeague).every(decreases)&&
        ["over-2.5","x2"].every(market=>Object.values(metrics[market]).every(loss=>loss.difference95[0]<=0));
      return [key,{settings,n:rows.length,trainingN:training.length,metrics,bySeason,byLeague,withoutLeague,eligible}];
    }));
  }
  const candidates=band?{"over-1.5":[...steps.map(weight=>({axis:"band-league",weight})),
    ...[.025,.05,.075].map(weight=>({axis:"band-rate",weight}))]}:grids;
  return Object.fromEntries(Object.entries(candidates).map(([id,settings])=>{
    const trials=settings.map(rule=>({rule,trainingLogLoss:mean(training.map(row=>revised(row,rule,goalForecast)[id].logLoss))}))
      .sort((a,b)=>a.trainingLogLoss-b.trainingLogLoss);
    const selected=trials[0].rule;
    const seasons=holdout.map(season=>({season,rows:dataset[season].map(row=>matchLoss(row,selected))}));
    const rows=seasons.flatMap(season=>season.rows),metrics=summarize(rows,true);
    const bySeason=Object.fromEntries(seasons.map(({season,rows})=>[season,{n:rows.length,metrics:summarize(rows)}]));
    const byLeague=Object.fromEntries([...new Set(rows.map(row=>row.code))].map(code=>{
      const sample=rows.filter(row=>row.code===code);
      return [code,{n:sample.length,metrics:summarize(sample)}];
    }));
    const gains=Object.values(metrics[id]).every(metric=>metric.difference95[1]<0);
    const recent=bySeason["2627"].metrics[id];
    const recentGain=Object.values(recent).every(metric=>metric.candidate<metric.baseline);
    const collateral=Object.entries(metrics).some(([market,loss])=>market!==id&&Object.values(loss).some(metric=>metric.difference95[0]>0));
    return [id,{n:rows.length,trainingN:training.length,trials,selected,metrics,bySeason,byLeague,
      eligible:gains&&recentGain&&!collateral}];
  }));
}
