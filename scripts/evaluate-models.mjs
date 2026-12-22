// Usage: node scripts/evaluate-models.mjs <football-data mirror checkout> <output.json>
// Validation is fixed at 2024/25; 2025/26 is opened only to check the locked choice.
import {readFileSync,writeFileSync} from "node:fs";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {build} from "esbuild";
import Papa from "papaparse";

const [directory,output]=process.argv.slice(2);
if (!directory||!output) throw new Error("Supply a data checkout and report path.");
const root=new URL("../",import.meta.url).pathname;
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`
 export * from "./app/analysis/set-pieces.ts";
 export * from "./app/analysis/model.ts";
 export * from "./app/analysis/fixtures.ts";
 export * from "./app/analysis/ratings.ts";
 export * from "./app/analysis/corner-form.ts";
 export * from "./app/analysis/count-model.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {setPieceForecast,over,goalRates,calculateForecast,goalForecast,leagues,sameTeam,
  recentCornerEstimate,poissonCountOver}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const codes={E0:"ENG_1_premier-league",D1:"GER_1_bundesliga",I1:"ITA_1_serie-a",
  SP1:"ESP_1_la-liga",F1:"FRA_1_ligue-1",T1:"TUR_1_super-lig"};
const sources=[];
const number=value=>typeof value==="string"&&/^\d{1,2}$/.test(value.trim())?Number(value):null;
function read(season,code) {
  const file=resolve(directory,"data/fd",season,code+".csv");
  const raw=readFileSync(file);
  sources.push({season,league:code,sha256:createHash("sha256").update(raw).digest("hex")});
  const parsed=Papa.parse(raw.toString("utf8").replace(/^\uFEFF/,""),{header:true,skipEmptyLines:true});
  const seen=new Set();
  return parsed.data.flatMap((row,index)=>{
    const parts=row.Date?.split("/").map(Number);
    if (parts?.length!==3||!row.HomeTeam||!row.AwayTeam||row.HomeTeam===row.AwayTeam) return [];
    const [day,month,year]=parts;
    const date=new Date(Date.UTC(year<100?2000+year:year,month-1,day)).toISOString().slice(0,10);
    const h=number(row.FTHG),a=number(row.FTAG);
    if (h===null||a===null||row.FTR!==(h>a?"H":a>h?"A":"D")) return [];
    const identity=[date,row.HomeTeam,row.AwayTeam].join("|");
    if (seen.has(identity)) throw new Error("Duplicate match: "+identity);
    seen.add(identity);
    const pair=(x,y)=>number(row[x])!==null&&number(row[y])!==null?[number(row[x]),number(row[y])]:undefined;
    return [{id:code+"-"+season+"-"+index,home:row.HomeTeam,away:row.AwayTeam,
      date,time:"12:00",kickoff:date+"T12:00:00Z",score:[h,a],shots:pair("HST","AST"),halfScore:pair("HTHG","HTAG"),
      counts:Object.fromEntries([["home_corners","HC"],["away_corners","AC"],["home_yellow","HY"],
        ["away_yellow","AY"],["home_red","HR"],["away_red","AR"]].map(([key,name])=>[key,row[name]??""]))}];
  }).sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
}
const metrics=rows=>{
  if (!rows.length) return null;
  let brier=0,logLoss=0,hits=0;
  for (const {p,y} of rows) {
    if (!p.every(value=>Number.isFinite(value)&&value>=0&&value<=1)||Math.abs(p.reduce((a,b)=>a+b,0)-1)>1e-8)
      throw new Error("Invalid prediction");
    brier+=p.reduce((sum,value,index)=>sum+(value-Number(index===y))**2,0)/(p.length===2?2:1);
    logLoss-=Math.log(Math.max(1e-15,p[y]));
    hits+=Number(p.indexOf(Math.max(...p))===y);
  }
  return {n:rows.length,brier:brier/rows.length,logLoss:logLoss/rows.length,accuracy:hits/rows.length};
};
function goals(forecast) {
  return forecast.distribution.reduce((p,cell)=>{p[cell.home>cell.away?0:cell.home===cell.away?1:2]+=cell.p;return p;},[0,0,0]);
}
function legacyGoals(history,fixture) {
  // Frozen v28 comparator for the six historical leagues, which previously
  // bypassed team ratings whenever the feed season was not 2026.
  const average=rows=>rows.reduce((sum,row)=>[sum[0]+row.score[0],sum[1]+row.score[1]],[0,0]).map(x=>x/rows.length);
  const league=average(history);
  const pulled=rows=>{
    const mean=average(rows);
    return mean.map((value,index)=>(value*rows.length+5*league[index])/(rows.length+5));
  };
  const home=pulled(history.filter(row=>sameTeam(row.home,fixture.home)));
  const away=pulled(history.filter(row=>sameTeam(row.away,fixture.away)));
  return goals(goalForecast(Math.min(6,home[0]*away[0]/league[0]),Math.min(6,away[1]*home[1]/league[1])));
}
function run(season) {
  const predictions={goals:[],corners:[],cards:[]};
  for (const [code,slug] of Object.entries(codes)) {
    const rows=read(season,code),league=leagues.find(item=>item.slug===slug);
    for (const fixture of rows) {
      // Exclude every game on the prediction day, so unknown source clock/timezone
      // cannot reveal a result from a simultaneous or later match.
      const history=rows.filter(row=>row.date<fixture.date);
      const cutoff=Date.parse(fixture.kickoff);
      const candidate={fixture:{...fixture,score:null},feed:{league,season:2000+Number(season.slice(0,2)),
        fixtures:[...history,{...fixture,score:null}],source:{name:"Football-Data mirror"},fetchedAt:fixture.kickoff}};
      const base=calculateForecast(candidate,cutoff-1).forecast;
      const cold=goalRates(history,fixture.home,fixture.away,slug,cutoff);
      if (base&&cold) {
        const p=legacyGoals(history,fixture),q=goals(base);
        predictions.goals.push({league:code,date:fixture.date,fixtureId:fixture.id,y:fixture.score[0]>fixture.score[1]?0:fixture.score[0]===fixture.score[1]?1:2,
          variants:{current:p,cold:q}});
      }
      const countRows=history.map(row=>({...row.counts,date:row.date,time:row.time,home:row.home,away:row.away}));
      const forecast=setPieceForecast(countRows,fixture.home,fixture.away,fixture.kickoff);
      for (const kind of ["corners","cards"]) {
        const automatic=forecast?.[kind];
        if (!automatic) continue;
        const pair=row=>kind==="corners"?[number(row.counts.home_corners),number(row.counts.away_corners)]:
          ["home","away"].map(side=>number(row.counts[side+"_yellow"])!==null&&number(row.counts[side+"_red"])!==null
            ?number(row.counts[side+"_yellow"])+number(row.counts[side+"_red"]):null);
        const actual=pair(fixture);
        if (actual.some(value=>value===null)) continue;
        const teams=[fixture.home,fixture.away].map(team=>history.filter(row=>sameTeam(row.home,team)||sameTeam(row.away,team)).reverse());
        const totals=teams.map(team=>team.flatMap(row=>{const values=pair(row);return values.every(x=>x!==null)?[values[0]+values[1]]:[];}).slice(0,8));
        let recent=null;
        if (kind==="corners") {
          const forms=teams.map((team,index)=>({corners:team.slice(0,5).flatMap(row=>{
            const values=pair(row);return values.some(x=>x===null)?[]:[sameTeam(row.home,[fixture.home,fixture.away][index])?values:[values[1],values[0]]];
          }),crosses:[],blocks:[],leaders:[],directCrossCorners:0}));
          recent=recentCornerEstimate(forms[0],forms[1],automatic.home+automatic.away);
        }
        for (const line of kind==="corners"?[8.5,9.5,10.5]:[3.5,4.5,5.5]) {
          const nb=over(automatic.total,line),current=recent?poissonCountOver(recent.lambda,line):nb;
          const empirical=totals.every(team=>team.length>=5)?totals.reduce((sum,team)=>sum+team.filter(x=>x>line).length/team.length,0)/2:nb;
          predictions[kind].push({league:code,date:fixture.date,fixtureId:fixture.id,line,y:Number(actual[0]+actual[1]>line),
            variants:Object.fromEntries(Object.entries({current,league:nb,blend:.75*nb+.25*empirical}).map(([key,value])=>[key,[1-value,value]]))});
        }
      }
    }
    process.stderr.write(season+" "+code+" complete\n");
  }
  return predictions;
}
const summary=rows=>Object.fromEntries(Object.keys(rows[0]?.variants??{}).map(variant=>[variant,
  metrics(rows.map(row=>({...row,p:row.variants[variant]})))]));
const validation=run("2425");
const choice=Object.fromEntries(Object.entries(validation).map(([kind,rows])=>{
  const scores=summary(rows),base=scores.current;
  const eligible=Object.entries(scores).filter(([,score])=>score.brier<base.brier&&score.logLoss<base.logLoss);
  eligible.sort((a,b)=>a[1].brier-b[1].brier);
  return [kind,eligible[0]?.[0]??"current"];
}));
// No choice is changed after reading this season.
const holdout=run("2526");
function pairedInterval(rows,variant) {
  if (variant==="current") return null;
  // Keep the three count lines and matches from one league-week together.
  const blocks=new Map();
  for (const row of rows) {
    const key=row.league+":"+Math.floor(Date.parse(row.date+"T00:00:00Z")/(7*86_400_000));
    const errors=p=>p.reduce((sum,value,index)=>sum+(value-Number(index===row.y))**2,0)/(p.length===2?2:1);
    const block=blocks.get(key)??{delta:0,n:0};
    block.delta+=errors(row.variants[variant])-errors(row.variants.current);
    block.n++;
    blocks.set(key,block);
  }
  const values=[...blocks.values()],samples=[];
  let seed=271828;
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32;};
  for (let iteration=0;iteration<2000;iteration++) {
    let delta=0,n=0;
    for (let i=0;i<values.length;i++) {
      const value=values[Math.floor(random()*values.length)];
      delta+=value.delta;n+=value.n;
    }
    samples.push(delta/n);
  }
  samples.sort((a,b)=>a-b);
  return {method:"paired league-week block bootstrap",iterations:2000,blocks:values.length,
    lower:samples[49],upper:samples[1949]};
}
const datasets=Object.fromEntries(["goals","corners","cards"].map(kind=>{
  const test=summary(holdout[kind]),selected=choice[kind],interval=pairedInterval(holdout[kind],selected);
  const adopted=interval&&interval.upper<0&&test[selected].brier<test.current.brier&&test[selected].logLoss<test.current.logLoss?selected:"current";
  return [kind,{validation:summary(validation[kind]),holdout:test,selectedOnValidation:selected,
    adopted,holdoutBrierDifference95:interval,
    uniqueHoldoutMatches:new Set(holdout[kind].map(row=>row.fixtureId)).size,
    perLeague:Object.fromEntries(Object.keys(codes).map(code=>[code,summary(holdout[kind].filter(row=>row.league===code))])),
  }];
}));
const report={generatedAt:new Date().toISOString(),sourceRepository:"https://github.com/Char2mant/futbol-veri-aynasi",
  sourceCommit:execFileSync("git",["-C",directory,"rev-parse","HEAD"],{encoding:"utf8"}).trim(),
  validationSeason:"2024/25",holdoutSeason:"2025/26",leagues:Object.values(codes),sources,
  baselineSourceCommit:"6ca39a5916bf1c5d50e8b56b1808eb745a6ea11d",
  protocol:"Same-season expanding history; prediction-day games excluded; choice locked on validation Brier and log loss. Deployment also requires negative upper 95% league-week bootstrap Brier difference on holdout. Count metrics pool three lines per match; lines are correlated, not independent matches. Recent corner replay has no tactical crosses/blocks. Goals compare frozen v28 venue Poisson with the exact proposed production prediction, including its eligibility checks. No 2026/27 locked forward predictions are used.",datasets};
writeFileSync(output,JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify(datasets,null,2));
