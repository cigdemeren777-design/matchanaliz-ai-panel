import {build} from "esbuild";
import {readFileSync,writeFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import Papa from "papaparse";
import assert from "node:assert/strict";
const {outputFiles}=await build({stdin:{contents:["fixtures","model","availability"].map(x=>'export * from "./app/analysis/'+x+'.ts"').join(';'),resolveDir:process.cwd()},bundle:true,platform:"node",format:"esm",write:false});
const {availabilityAt,availabilityGoals,leagues,calculateForecast,goalForecast,eventProbability}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const scores=JSON.parse(gunzipSync(readFileSync("archive/scores.json.gz")));
const inputs=JSON.parse(gunzipSync(readFileSync("archive/availability.json.gz")));
const league=leagues.find(x=>x.slug.startsWith("ENG_1_"));
function history(y){
 const s=String(y).slice(-2)+String(y+1).slice(-2);
 return Papa.parse(scores[s+'E0.csv'],{header:true,skipEmptyLines:true}).data.map(r=>{
  const [d,m,year]=r.Date.split('/');
  const date=year+'-'+m+'-'+d;
  return {id:[date,r.HomeTeam,r.AwayTeam].join('|'),kickoff:date+'T12:00:00Z',home:r.HomeTeam,away:r.AwayTeam,
    score:[+r.FTHG,+r.FTAG],halfScore:[+r.HTHG,+r.HTAG]};
 });
}
const aliases={'Man Utd':'Man United','Spurs':'Tottenham','Sheffield Utd':'Sheffield United'};
const report={};
for(const [season,{games,names,snapshots}] of Object.entries(inputs)){
 const name=i=>aliases[names[i]]??names[i];
 const historyRows=[...history(+season-1),...history(+season)];
 const seen=new Set();
 const stats=report[season]={fixtures:games.length,missing:0,stale:0,unavailable:0,tested:0,injury:0,suspension:0,bothZero:0,used:0,methods:Array.from({length:5},()=>({b:0,ll:0,hit:0,changed:0}))};
 const used=new Set();
 for(const [kickoff,h,a,hs,as] of games){
  const date=kickoff.slice(0,10),id=[date,name(h),name(a)].join('|');
  assert(!seen.has(id));seen.add(id);
  const matches=historyRows.filter(x=>x.id===id&&x.score[0]===hs&&x.score[1]===as);
  if(matches.length!==1){stats.missing++;continue;}
  const snap=availabilityAt(snapshots,kickoff,h,a);
  if(!snap){stats.stale++;continue;}
  const now=Date.parse(kickoff)-3600000;
  const feed={league,season:+season,fixtures:historyRows.filter(x=>x.kickoff.slice(0,10)<date),
    source:{name:"Football Data",url:"https://www.football-data.co.uk/"},fetchedAt:new Date(now).toISOString()};
  const f=calculateForecast({fixture:{id,home:name(h),away:name(a),kickoff,score:null},feed},now).forecast;
  if(!f){stats.unavailable++;continue;}
  const [,hi,hsu,hr,hc]=snap.teams[h], [,ai,asu,ar,ac]=snap.teams[a];
  stats.tested++;used.add(snap.sha);
  if(hi+ai)stats.injury++;
  if(hsu+asu)stats.suspension++;
  if(!hi&&!ai&&!hsu&&!asu)stats.bothZero++;
  const actual=hs>as?0:hs===as?1:2;
  [[0,0],[hi,ai],[hsu,asu],[hi+hsu,ai+asu],[hr+hc,ar+ac]].forEach(([x,y],j)=>{
    const goals=availabilityGoals(f.homeGoals,f.awayGoals,x,y);
    const model=j?{...f,...goalForecast(...goals,undefined,f.rho,f.halfShare)}:f;
    const p=['home','draw','away'].map(k=>eventProbability(model,[k]));
    assert(Math.abs(p[0]+p[1]+p[2]-1)<1e-7);
    const m=stats.methods[j];
    m.b+=p.reduce((t,v,i)=>t+(v-Number(i===actual))**2,0);
    m.ll-=Math.log(Math.max(1e-12,p[actual]));
    m.hit+=Number(p.indexOf(Math.max(...p))===actual);
    m.changed+=Number(Math.abs(goals[0]-f.homeGoals)>1e-10||Math.abs(goals[1]-f.awayGoals)>1e-10);
  });
 }
 stats.used=used.size;
 assert(stats.fixtures===stats.tested+stats.missing+stats.stale+stats.unavailable);
}
writeFileSync('app/data/availability-replay.json',JSON.stringify(report));
