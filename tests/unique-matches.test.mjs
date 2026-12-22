import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export * from './app/analysis/unique-matches.ts'; export * from './app/analysis/upcoming-fixtures.ts';`},bundle:true,platform:"node",format:"esm",write:false});
const {firstMatchOccurrences,upcomingFixtures}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const fixture=(id,home="Manchester City",away="Chelsea",kickoff="2026-11-16T18:00:00Z")=>({id,home,away,kickoff,score:null});
const feed=fixtures=>({league:{id:"en"},fixtures});
const candidate=f=>({fixture:f,feed:feed([f])});
test("same match displays one player panel even with repeated slots or different source IDs/aliases",()=>{
 const first=candidate(fixture("a")),alias=candidate(fixture("other-source","Man City"));
 assert.deepEqual(firstMatchOccurrences([first,first,alias]),[true,false,false]);
 assert.deepEqual(firstMatchOccurrences([null,alias]),[false,true]);
});
test("another match, reverse venue and another kickoff retain their own player panel",()=>{
 const a=candidate(fixture("a"));
 assert.deepEqual(firstMatchOccurrences([a,candidate(fixture("b","Chelsea","Manchester City")),candidate(fixture("c","Arsenal","Chelsea")),candidate(fixture("d","Man City","Chelsea","2026-11-17T18:00:00Z"))]),[true,true,true,true]);
});
test("upcoming feed refresh or duplicate feed cannot append another copy of a match",()=>{
 const f=feed([fixture("a"),fixture("alias","Man City"),fixture("b","Arsenal","Chelsea")]);
 const now=Date.parse("2026-11-15T12:00Z");
 for(let i=0;i<3;i++){
  const result=upcomingFixtures([f,f],"week",now);
  assert.equal(result.rows.length,2);
  assert.deepEqual(result.rows.map(row=>row.candidate.fixture.id),["a","b"]);
 }
});
