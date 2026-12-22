import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {build} from "esbuild";

const path="app/basketball/model.ts";
async function load(contents){
  const {outputFiles}=await build({stdin:{contents,loader:"ts",resolveDir:"app/basketball"},bundle:true,platform:"node",format:"esm",write:false});
  return (await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"))).project;
}
const reference=await load(execFileSync("git",["show","870dc66fc4d11d6d7ddc683b6014315bf0a232bb:"+path],{encoding:"utf8"}));
const candidate=await load(readFileSync(path,"utf8"));
const equal=(a,b)=>assert.ok(Math.abs(a-b)<1e-10);
const unique=new Set();
for(let year=2023;year<=2027;year++){
  const games=JSON.parse(readFileSync(process.argv[2]+'/nba'+year+'.json','utf8'));
  const histories=new Map();
  let last=-Infinity;
  for(const g of games){
    assert.ok(!unique.has(g.id)&&Date.parse(g.tipoff)>=last);
    unique.add(g.id);
    last=Date.parse(g.tipoff);
    const rows=[g.home.id,g.away.id].map(id=>{
      if(!histories.has(id))histories.set(id,[]);
      return histories.get(id);
    });
    const forecast=project=>project({...g,state:"upcoming",score:null},...rows,last-3600000);
    const before=forecast(reference),after=forecast(candidate);
    assert.equal(after?.method,before?.method);
    if(after?.method==="validated-form"){
      const old=before.pointThresholds.total[1].chance;
      const updated=after.pointThresholds.total[1].chance;
      const p=after.homeChance;
      const {half,margin,total}=after.scenarios;
      assert.deepEqual({...after,scenarios:undefined,pointThresholds:{...after.pointThresholds,total:after.pointThresholds.total.map((t,i)=>i===1?{...t,chance:old}:t)}},{...before,scenarios:undefined});
      for(const group of [half,margin,total]){
        assert.ok(group.flat().every(v=>Number.isFinite(v)&&v>=0&&v<=1));
        equal(group.reduce((s,r)=>s+r[0],0),p);
        equal(group.reduce((s,r)=>s+r[1],0),1-p);
      }
      equal(total[1][0]+total[1][1],updated);
      assert.ok(margin[1][0]<=after.pointThresholds.homeBySix);
      const [low,,high]=after.pointThresholds.total;
      assert.ok(low.chance>=updated&&updated>=high.chance);
      console.log(JSON.stringify({id:g.id,date:g.tipoff,year,score:g.score,p,old,updated,half,margin,total}));
    }
    rows.forEach(r=>r.push(g));
  }
}
