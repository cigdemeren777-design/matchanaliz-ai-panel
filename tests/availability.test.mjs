import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {renderToStaticMarkup} from "react-dom/server";
import {createElement} from "react";
import data from "../app/data/availability-replay.json" with {type:"json"};
const {outputFiles}=await build({stdin:{contents:'export * from "./app/availability-report.tsx";export * from "./app/analysis/availability.ts"',resolveDir:process.cwd()},bundle:true,platform:"node",format:"esm",packages:"external",write:false});
const code=outputFiles[0].text.replaceAll('"react/jsx-runtime"',JSON.stringify(import.meta.resolve("react/jsx-runtime"))).replaceAll('"react"',JSON.stringify(import.meta.resolve("react")));
const {availabilityAt,availabilityGoals,AvailabilityReport}=await import("data:text/javascript;base64,"+Buffer.from(code).toString('base64'));
test("Only the latest eligible pre-kickoff snapshot is used",()=>{
 const start='2024-01-15T16:00:00Z';
 const snap=n=>({sha:String(n),time:new Date(Date.parse(start)-n*3600000).toISOString(),teams:{1:[25,3,1,1,0],2:[25,1,0,0,0]}});
 assert.equal(availabilityAt([168,1,2,0,-1].map(snap),start,1,2).sha,'1');
 assert.equal(availabilityAt([snap(168)],start,1,2).sha,'168');
 assert.equal(availabilityAt([snap(169),snap(.9),snap(-10)],start,1,2),null);
 assert.equal(availabilityAt([snap(1)],start,1,3),null);
 const wrong=snap(2);wrong.teams[1][3]=6;
 assert.equal(availabilityAt([wrong],start,1,2),null);
});
test("No effect for no flags, four absences reach the cap",()=>{
 assert.deepEqual(availabilityGoals(2,1,0,0),[2,1]);
 assert.deepEqual(availabilityGoals(2,1,4,0),[1.88,1.06]);
 assert.deepEqual(availabilityGoals(2,1,8,0),availabilityGoals(2,1,4,0));
});
test("Same test denominator for all methods and accurate exclusions",()=>{
 for(const s of Object.values(data)){
   assert.equal(s.tested+s.missing+s.stale+s.unavailable,s.fixtures);
   assert.equal(s.fixtures,380);
   assert.equal(s.methods.length,5);
   for(const m of s.methods)assert(m.hit<=s.tested&&m.b>=0&&m.ll>=0&&m.changed<=s.tested);
 }
 const html=renderToStaticMarkup(createElement(AvailabilityReport));
 assert(html.includes("1.490 maç")&&html.includes("0,59415")&&html.includes("0,59237"));
});
