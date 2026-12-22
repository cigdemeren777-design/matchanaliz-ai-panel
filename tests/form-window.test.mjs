import {build} from "esbuild";
import assert from "node:assert/strict";
import test from "node:test";
const bundle=await build({entryPoints:["app/analysis/form-window.ts"],write:false,bundle:true,platform:"node",format:"esm"});
const {blendWindow,formSample,formHalfShare}=await import("data:text/javascript;base64,"+Buffer.from(bundle.outputFiles[0].text).toString("base64"));
const now=Date.parse("2027-01-12T12:00Z");
const target={id:"future",home:"Alpha",away:"Beta",score:null,kickoff:new Date(now+3600000).toISOString()};
const rows=Array.from({length:22},(_,i)=>({id:String(i),home:"Beta",away:"Alpha",score:[1,0],halfScore:[i%2,0],
 shots:[i<10?4:1,2],counts:{home_yellow:"2",away_yellow:"1",home_red:"0",away_red:"0"},kickoff:new Date(now-(i+1)*86400000).toISOString()}));
const read=(slug,kind,list=rows)=>formSample(slug,kind,target,list,now);
const sp="ESP_1_la-liga",en="ENG_1_premier-league";
test("selected windows follow team direction and market, excluding future fixtures",()=>{
 assert.deepEqual(read(sp,"awayShots",[...rows,target].reverse()),Array(20).fill(4));
 assert.deepEqual(read(en,"cards"),Array(40).fill(3));
 assert.equal(read(en,"half"),null);
 assert.equal(read(sp,"half",rows.slice(0,9)),null);
 for(const patch of [{halfScore:null},{statisticsObservedAt:now+1},{disputedFields:1},{halfScore:[2,0]}])
  assert.equal(read(sp,"half",[{...rows[0],...patch},...rows.slice(1)]),null);
 assert.equal(read(sp,"half",[rows[0],...rows]),null);
});
test("distribution preserves mass and first-half adjustment matches the low-score correction",()=>{
 const dist=blendWindow([.4,.3,.3],[0,1,4]);
 assert.ok(Math.abs(dist.reduce((a,b)=>a+b)-1)<1e-10);
 const over=s=>1-Math.exp(-3*s)-.08*2*Math.exp(-3)*s*s;
 const share=formHalfShare([2,1],.45,-.08,read(sp,"half"));
 assert.ok(Math.abs(over(share)-(.9*over(.45)+.05))<1e-10);
 assert.equal(formHalfShare([2,1],.45,-.08,null),.45);
});
