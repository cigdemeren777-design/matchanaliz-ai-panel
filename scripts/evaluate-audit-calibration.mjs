// node scripts/evaluate-audit-calibration.mjs <football-data checkout> <report.json> [baseline-ref]
// Fits ONLY on 2024/25; locks parameters before reading 2025/26 and 2026/27.
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import Papa from 'papaparse';
const [directory,output,baselineRef='ed7997196dc3618049d673eaa72a004bec287f69']=process.argv.slice(2);
if(!directory||!output)throw new Error('Supply the data checkout and report path');
const root=resolve(new URL('..',import.meta.url).pathname),sources=[];
const exports=`export {calculateForecast,goalForecast,eventProbability} from './app/analysis/model';export {leagues} from './app/analysis/fixtures';export {over} from './app/analysis/set-pieces';export {priorAvailableAt} from './app/analysis/ratings';`;
async function engine(ref){
 const options={stdin:{resolveDir:root,contents:exports},bundle:true,platform:'node',format:'esm',write:false};
 if(ref)options.plugins=[{name:'frozen-source',setup(b){b.onLoad({filter:/\.(?:ts|json)$/},args=>{
  if(!args.path.startsWith(root+'/app/')&&!args.path.startsWith(root+'/lib/'))return;
  const relative=args.path.slice(root.length+1),contents=execFileSync('git',['show',ref+':'+relative],{cwd:root,encoding:'utf8',maxBuffer:20_000_000});
  return {contents,loader:args.path.endsWith('.json')?'json':'ts'};
 });}}];
 const {outputFiles}=await build(options);return {api:await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64')),sha256:createHash('sha256').update(outputFiles[0].text).digest('hex')};
}
const baseline=await engine(baselineRef),current=await engine();
const codes={E0:'ENG_1_premier-league',D1:'GER_1_bundesliga',I1:'ITA_1_serie-a',SP1:'ESP_1_la-liga',F1:'FRA_1_ligue-1',T1:'TUR_1_super-lig'};
const now=Date.now(),number=x=>typeof x==='string'&&/^\d{1,2}$/.test(x.trim())?Number(x):null;
function read(season,code){
 const file=resolve(directory,'data/fd',season,code+'.csv'),raw=readFileSync(file);
 sources.push({season,league:code,path:`data/fd/${season}/${code}.csv`,sha256:createHash('sha256').update(raw).digest('hex')});
 const seen=new Set();return Papa.parse(raw.toString('utf8').replace(/^\uFEFF/,''),{header:true,skipEmptyLines:true}).data.flatMap((row,index)=>{
  const parts=row.Date?.split('/').map(Number);if(parts?.length!==3||!row.HomeTeam||!row.AwayTeam||row.HomeTeam===row.AwayTeam)return [];
  const [d,m,y]=parts,year=y<100?2000+y:y,t=new Date(Date.UTC(year,m-1,d));
  if(t.getUTCFullYear()!==year||t.getUTCMonth()!==m-1||t.getUTCDate()!==d||t.getTime()+86400000>now)return [];
  const h=number(row.FTHG),a=number(row.FTAG);if(h===null||a===null||row.FTR!==(h>a?'H':h<a?'A':'D'))return [];
  const date=t.toISOString().slice(0,10),key=JSON.stringify([date,row.HomeTeam,row.AwayTeam]);if(seen.has(key))throw new Error('Repeated fixture');seen.add(key);
  const pair=(x,y)=>number(row[x])!==null&&number(row[y])!==null?[number(row[x]),number(row[y])]:undefined;
  const half=pair('HTHG','HTAG');return [{id:`${code}-${season}-${index}`,date,kickoff:date+'T12:00:00Z',home:row.HomeTeam,away:row.AwayTeam,score:[h,a],halfScore:half&&half[0]<=h&&half[1]<=a?half:undefined,shots:pair('HST','AST'),
   counts:Object.fromEntries([['home_corners','HC'],['away_corners','AC'],['home_yellow','HY'],['away_yellow','AY'],['home_red','HR'],['away_red','AR']].map(([k,v])=>[k,row[v]??'']))}];
 }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
const epsilon=1e-12,clip=p=>Math.min(1-epsilon,Math.max(epsilon,p));
function outcomes(f,fixture,e){
 const p=side=>e.eventProbability(f,[side]),result={};
 const add=(market,p,y,family)=>{if(Number.isFinite(p)&&p>=0&&p<=1)result[market]={p,y:Number(y),family};};
 for(const [market,test] of [['home',(h,a)=>h>a],['draw',(h,a)=>h===a],['away',(h,a)=>h<a],['1x',(h,a)=>h>=a],['x2',(h,a)=>h<=a],['12',(h,a)=>h!==a]])add(market,p(market),test(...fixture.score),'result');
 for(const [prefix,score,family] of [['',fixture.score,'fullGoals'],['iy-',fixture.halfScore,'firstHalfGoals']]){
  if(!score)continue;
  for(const line of prefix?[.5,1.5]:[1.5,2.5,3.5])for(const direction of ['over','under']){
   const market=prefix+direction+'-'+line;add(market,p(market),direction==='over'?score[0]+score[1]>line:score[0]+score[1]<line,family);
  }
  for(const direction of ['btts','no-btts']){const market=prefix+direction;add(market,p(market),direction==='btts'?score.every(x=>x>0):score.some(x=>x===0),family);}
 }
 for(const [kind,lines] of [['corners',[8.5,9.5,10.5]],['cards',[3.5,4.5,5.5]]]){
  const model=f.setPieces?.[kind];if(!model)continue;
  const actual=kind==='corners'?['home_corners','away_corners'].map(k=>number(fixture.counts[k])):['home','away'].map(side=>{
   const yellow=number(fixture.counts[side+'_yellow']),red=number(fixture.counts[side+'_red']);return yellow===null||red===null?null:yellow+red;
  });if(actual.some(x=>x===null))continue;
  for(const line of lines){const over=e.over(model.total,line);add(`count:${kind}:over:${line}`,over,actual[0]+actual[1]>line,kind);add(`count:${kind}:under:${line}`,1-over,actual[0]+actual[1]<line,kind);}
 }
 return result;
}
function objective(events){
 const three=['home','draw','away'].map(m=>events[m]?.p);if(three.some(p=>!Number.isFinite(p)||p<0||p>1)||Math.abs(three.reduce((s,p)=>s+p,0)-1)>1e-9)throw new Error('Invalid 1X2 probability distribution');
 const full=['over-2.5','btts'].flatMap(m=>events[m]?[events[m]]:[]),half=['iy-over-0.5','iy-btts'].flatMap(m=>events[m]?[events[m]]:[]);
 const multi=['home','draw','away'].map(m=>events[m]);
 const ml=-Math.log(clip(multi.find(x=>x.y===1).p)),mb=multi.reduce((s,x)=>s+(x.p-x.y)**2,0);
 const loss=items=>items.reduce((s,x)=>s-(x.y*Math.log(clip(x.p))+(1-x.y)*Math.log(clip(1-x.p))),0)/items.length;
 const brier=items=>items.reduce((s,x)=>s+(x.p-x.y)**2,0)/items.length;
 return {logLoss:(ml+loss(full)+(half.length?loss(half):0))/(half.length?3:2),brier:(mb+brier(full)+(half.length?brier(half):0))/(half.length?3:2)};
}
function candidateForecast(f,leagueShare,parameters,e){
 if(parameters.intensity===1&&parameters.imbalance===1)return f;
 const total=f.homeGoals+f.awayGoals,share=leagueShare+parameters.imbalance*(f.homeGoals/total-leagueShare);
 return {...f,...e.goalForecast(total*parameters.intensity*share,total*parameters.intensity*(1-share),undefined,f.rho??0,f.halfShare??.44)};
}
const grid=[.85,.925,1,1.075,1.15].flatMap(intensity=>[.6,.8,1].map(imbalance=>({intensity,imbalance})));
function collect(season,parameters,fit=false){
 const rows=[],excluded={noBaseline:0,noCurrent:0,bothMissing:0},gridLoss=grid.map(()=>({sum:0,n:0}));let sourceMatches=0;
 for(const [code,slug] of Object.entries(codes)){
  const fixtures=read(season,code);sourceMatches+=fixtures.length;
  for(const fixture of fixtures){
   const history=fixtures.filter(row=>row.date<fixture.date),target={id:fixture.id,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,score:null};
   const feed={league:current.api.leagues.find(l=>l.slug===slug),season:2000+Number(season.slice(0,2)),fixtures:[...history,target],source:{name:'Football-Data archive',url:'https://www.football-data.co.uk/'},fetchedAt:fixture.kickoff};
   const cutoff=Date.parse(fixture.kickoff)-1,b=baseline.api.calculateForecast({fixture:target,feed},cutoff).forecast,c=current.api.calculateForecast({fixture:target,feed},cutoff).forecast;
   if(!b||!c){excluded[b?'noCurrent':c?'noBaseline':'bothMissing']++;continue;}
   if(c.ratingBasis==='history'&&cutoff<current.api.priorAvailableAt)throw new Error('Premature prior-backed route');
   if(history.some(row=>row.date>=fixture.date))throw new Error('Future history');
   const homeGoals=history.reduce((s,r)=>s+r.score[0],0),awayGoals=history.reduce((s,r)=>s+r.score[1],0),leagueShare=homeGoals/(homeGoals+awayGoals);
   const base=outcomes(b,fixture,baseline.api),unchanged=outcomes(c,fixture,current.api),route=c.ratingBasis??'venuePoisson';
   if(fit)grid.forEach((settings,i)=>{const p=candidateForecast(c,leagueShare,settings,current.api),events=outcomes(p,fixture,current.api),value=objective(events);gridLoss[i].sum+=value.logLoss;gridLoss[i].n++;});
   const proposed=parameters?outcomes(candidateForecast(c,leagueShare,parameters,current.api),fixture,current.api):unchanged;
   // Baseline is a same-date expanding league frequency (only earlier completed fixtures).
   const baselineRates=history.reduce((sum,r)=>{sum[r.score[0]>r.score[1]?0:r.score[0]===r.score[1]?1:2]++;return sum;},[0,0,0]).map(n=>(n+1)/(history.length+3));
   const naive={...unchanged};['home','draw','away'].forEach((market,i)=>naive[market]={...unchanged[market],p:baselineRates[i]});
   for(const [market,event] of Object.entries(unchanged))if(!['home','draw','away'].includes(market)&&!market.startsWith('count:')){
    let usable=history,first=market.startsWith('iy-'),name=first?market.slice(3):market;if(first)usable=history.filter(r=>r.halfScore);
    const test=score=>{if(name==='1x')return score[0]>=score[1];if(name==='x2')return score[0]<=score[1];if(name==='12')return score[0]!==score[1];if(name==='btts')return score.every(x=>x>0);if(name==='no-btts')return score.some(x=>x===0);const m=name.match(/^(over|under)-([\d.]+)$/);return m?m[1]==='over'?score[0]+score[1]>Number(m[2]):score[0]+score[1]<Number(m[2]):false;};
    if(usable.length)naive[market]={...event,p:(1+usable.reduce((n,past)=>n+Number(test(first?past.halfScore:past.score)),0))/(usable.length+2)};
   }
   rows.push({id:fixture.id,date:fixture.date,league:code,route,baseline:base,current:unchanged,candidate:proposed,leagueFrequency:naive});
  }
  process.stderr.write(`${season} ${code} done\n`);
 }
 return {rows,excluded,sourceMatches,gridLoss};
}
function wilson(hits,n){if(!n)return null;const z=1.95996398454,p=hits/n,d=1+z*z/n,center=(p+z*z/(2*n))/d,margin=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [center-margin,center+margin];}
function binary(rows){
 if(!rows.length)return {n:0,uniqueMatches:0};let sum=0,hits=0,correct=0,brier=0,ll=0;const buckets=Array.from({length:5},(_,i)=>({from:i*.2,to:(i+1)*.2,n:0,sum:0,hits:0}));
 for(const r of rows){sum+=r.p;hits+=r.y;correct+=Number((r.p>=.5)===!!r.y);brier+=(r.p-r.y)**2;ll-=r.y*Math.log(clip(r.p))+(1-r.y)*Math.log(clip(1-r.p));const bin=buckets[Math.min(4,Math.floor(r.p*5))];bin.n++;bin.sum+=r.p;bin.hits+=r.y;}
 return {n:rows.length,uniqueMatches:new Set(rows.map(r=>r.id)).size,observedRate:hits/rows.length,decisionAccuracy:correct/rows.length,meanProbability:sum/rows.length,brier:brier/rows.length,logLoss:ll/rows.length,calibrationGap:(sum-hits)/rows.length,observedRate95CI:wilson(hits,rows.length),bins:buckets.map(b=>({from:b.from,to:b.to,n:b.n,meanProbability:b.n?b.sum/b.n:null,observedRate:b.n?b.hits/b.n:null,observedRate95CI:wilson(b.hits,b.n)}))};
}
function pairedObjective(rows,variant,reference='baseline'){
 if(!rows.length)return null;
 const deltas=rows.map(row=>{const a=objective(row[variant]),b=objective(row[reference]);return {logLoss:a.logLoss-b.logLoss,brier:a.brier-b.brier};});
 const mean=key=>deltas.reduce((s,d)=>s+d[key],0)/deltas.length;let seed=1234567;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 const samples={logLoss:[],brier:[]};for(let i=0;i<1000;i++){let l=0,b=0;for(let j=0;j<deltas.length;j++){const d=deltas[Math.floor(random()*deltas.length)];l+=d.logLoss;b+=d.brier;}samples.logLoss.push(l/deltas.length);samples.brier.push(b/deltas.length);}
 return Object.fromEntries(['logLoss','brier'].map(k=>{samples[k].sort((a,b)=>a-b);return [k,{meanDelta:mean(k),matchClusterBootstrap95CI:[samples[k][24],samples[k][974]]}];}));
}
function summary(rows){
 const variants={};for(const variant of ['baseline','current','candidate','leagueFrequency']){
  const events=rows.flatMap(row=>Object.entries(row[variant]).map(([market,value])=>({...value,id:row.id,market})));
  const byMarket=Object.fromEntries([...new Set(events.map(r=>r.market))].map(market=>[market,binary(events.filter(r=>r.market===market))]));
  const selected={};for(const market of ['under-2.5','over-2.5','iy-under-1.5','iy-over-0.5','btts','home','away'])selected[market]=binary(events.filter(row=>row.market===market&&row.p>=.6));
  const multi=rows.map(row=>({p:['home','draw','away'].map(m=>row[variant][m].p),y:['home','draw','away'].map(m=>row[variant][m].y)}));
  variants[variant]={multiclass1X2:{n:multi.length,brier:multi.reduce((s,r)=>s+r.p.reduce((n,p,i)=>n+(p-r.y[i])**2,0),0)/(multi.length||1),logLoss:multi.reduce((s,r)=>s-Math.log(clip(r.p[r.y.indexOf(1)])),0)/(multi.length||1),accuracy:multi.filter(r=>r.p.indexOf(Math.max(...r.p))===r.y.indexOf(1)).length/(multi.length||1)},byMarket,selectedAtLeast60Percent:selected,objective:{n:rows.length,logLoss:rows.reduce((s,r)=>s+objective(r[variant]).logLoss,0)/(rows.length||1),brier:rows.reduce((s,r)=>s+objective(r[variant]).brier,0)/(rows.length||1)}};
 }
 return {uniqueMatches:rows.length,dateRange:rows.length?[[...rows].sort((a,b)=>a.date.localeCompare(b.date))[0].date,[...rows].sort((a,b)=>a.date.localeCompare(b.date)).at(-1).date]:null,routes:Object.fromEntries([...new Set(rows.map(r=>r.route))].map(route=>[route,rows.filter(r=>r.route===route).length])),variants,candidateVsBaseline:pairedObjective(rows,'candidate'),currentVsBaseline:pairedObjective(rows,'current')};
}
const calibration=collect('2425',null,true);
const ranking=calibration.gridLoss.map((r,i)=>({...grid[i],n:r.n,logLoss:r.sum/(r.n||1)})).sort((a,b)=>a.logLoss-b.logLoss||Math.abs(a.intensity-1)+Math.abs(a.imbalance-1)-Math.abs(b.intensity-1)-Math.abs(b.imbalance-1));
const selected={intensity:ranking[0].intensity,imbalance:ranking[0].imbalance};
const selectionLockedAt=new Date().toISOString();process.stderr.write('LOCKED candidate '+JSON.stringify(selected)+' before holdouts\n');
const holdout=collect('2526',selected),warm=collect('2627',selected);
const coldSummary=summary(holdout.rows),warmSummary=summary(warm.rows);
const eligible=s=>s.uniqueMatches>=200&&s.candidateVsBaseline.logLoss.matchClusterBootstrap95CI[1]<-1e-8&&s.candidateVsBaseline.brier.matchClusterBootstrap95CI[1]<-1e-8;
const report={generatedAt:new Date().toISOString(),baselineRef,sourceHead:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),baselineEngineSha256:baseline.sha256,currentEngineSha256:current.sha256,priorAvailableAt:new Date(current.api.priorAvailableAt).toISOString(),method:{calibrationPeriod:'2024/25',lockedBeforeHoldoutAt:selectionLockedAt,candidate:selected,calibrationGridRanking:ranking,objective:'Equal weights: 1X2 multiclass log loss, mean full-time over2.5/BTTS binary log loss, mean first-half over0.5/BTTS binary log loss. Mean at fixture level before aggregation.',candidateCoherence:'Scale total goal intensity and shrink home/away share toward the expanding league home-goal share, then rebuild the same joint goal process. Count models are unchanged.',holdout:'2025/26 reused historical diagnostic holdout; not claimed pristine unseen data',productionPathDiagnostic:'2026/27 through available source results (8 November); prior-backed hot path uses only state available after 1 June 2026',confidence:'Paired fixture-cluster bootstrap; all goal markets from each match remain together. Per-event Wilson intervals apply only within individual markets, not pooled correlated picks.'},sources,calibration:{sourceMatches:calibration.sourceMatches,eligibleMatches:calibration.rows.length,excluded:calibration.excluded},holdout:{sourceMatches:holdout.sourceMatches,excluded:holdout.excluded,...coldSummary},warmProductionDiagnostic:{sourceMatches:warm.sourceMatches,excluded:warm.excluded,...warmSummary},decision:{statisticallySupportedAcrossBothRoutes:eligible(coldSummary)&&eligible(warmSummary),deployCandidate:false,reason:'Report-only candidate. Runtime changes require support on both cold and production hot routes, plus independent future confirmation; frozen predictions are never rewritten.'},unsupported:{iddaaHistoricalOdds:'No verified historical Iddaa prices or bet-time availability; actual low/high odds groups and ROI cannot be reported.',firstHalfCards:'No card-event minute data in these CSVs.',firstHalfCorners:'No first-half corner columns in these CSVs.',playerShots:'No per-player historical shots in these CSVs.'},limitations:[
'Football-Data historical rows are a different source/coverage from live open-matchday/UEFA feeds; the comparison does not validate live bookmaker matching or selection availability.',
'Time zone of archived kickoff clocks is not verified. Synthetic noon UTC is used, and every same-day result is excluded conservatively.',
'2025/26 has already been inspected in prior project audits; candidate parameters here are selected without reading that period in this run, but this is not a pristine external holdout.',
'The current warm sample is a short partial season and only six leagues. It cannot establish every supported league, international match, player or first-half count market.',
'Binary observedRate is the frequency of the named event; decisionAccuracy is a 0.5-threshold classifier score. selectedAtLeast60Percent reports event hit rates only in the selected subset.',
'LeagueFrequency is an expanding frequency comparator with one Laplace pseudocount per outcome, not a market-price benchmark. Count-market comparator remains current model because verified simple count baseline comparison is outside this candidate.',
'No genuine Iddaa odds are reconstructed. Fair probabilities are not treated as observed bookmaker prices, and no historical profits are simulated.',
'Changing recommended selection mixes can improve apparent hit rate without improving calibration. All fixed-market metrics compare the same fixture set.'
]};
writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({candidate:selected,calibration:report.calibration,holdout:{n:coldSummary.uniqueMatches,objective:coldSummary.variants.baseline.objective,candidate:coldSummary.variants.candidate.objective,interval:coldSummary.candidateVsBaseline},warm:{n:warmSummary.uniqueMatches,routes:warmSummary.routes,objective:warmSummary.variants.baseline.objective,candidate:warmSummary.variants.candidate.objective,interval:warmSummary.candidateVsBaseline},decision:report.decision},null,2));
