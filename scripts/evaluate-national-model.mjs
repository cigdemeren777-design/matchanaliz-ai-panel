// Chronological diagnostic only. Fixed model parameters, no odds/ROI or calibration claim.
// node scripts/evaluate-national-model.mjs <normalized-history.json> <output.json>
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
const [sourcePath,outputPath]=process.argv.slice(2);if(!sourcePath||!outputPath)throw new Error('Supply normalized history and output paths');
const root=new URL('..',import.meta.url).pathname;
const raw=readFileSync(sourcePath),data=JSON.parse(raw),records=data.records??data;
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`export {nationalRates} from './app/analysis/national-model';export {goalForecast} from './app/analysis/model';export {teamKey} from './app/analysis/fixtures';`},bundle:true,platform:'node',format:'esm',write:false});
const engine=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const day=86400000,eligible=row=>row.regularTimeVerified===true&&row.nationalTrainingEligible===true&&typeof row.neutral==='boolean'&&Array.isArray(row.score);
const available=(row,cutoff)=>Date.parse(row.kickoff)+(row.dateOnly?2*day:7200000)<=cutoff;
const scored=records.filter(eligible),rows=[];
function vector(h,a){const f=engine.goalForecast(h,a);const p=[0,0,0];for(const cell of f.distribution)p[cell.home>cell.away?0:cell.home===cell.away?1:2]+=cell.p;return p;}
function score(p,actual){return {brier:p.reduce((sum,x,i)=>sum+(x-Number(i===actual))**2,0),logLoss:-Math.log(Math.max(1e-15,p[actual])),hit:Number(p.indexOf(Math.max(...p))===actual)};}
for(const target of scored){
 const cutoff=Date.parse(target.kickoff),year=new Date(cutoff).getUTCFullYear();if(year<2024||year>2026)continue;
 const rates=engine.nationalRates(records,target.home,target.away,cutoff,target.neutral);if(!rates)continue;
 const past=scored.filter(r=>available(r,cutoff)&&Date.parse(r.kickoff)>=cutoff-4*366*day),normal=past.filter(r=>!r.neutral),pool=target.neutral?past:normal;
 if(pool.length<30)continue;
 const pair=pool.reduce((s,r)=>[s[0]+r.score[0],s[1]+r.score[1]],[0,0]);
 const base=target.neutral?(pair[0]+pair[1])/(2*pool.length):null;
 const naive=vector(base??pair[0]/pool.length,base??pair[1]/pool.length),p=vector(rates.home,rates.away);
 const actual=target.score[0]>target.score[1]?0:target.score[0]===target.score[1]?1:2;
 rows.push({year,model:score(p,actual),baseline:score(naive,actual)});
}
const aggregate=subset=>({n:subset.length,model:metrics(subset,'model'),baseline:metrics(subset,'baseline')});
function metrics(subset,key){return subset.length?{brier:subset.reduce((s,r)=>s+r[key].brier,0)/subset.length,logLoss:subset.reduce((s,r)=>s+r[key].logLoss,0)/subset.length,accuracy:subset.reduce((s,r)=>s+r[key].hit,0)/subset.length}:null;}
const asOf=Date.parse('2026-11-16T12:00:00Z'),canada=engine.nationalRates(records,'Canada','Guatemala',asOf,false);
const report={generatedAt:new Date().toISOString(),sourceSha256:createHash('sha256').update(raw).digest('hex'),sourceMatches:records.length,trainingEligible:scored.length,method:'Chronological 2024-2026 diagnostic using fixed experimental national Poisson parameters, verified90min normalizations, 4year training window, date-only records delayed48hours. Compared with expanding goal-rate baseline using matching venue pool. No parameter tuning on these evaluation periods.',overall:aggregate(rows),byYear:Object.fromEntries([2024,2025,2026].map(year=>[year,aggregate(rows.filter(row=>row.year===year))])),canadaGuatemala:canada?{cutoff:new Date(asOf).toISOString(),expectedGoals:[canada.home,canada.away],probabilities:vector(canada.home,canada.away),trainingMatches:canada.leagueSample,teamSamples:[canada.homeSample,canada.awaySample],homeEvidence:canada.homeLast.map(r=>r.id),awayEvidence:canada.awayLast.map(r=>r.id)}:null,limitations:['Experimental diagnostic, not a calibrated guarantee or independent prospective test.','Historical eligible competition coverage was determined retrospectively; missing or incomplete scopes remain excluded.','Actual Iddaa prices and executable betting opportunities were not evaluated.','Different national opponents and rare fixtures increase model uncertainty; no club prior or book price determines the probabilities.']};
writeFileSync(outputPath,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({overall:report.overall,byYear:report.byYear,canadaGuatemala:report.canadaGuatemala}));
