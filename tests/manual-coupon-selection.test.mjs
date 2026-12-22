import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({entryPoints:[new URL("../app/analysis/manual-coupon-selection.ts",import.meta.url).pathname],bundle:true,platform:"node",format:"esm",write:false});
const {manualMatchSearch,updateManualMatches,manualSelectionKey,resolveManualMatches,generationContextKey}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-15T12:00Z");
const fixture=(id,kickoff="2026-11-16T18:00:00Z",home="Arsenal",away="Chelsea")=>({id,kickoff,home,away,score:null});
const feed=(id,fixtures)=>({league:{id,name:id},season:2026,fixtures,fetchedAt:"2026-11-15T10:00:00Z"});
const candidate=(id)=>{const f=fixture(id);return {fixture:f,feed:feed("en",[f])};};

test("manual search retains ambiguous dated/competition matches for explicit selection and excludes started matches",()=>{
 const feeds=[feed("en",[fixture("today","2026-11-15T18:00:00Z"),fixture("later")]),feed("cup",[fixture("cup","2026-11-17T18:00:00Z")]),feed("ended",[fixture("old","2026-11-14T18:00:00Z")])];
 const choices=manualMatchSearch("Arsenal – Chelsea",feeds,now);
 assert.deepEqual(new Set(choices.map(row=>row.fixture.id)),new Set(["today","later","cup"]));
 assert.equal(choices.filter(row=>row.feed.league.id==="cup").length,1);
 assert.equal(manualMatchSearch("unknown team",feeds,now).length,0);
});

test("manual list supports one or more than three candidates, deduplication, removal and clear",()=>{
 let rows=[];
 for(let i=0;i<5;i++)rows=updateManualMatches(rows,{type:"add",candidate:candidate(String(i))});
 assert.equal(rows.length,5);
 rows=updateManualMatches(rows,{type:"add",candidate:candidate("0")});assert.equal(rows.length,5);
 rows=updateManualMatches(rows,{type:"remove",id:"2"});assert.equal(rows.length,4);assert.ok(!rows.some(row=>row.fixture.id==="2"));
 assert.deepEqual(updateManualMatches(rows,{type:"clear"}),[]);
});

test("fresh source resolution neither adds unselected matches nor substitutes rescheduled/missing fixtures",()=>{
 const selected=[candidate("a"),candidate("b")];
 const source=feed("en",[fixture("a"),fixture("b","2026-11-18T18:00:00Z"),fixture("unselected")]);
 const resolved=resolveManualMatches(selected,[source]);
 assert.deepEqual(resolved.found.map(row=>row.fixture.id),["a"]);
 assert.deepEqual(resolved.missing.map(row=>row.fixture.id),["b"]);
 assert.equal(resolved.found[0].feed,source);
});

test("result identity changes for every membership/date/source revision and mode, not just array ordering",()=>{
 const rows=[candidate("a"),candidate("b")],key=generationContextKey("manual",now,rows);
 assert.equal(key,generationContextKey("manual",now,[...rows].reverse()));
 assert.notEqual(key,generationContextKey("manual",now,rows.slice(1)));
 assert.notEqual(key,generationContextKey("manual",now,[...rows,candidate("c")]));
 assert.notEqual(key,generationContextKey("manual",now,[{...rows[0],fixture:{...rows[0].fixture,kickoff:"2026-11-20T18:00Z"}},rows[1]]));
 assert.notEqual(manualSelectionKey(rows),manualSelectionKey([{...rows[0],feed:{...rows[0].feed,fetchedAt:"new"}},rows[1]]));
 assert.notEqual(key,generationContextKey("today",now,rows));
 assert.notEqual(generationContextKey("today",now,[]),generationContextKey("today",now+86400000,[]));
});
