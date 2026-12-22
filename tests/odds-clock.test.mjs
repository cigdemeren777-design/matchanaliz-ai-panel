import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from "./app/analysis/iddaa-odds.ts";
 export * from "./lib/iddaa-source.ts";
 export * from "./app/analysis/recommendation-data.ts";
 export {GET} from "./app/api/iddaa-odds/route.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {anchorOddsSnapshot,observationAge,quoteFor,readRecommendationOdds,iddaaEvents,readIddaaOdds,parseIddaaMarkets,GET}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const server=Date.parse("2026-11-15T12:00:00Z");
const snapshot=(fetchedAt=server)=>({status:"ready",mode:"prematch",serverNow:server,fetchedAt,minimumSelections:1,eventId:123,event:{id:123,home:"Team A",away:"Team B",kickoff:"2026-11-15T18:00:00Z"},markets:[{outcomes:[{marketId:"home",odd:2}]}]});
const fixture={home:"Team A",away:"Team B",kickoff:"2026-11-15T18:00:00Z"};

test("odds age stays in the server clock domain and includes cache, request and elapsed age",()=>{
 const anchored=anchorOddsSnapshot(snapshot(server-20_000),100,1600);
 assert.equal(anchored.fetchedAt,server-20_000);
 for(const deviceNow of [server-10_000,server+10_000,server-86_400_000]){
  assert.equal(observationAge(anchored.fetchedAt,deviceNow,anchored.clock,1600),21_500);
  assert.equal(observationAge(anchored.fetchedAt,deviceNow,anchored.clock,4600),24_500);
  assert.equal(observationAge(anchored.fetchedAt,deviceNow,anchored.clock,41600),61_500);
 }
 assert.equal(observationAge(anchored.fetchedAt,server,anchored.clock,1500),null);
 assert.equal(observationAge(NaN,server),null);
 assert.equal(observationAge(server+10_000,server),null);
});

test("fresh anchors survive device wall-clock skew but stale and future source timestamps cannot become quotes",()=>{
 const received=performance.now(),fresh=anchorOddsSnapshot(snapshot(),received,received);
 assert.equal(quoteFor(fresh,"home",server-10_000),2);
 assert.equal(quoteFor(fresh,"home",server+10_000),2);
 const old=anchorOddsSnapshot(snapshot(server-59_500),received-1000,received);
 assert.equal(quoteFor(old,"home",server-10_000),null);
 assert.throws(()=>anchorOddsSnapshot(snapshot(server+10_000),received,received),/zaman bilgisi/);
 assert.throws(()=>anchorOddsSnapshot({...snapshot(),serverNow:NaN},received,received),/zaman bilgisi/);
});

test("a sleeping monotonic clock cannot rejuvenate stale prices, and backward wall changes retain monotonic age",()=>{
 const clock={receivedMonotonic:100,receivedWallTime:server-10_000,ageAtReceipt:500};
 assert.equal(observationAge(server,server-10_000,clock,100),500);
 assert.equal(observationAge(server,server-10_000+60_000,clock,100),60_500);
 assert.equal(observationAge(server,server-20_000,clock,60_100),60_500);
});

test("HTTP odds normalization tolerates ten-second clock skew, preserves source date and marks absent MBC unknown",async t=>{
 let body=snapshot();
 t.mock.method(globalThis,"fetch",async()=>Response.json(body));
 t.mock.method(Date,"now",()=>server-10_000);
 const value=await readRecommendationOdds({fixture},new AbortController().signal);
 assert.equal(value.fetchedAt,server);assert.equal(value.minimumSelections,1);assert.equal(quoteFor(value,"home",server-10_000),2);
 body={...snapshot(),minimumSelections:undefined};
 assert.equal((await readRecommendationOdds({fixture},new AbortController().signal)).minimumSelections,null);
 body=snapshot(server-60_001);
 await assert.rejects(readRecommendationOdds({fixture},new AbortController().signal),/doğrulanamadı/);
 t.mock.method(Date,"now",()=>server+10_000);body=snapshot();
 assert.equal((await readRecommendationOdds({fixture},new AbortController().signal)).fetchedAt,server);
});

const market=(s=1)=>({t:1,st:1,s,o:[{n:"1",odd:2,wodd:1.95},{n:"0",odd:3},{n:"2",odd:4}]});
const event=(mbc=2)=>({i:123456,sid:1,hn:fixture.home,an:fixture.away,d:Date.parse(fixture.kickoff)/1000,mbc,m:[market()]});
test("source MBC survives bulletin/detail parsing conservatively; missing and malformed values remain unknown",async()=>{
 const read=async url=>Response.json(String(url).includes("/events?")?{isSuccess:true,data:{events:[event(2)]}}:String(url).includes("get_market_config")?{data:{m:{}}}:{isSuccess:true,data:event(3)});
 const value=await readIddaaOdds(fixture.home,fixture.away,Date.parse(fixture.kickoff),server,read);
 assert.equal(value.minimumSelections,3);
 const parsed=iddaaEvents({isSuccess:true,data:{events:[event(1),event(null),{...event(),mbc:"2"},{...event(),mbc:undefined}]}});
 assert.deepEqual(parsed.map(row=>row.mbc),[1,null,null,undefined]);
});

test("explicit non-open source status is excluded and absent status is not a verified quote; odd is not silently replaced by wodd",()=>{
 assert.equal(parseIddaaMarkets({...event(),m:[market(0)]},"prematch",null).length,0);
 const raw=market();delete raw.s;
 const missing=parseIddaaMarkets({...event(),m:[raw]},"prematch",null);
 assert.equal(missing[0].statusVerified,false);
 assert.equal(quoteFor({...snapshot(),markets:missing},"home",server),null);
 const verified=parseIddaaMarkets(event(),"prematch",null);
 assert.equal(verified[0].statusVerified,true);assert.equal(verified[0].outcomes[0].odd,2);
 const closedOutcome=market();closedOutcome.o[0].s=0;
 assert.equal(parseIddaaMarkets({...event(),m:[closedOutcome]},"prematch",null)[0].outcomes.some(row=>row.marketId==="home"),false);
});

test("the odds API stamps response server time independently of old cached price time",async t=>{
 t.mock.method(Date,"now",()=>server);
 t.mock.method(globalThis,"fetch",async url=>Response.json(String(url).includes("/events?")?{isSuccess:true,data:{events:[event()]}}:String(url).includes("get_market_config")?{data:{m:{}}}:{isSuccess:true,data:event()}));
 const response=await GET(new Request("https://test/api/iddaa-odds?"+new URLSearchParams(fixture)));
 const value=await response.json();assert.equal(value.serverNow,server);assert.equal(value.minimumSelections,2);
});

test("a provider response crossing actual kickoff cannot return usable pre-match prices",async t=>{
 const kickoff=Date.parse(fixture.kickoff);let time=kickoff-1000;
 t.mock.method(Date,"now",()=>time);
 t.mock.method(globalThis,"fetch",async url=>{
  time=kickoff+1000;
  return Response.json(String(url).includes("/events?")?{isSuccess:true,data:{events:[event()]}}:String(url).includes("get_market_config")?{data:{m:{}}}:{isSuccess:true,data:event()});
 });
 const response=await GET(new Request("https://test/api/iddaa-odds?"+new URLSearchParams(fixture)));
 const value=await response.json();assert.equal(response.status,503);assert.equal(value.mode,"live");assert.equal(value.markets.length,0);
});
