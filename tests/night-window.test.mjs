import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
export * from './app/analysis/night-window';
export {upcomingFixtures} from './app/analysis/upcoming-fixtures';
export {inGenerationScope,todayUpcoming} from './app/analysis/recommendations';
export {generationContextKey} from './app/analysis/manual-coupon-selection';
`},bundle:true,platform:"node",format:"esm",write:false});
const {nightWindow,inNightWindow,upcomingFixtures,inGenerationScope,todayUpcoming,generationContextKey}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const time=text=>Date.parse(text),evening=time("2026-11-16T20:00:00Z"); //23:00 TSİ
const fixture=(id,kickoff)=>({id,home:"Home "+id,away:"Away "+id,kickoff,score:null});
test("night window crosses midnight without moving the selected calendar night",()=>{
 const window=nightWindow(evening);assert.equal(window.day,"2026-11-17");assert.equal(window.start,time("2026-11-16T21:00:00Z"));assert.equal(window.end,time("2026-11-17T03:00:00Z"));
 assert.deepEqual(nightWindow(time("2026-11-16T21:01:00Z")),window);assert.deepEqual(nightWindow(time("2026-11-17T02:59:00Z")),window);
 assert.equal(nightWindow(time("2026-11-17T03:00:00Z")).day,"2026-11-18");assert.equal(nightWindow(NaN),null);
});
test("night boundaries include 00:00, exclude 06:00 and never return started matches",()=>{
 for(const [kickoff,expected] of [["2026-11-16T20:59:59Z",false],["2026-11-16T21:00:00Z",true],["2026-11-17T01:00:00Z",true],["2026-11-17T02:59:59Z",true],["2026-11-17T03:00:00Z",false]])assert.equal(inNightWindow(time(kickoff),evening),expected,kickoff);
 assert.equal(inNightWindow(time("2026-11-17T01:00:00Z"),time("2026-11-17T01:00:00Z")),false);assert.equal(inNightWindow(NaN,evening),false);
});
test("overnight fixtures are available to their explicit scope while today remains calendar-exact",()=>{
 const f={fixture:fixture("canada","2026-11-17T01:00:00Z"),status:"upcoming"};
 assert.equal(todayUpcoming(f,evening),false);assert.equal(inGenerationScope(f,evening,{mode:"tonight"}),true);assert.equal(inGenerationScope(f,evening,{mode:"manual",fixtureIds:[]}),false);
 assert.equal(inGenerationScope(f,time("2026-11-16T23:00:00Z"),{mode:"today"}),true);
 const feed={league:{id:"en"},fixtures:[f.fixture,fixture("late","2026-11-17T10:00:00Z"),fixture("early","2026-11-16T20:30:00Z")]};
 assert.deepEqual(upcomingFixtures([feed],"tonight",evening).rows.map(r=>r.candidate.fixture.id),["canada"]);
});
test("night generation keys survive 00:00 but invalidate at the next window boundary",()=>{
 const key=generationContextKey("tonight",evening,[]);
 assert.equal(generationContextKey("tonight",time("2026-11-16T21:01:00Z"),[]),key);
 assert.notEqual(generationContextKey("tonight",time("2026-11-17T03:00:00Z"),[]),key);
 assert.notEqual(generationContextKey("today",evening,[]),key);
});
