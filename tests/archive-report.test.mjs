import {test} from "node:test";
import assert from "node:assert/strict";
import {gunzipSync} from "node:zlib";
import {readFileSync} from "node:fs";
import {build} from "esbuild";
import {renderToStaticMarkup} from "react-dom/server";
import {createElement} from "react";
import d from "../app/data/extended-replay.json" with {type:"json"};
test("League and season totals use one denominator across all eleven selections",()=>{
 const files=JSON.parse(gunzipSync(readFileSync("archive/scores.json.gz")));
 assert.equal(Object.keys(files).length,216);
 assert.equal(new Set(d.leagues.map(l=>l.code)).size,18);
 assert.equal(new Set(d.keys).size,11);
 let total=0,valid=0,invalid=0;
 for(const l of d.leagues){
   assert.equal(Object.keys(l.seasons).length,11);
   for(const [s,row] of Object.entries(l.seasons)){
     assert(files[s+l.code+'.csv']);
     assert(row.tested>0&&row.tested<=row.valid);
     assert.equal(row.sums.length,11);total+=row.tested;valid+=row.valid;invalid+=row.excluded;
     for(const [b,c,ll,cll,hits] of row.sums){
       assert([b,c,ll,cll,hits].every(x=>Number.isFinite(x)&&x>=0));
       assert(Math.max(b,c,hits)<=row.tested);
     }
   }
 }
 assert(total>=50000);assert.equal(total,d.tested);assert.equal(valid+d.warmup,d.valid);assert(invalid<=d.excluded);
});
test("Starting XIs have distinct players on both teams without double counting a fixture",()=>{
 const x=JSON.parse(gunzipSync(readFileSync("archive/starters.json.gz")));
 assert.equal(new Set(x.map(r=>r[2])).size,x.length);
 const played=new Set();
 let n=0,comparable=0;
 const past=new Map();
 for(const [day,season,,home,away,,,h,a] of x){
   assert.equal(home===away,false);assert.equal(h.length,a.length);
   if(h.length){assert.equal(h.length,11);assert.equal(new Set([...h,...a]).size,22);n++;}
   const sides=[home,away].map(name=>season+'|'+name);
   if(h.length&&sides.every(t=>past.get(t)>=2))comparable++;
   for(const t of sides){
     const key=t+'|'+day;assert(!played.has(key));played.add(key);
     past.set(t,h.length?(past.get(t)??0)+1:0);
   }
 }
 assert.equal(n,d.squads.complete);assert(d.squads.tested>=5000&&d.squads.tested<=comparable);
 assert.equal(Object.values(d.squads.seasons).reduce((t,r)=>t+r.tested,0),d.squads.tested);
});
test("Archive panel renders the underlying fixture and independent lineup counts",async()=>{
 const {outputFiles}=await build({entryPoints:['app/extended-replay.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',write:false});
 const code=outputFiles[0].text.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve("react/jsx-runtime"))).replaceAll('"react"',JSON.stringify(import.meta.resolve("react")));
 const {ExtendedReplay}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
 const html=renderToStaticMarkup(createElement(ExtendedReplay));
 assert(html.includes(d.tested.toLocaleString('tr-TR'))&&html.includes(d.squads.complete.toLocaleString('tr-TR')));
 assert.equal(html.split('<tbody>')[1].split('</tbody>')[0].match(/<tr>/g).length,11);
});
