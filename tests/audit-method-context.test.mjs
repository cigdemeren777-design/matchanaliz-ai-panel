import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from './app/analysis/model.ts'; export * from './app/analysis/fixtures.ts';
 export * from './app/analysis/market-reference.ts'; export * from './app/analysis/tracking.ts';
`},bundle:true,platform:"node",format:"esm",write:false});
const {calculateForecast,leagues,marketReferenceFor,trackingThreshold,calibrationBand}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

test("forecasts identify prior-backed and season-only paths without changing model arithmetic",()=>{
 for(const year of [2025,2026]){
  const kickoff=`${year}-11-14T18:00:00Z`,now=Date.parse(kickoff)-1;
  const fixture={id:"target",home:"Arsenal",away:"Chelsea",kickoff,score:null};
  const history=Array.from({length:40},(_,i)=>({id:"past"+i,home:"Arsenal",away:"Chelsea",kickoff:new Date(now-(i+1)*86400000).toISOString(),score:[2,1]}));
  const feed={league:leagues.find(l=>l.id==="en"),season:year,fixtures:[...history,fixture]};
  const f=calculateForecast({fixture,feed},now).forecast;assert.ok(f);
  assert.equal(f.ratingBasis,year===2025?"season":"history");
 }
});

test("market comparison requires a complete fresh event and never rewrites model probabilities",()=>{
 const now=Date.parse("2026-11-15T12:00Z");
 const snapshot={status:"ready",mode:"prematch",fetchedAt:now,markets:[{outcomes:[{marketId:"home",odd:1.24},{marketId:"draw",odd:5},{marketId:"away",odd:8}]}]};
 const reference=marketReferenceFor(snapshot,"x2",now);
 const expected=(1/5+1/8)/(1/1.24+1/5+1/8);
 assert.ok(Math.abs(reference-expected)<1e-12);
 assert.ok(.672-reference>.2);
 assert.equal(marketReferenceFor({...snapshot,fetchedAt:now-60001},"x2",now),undefined);
 assert.equal(marketReferenceFor({...snapshot,markets:[{outcomes:[{marketId:"away",odd:8}]}]},"x2",now),undefined);
 assert.equal(marketReferenceFor(snapshot,"under-2.5",now),undefined);
});

test("tracking starts at the coupon floor and separates the new lower probability band",()=>{
 assert.equal(trackingThreshold,.4);
 assert.equal(calibrationBand(.4),0);assert.equal(calibrationBand(.499),0);
 assert.equal(calibrationBand(.5),1);assert.equal(calibrationBand(1),5);
});
