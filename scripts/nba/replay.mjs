import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const path='app/basketball/model.ts';
async function load(contents){
 const {outputFiles}=await build({stdin:{contents,loader:'ts',resolveDir:'app/basketball'},bundle:true,platform:'node',format:'esm',write:false});
 return (await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'))).project;
}
const models=[await load(execFileSync('git',['show','e3d3b362a460b518528066c1ebd602da6e448a5c:'+path],{encoding:'utf8'})),await load(execFileSync('git',['show','870dc66fc4d11d6d7ddc683b6014315bf0a232bb:'+path],{encoding:'utf8'}))];
console.log('year,id,date,home,away,y,points,p312,pNew,total312,totalNew,interval312,intervalNew,homeChance,homeBySix,over210,over220');
for(const year of process.argv.slice(3)){
 const root=process.argv[2];
 const games=JSON.parse(readFileSync(root+'/nba'+year+'.json','utf8'));
 const histories=new Map();
 for(const g of games){
  const rows=[g.home.id,g.away.id].map(id=>{if(!histories.has(id))histories.set(id,[]);return histories.get(id)});
  const pred=models.map(project=>project({...g,state:'upcoming',score:null},...rows,Date.parse(g.tipoff)-3600000));
  const [a,b]=pred;
  assert.equal(a?.method,b?.method);
  if(a?.method==='validated-form'){
   assert.equal(a.homeChance,b.homeChance);
   assert.equal(a.expectedMargin,b.expectedMargin);
   assert.equal(a.pointThresholds.homeBySix,b.pointThresholds.homeBySix);
   assert.deepEqual(a.pointThresholds.total.slice(0,2),b.pointThresholds.total.slice(0,2));
   const t=g.score[0]+g.score[1];
   console.log([year,g.id,g.tipoff,g.home.id,g.away.id,Number(t>230.5),t,...pred.map(v=>v.pointThresholds.total[2].chance),...pred.map(v=>v.homePoints+v.awayPoints),...pred.map(v=>Number(t>=v.totalInterval[0]&&t<=v.totalInterval[1])),b.homeChance,b.pointThresholds.homeBySix,b.pointThresholds.total[0].chance,b.pointThresholds.total[1].chance].join(','));
  }
  rows.forEach(r=>r.push(g));
 }
}
