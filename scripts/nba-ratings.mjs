import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
const path='app/basketball/model.ts';
async function load(contents){
 const {outputFiles}=await build({stdin:{contents,loader:'ts',resolveDir:'app/basketball'},bundle:true,platform:'node',format:'esm',write:false});
 return (await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'))).project;
}
const models=[await load(execFileSync('git',['show','203b327e6c95109e9da1e2e482a86ed119861016:'+path],{encoding:'utf8'})),await load(readFileSync(path,'utf8'))];
console.log('year,model,n,correct,brier,logLoss,marginMAE,home6Brier');
for(const y of process.argv.slice(2)){
 const games=JSON.parse(readFileSync('/tmp/nba'+y+'.json','utf8'));
 const histories=new Map(), sums=models.map(()=>[0,0,0,0,0,0]);
 for(const g of games){
  const rows=[g.home.id,g.away.id].map(id=>{if(!histories.has(id))histories.set(id,[]);return histories.get(id)});
  const pred=models.map(project=>project({...g,state:'upcoming',score:null},...rows,Date.parse(g.tipoff)-3600000));
  if(pred.every(p=>p?.method==='validated-form'))pred.forEach((p,i)=>{
   const m=g.score[0]-g.score[1],w=Number(m>0),q=p.homeChance;
   [1,Number(Number(q>=.5)===w),(q-w)**2,-Math.log(w?q:1-q),Math.abs(m-p.expectedMargin),(p.pointThresholds.homeBySix-Number(m>=6))**2].forEach((v,j)=>sums[i][j]+=v);
  });
  rows.forEach(r=>r.push(g));
 }
 sums.forEach(([n,h,...values],i)=>console.log([y,i?'adjusted':'v311',n,h,...values.map(x=>(x/n).toFixed(6))].join(',')));
}
