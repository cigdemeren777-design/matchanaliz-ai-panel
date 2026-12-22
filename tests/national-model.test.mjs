import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export * from './app/analysis/national-model';`},bundle:true,platform:"node",format:"esm",write:false});
const {nationalRates}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const cutoff=Date.parse("2026-11-16T12:00:00Z");
const history=()=>Array.from({length:60},(_,i)=>({id:String(i),home:i%3===0?"Canada":i%3===1?"Guatemala":"Other",away:i%3===0?"Other":i%3===1?"Other 2":"Canada",kickoff:new Date(cutoff-(i+1)*86400000).toISOString(),score:[2,1],neutral:false,regularTimeVerified:true,nationalTrainingEligible:true}));
test("national rates use verified completed history, with all-venue samples and five evidence records per team",()=>{
 const result=nationalRates(history(),"Canada","Guatemala",cutoff);assert.ok(result);assert.equal(result.leagueSample,60);assert.equal(result.homeSample,40);assert.equal(result.awaySample,20);assert.equal(result.homeLast.length,5);assert.equal(result.awayLast.length,5);assert.equal(result.basis,"national");assert.ok(result.home>0&&result.home<=6&&result.away>0&&result.away<=6);
});
test("future, unfinished, unverified and unknown-venue results never affect national rates",()=>{
 const rows=history(),reference=nationalRates(rows,"Canada","Guatemala",cutoff);
 const extra=[{...rows[0],id:"future",kickoff:new Date(cutoff+86400000).toISOString(),score:[20,0]},{...rows[0],id:"running",kickoff:new Date(cutoff-60000).toISOString(),score:[20,0]},{...rows[0],id:"unknown",kickoff:new Date(cutoff-70000000).toISOString(),neutral:undefined,score:[20,0]},{...rows[0],id:"not90",kickoff:new Date(cutoff-80000000).toISOString(),regularTimeVerified:false,score:[20,0]}];
 assert.deepEqual(nationalRates([...rows,...extra],"Canada","Guatemala",cutoff),reference);
 assert.deepEqual(nationalRates([...rows].reverse(),"Canada","Guatemala",cutoff),reference);
});
test("duplicate identities do not inflate samples and conflicting copies are excluded",()=>{
 const rows=history();assert.equal(nationalRates([...rows,{...rows[0],id:"alias"}],"Canada","Guatemala",cutoff).leagueSample,60);
 assert.equal(nationalRates([...rows,{...rows[0],id:"conflict",score:[0,3]}],"Canada","Guatemala",cutoff).leagueSample,59);
});
test("unknown/sparse/stale teams abstain and neutral-site flag removes directional home effect",()=>{
 const rows=history();assert.equal(nationalRates(rows,"Missing","Guatemala",cutoff),null);assert.equal(nationalRates(rows.slice(0,20),"Canada","Guatemala",cutoff),null);assert.equal(nationalRates(rows,"Canada","Guatemala",cutoff+365*86400000),null);
 const venue=nationalRates(rows,"Canada","Guatemala",cutoff,false),neutral=nationalRates(rows,"Canada","Guatemala",cutoff,true);assert.ok(venue&&neutral);assert.ok(venue.home>neutral.home);assert.ok(venue.away<neutral.away);
});


test("date-only records become available only after a conservative two-day boundary",()=>{
 const rows=history(),dateOnly={...rows[0],id:"day-marker",home:"Canada",away:"Guatemala",kickoff:"2026-11-15T00:00:00Z",dateOnly:true,score:[5,0]};
 assert.deepEqual(nationalRates([...rows,dateOnly],"Canada","Guatemala",cutoff),nationalRates(rows,"Canada","Guatemala",cutoff));
 const available=nationalRates([...rows,dateOnly],"Canada","Guatemala",Date.parse("2026-11-17T00:00:00Z"));assert.equal(available.leagueSample,61);
});
test("form-only verified results remain evidence without introducing score-selected training data",()=>{
 const rows=history(),reference=nationalRates(rows,"Canada","Guatemala",cutoff);
 const recent={...rows[0],id:"form-only",home:"Canada",away:"Guatemala",kickoff:new Date(cutoff-3*3600000).toISOString(),score:[4,0],nationalTrainingEligible:false};
 const result=nationalRates([...rows,recent],"Canada","Guatemala",cutoff);
 assert.equal(result.leagueSample,reference.leagueSample);assert.equal(result.home,reference.home);assert.equal(result.away,reference.away);
 assert.equal(result.homeLast[0].id,"form-only");assert.equal(result.awayLast[0].id,"form-only");
 assert.equal(nationalRates(rows.map(row=>({...row,nationalTrainingEligible:false})),"Canada","Guatemala",cutoff),null);
});
