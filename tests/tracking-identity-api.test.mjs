import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const context={feed:null,writes:0};
globalThis.trackingIdentityTest=context;
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export {POST} from './app/api/tracked-coupons/route';export {leagues} from './app/analysis/fixtures';`},bundle:true,platform:"node",format:"esm",write:false,plugins:[{name:"runtime",setup(builder){
  builder.onResolve({filter:/^(cloudflare:workers|next\/headers|next\/navigation|\.\.\/\.\.\/\.\.\/db|\.\.\/\.\.\/analysis\/feed-source)$/},({path})=>({path,namespace:"fixture"}));
  builder.onLoad({filter:/.*/,namespace:"fixture"},({path})=>({contents:{
    "cloudflare:workers":"export const env={}",
    "next/headers":'export async function headers(){return new Headers({"oai-authenticated-user-id":"test","oai-authenticated-user-email":"test@example.test"})}',
    "next/navigation":"export function redirect() {}",
    "../../../db":`const ctx=globalThis.trackingIdentityTest;export function getDb(){return {select(){return {from(){return this},where(){return this},async get(){return undefined}}},insert(){ctx.writes++;throw Error('Unexpected write')}}}`,
    "../../analysis/feed-source":`const ctx=globalThis.trackingIdentityTest;export async function readLeague(){return ctx.feed}export function seasonStart(){return 2026}`,
  }[path]}));
}}]});
const {POST,leagues}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));delete globalThis.trackingIdentityTest;

test("automatic tracking cannot store one physical match twice under distinct source IDs",async t=>{
  const now=Date.parse("2026-11-16T10:00:00Z");t.mock.method(Date,"now",()=>now);
  const fixture={id:"source-one",home:"Arsenal",away:"Chelsea",kickoff:"2026-11-16T18:00:00Z",score:null};
  const alias={...fixture,id:"source-two"};
  const past=Array.from({length:40},(_,i)=>({...fixture,id:"past"+i,kickoff:new Date(now-(i+1)*86400000).toISOString(),score:[2,1]}));
  context.feed={league:leagues.find(l=>l.id==="en"),season:2026,fixtures:[...past,fixture,alias],source:{name:"Test",url:"https://example.test"}};
  const body={matches:[{leagueId:"en",season:2026,fixtureId:fixture.id,markets:["home"]},{leagueId:"en",season:2026,fixtureId:alias.id,markets:["over-2.5"]}]};
  const response=await POST(new Request("https://example.test/api/tracked-coupons",{method:"POST",headers:{Origin:"https://example.test","Content-Type":"application/json"},body:JSON.stringify(body)}));
  assert.equal(response.status,422);assert.match((await response.json()).error,/Aynı maç/);assert.equal(context.writes,0);
});
