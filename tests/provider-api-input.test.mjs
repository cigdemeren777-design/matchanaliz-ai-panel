import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export {GET as insights} from './app/api/match-insights/route';export {GET as counts} from './app/api/match-count-history/route';`},bundle:true,platform:"node",format:"esm",write:false});
const {insights,counts}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

test("provider endpoints reject prototype league names, empty teams and self-matches without source requests",async t=>{
  let requests=0;t.mock.method(globalThis,"fetch",async()=>{requests++;throw new Error("Must not fetch");});
  const base={league:"en",home:"Arsenal",away:"Chelsea",kickoff:new Date(Date.now()+86400000).toISOString()};
  for(const endpoint of [insights,counts])for(const patch of [{league:"__proto__"},{league:"constructor"},{league:"toString"},{home:"   "},{away:"  "},{away:"Arsenal"}]){
    const response=await endpoint(new Request("https://example.test/api?"+new URLSearchParams({...base,...patch})));
    assert.equal((await response.json()).status,"unmatched");
  }
  assert.equal(requests,0);
});
