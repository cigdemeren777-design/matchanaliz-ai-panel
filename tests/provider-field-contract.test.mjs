import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export * from "./app/analysis/iddaa-odds.ts"; export * from "./app/analysis/recommendations.ts"; export * from "./app/analysis/recommendation-data.ts"; export * from "./app/analysis/model.ts";`},bundle:true,platform:"node",format:"esm",write:false});
const {iddaaEvents,parseIddaaMarkets,quoteMinimumSelections,quoteFor,recommendations,goalForecast,readRecommendationOdds}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-15T12:00Z");
const event=(mbc=2,markets=[])=>({i:123456,sid:1,hn:"Team A",an:"Team B",d:1794765600,mbc,m:markets});
const market=(extra={})=>({t:1,st:1,s:1,o:[{n:"1",odd:2.1},{n:"0",odd:3.2},{n:"2",odd:4.1}],...extra});
const snapshot=(markets,minimumSelections=2)=>({status:"ready",mode:"prematch",fetchedAt:now,minimumSelections,markets});

test("wire event and market constraints are preserved separately, including a known requirement above product limit",()=>{
 const [e]=iddaaEvents({isSuccess:true,data:{events:[event(4,[market({mbc:3})])]}});
 const parsed=parseIddaaMarkets(e,"prematch",null);
 assert.equal(e.mbc,4);assert.equal(parsed[0].mbc,3);
 assert.equal(quoteMinimumSelections(snapshot(parsed,e.mbc),"home"),4);
});

test("a market constraint may raise but never lower the conservative event requirement",()=>{
 const higher=parseIddaaMarkets(event(1,[market({mbc:3})]),"prematch",null);
 assert.equal(quoteMinimumSelections(snapshot(higher,1),"home"),3);
 const lower=parseIddaaMarkets(event(3,[market({mbc:1})]),"prematch",null);
 assert.equal(quoteMinimumSelections(snapshot(lower,3),"home"),3);
 const missing=parseIddaaMarkets(event(2,[market()]),"prematch",null);
 assert.equal(missing[0].mbc,undefined);assert.equal(quoteMinimumSelections(snapshot(missing),"home"),2);
});

test("explicit invalid market constraints cannot fall back to a valid event value",()=>{
 for(const invalid of [null,0,-1,1.5,"2",NaN,Infinity,{},[]]){
  const parsed=parseIddaaMarkets(event(1,[market({mbc:invalid})]),"prematch",null);
  assert.equal(parsed[0].mbc,null);
  assert.equal(quoteMinimumSelections(snapshot(parsed,1),"home"),null);
  // The displayed source price can remain visible; automatic coupon eligibility
  // must independently require the non-null effective source count.
  assert.equal(quoteFor(snapshot(parsed,1),"home",now),2.1);
 }
});

test("unknown event constraints and unverified statuses remain unknown despite a known market value",()=>{
 const parsed=parseIddaaMarkets(event(2,[market({mbc:1})]),"prematch",null);
 assert.equal(quoteMinimumSelections(snapshot(parsed,null),"home"),null);
 assert.equal(quoteMinimumSelections({...snapshot(parsed),minimumSelections:undefined},"home"),null);
 assert.equal(quoteMinimumSelections(snapshot(parsed),"nonexistent"),null);
 const raw=market({mbc:1});delete raw.s;
 const unknownStatus=parseIddaaMarkets(event(2,[raw]),"prematch",null);
 assert.equal(quoteMinimumSelections(snapshot(unknownStatus),"home"),null);
});

test("duplicate quote listings retain the highest source requirement, and one malformed listing blocks automatic eligibility",()=>{
 const parsed=parseIddaaMarkets(event(1,[market({mbc:1}),market({mbc:3})]),"prematch",null);
 assert.equal(quoteFor(snapshot(parsed,1),"home",now),2.1);
 assert.equal(quoteMinimumSelections(snapshot(parsed,1),"home"),3);
 const conflicting=parseIddaaMarkets(event(1,[market({mbc:1}),market({mbc:"bad"})]),"prematch",null);
 assert.equal(quoteMinimumSelections(snapshot(conflicting,1),"home"),null);
});

test("per-market constraints reach actual recommendations instead of being overwritten by the event minimum",()=>{
 const f={...goalForecast(1.8,.9),status:"upcoming",fixture:{id:"target",home:"Team A",away:"Team B",kickoff:new Date(now+3600000).toISOString(),score:null},homeForm:{last:[],gf:0,ga:0},awayForm:{last:[],gf:0,ga:0},leagueSample:50,homeSample:10,awaySample:10};
 const parsed=parseIddaaMarkets(event(1,[market({mbc:3})]),"prematch",null);
 assert.equal(recommendations(f,snapshot(parsed,1),now,true).find(row=>row.market==="home").minimumSelections,3);
 const invalid=parseIddaaMarkets(event(1,[market({mbc:"bad"})]),"prematch",null);
 assert.equal(recommendations(f,snapshot(invalid,1),now,true).find(row=>row.market==="home").minimumSelections,null);
});

test("a known minimum above three survives the client boundary rather than becoming an unknown constraint",async t=>{
 t.mock.method(Date,"now",()=>now);
 const parsed=parseIddaaMarkets(event(4,[market()]),"prematch",null);
 t.mock.method(globalThis,"fetch",async()=>Response.json({...snapshot(parsed,4),eventId:123,event:{id:123,home:"Team A",away:"Team B",kickoff:new Date(now+3600000).toISOString()}}));
 const value=await readRecommendationOdds({fixture:{home:"Team A",away:"Team B",kickoff:new Date(now+3600000).toISOString()}},new AbortController().signal);
 assert.equal(value.minimumSelections,4);
});
