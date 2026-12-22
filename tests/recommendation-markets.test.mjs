import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from "./app/analysis/recommendation-data.ts";
 export * from "./app/analysis/recommendations.ts";
 export * from "./app/analysis/recommendation-corners.ts";
 export * from "./app/analysis/coupon-markets.ts";
 export * from "./app/analysis/coupon.ts";
 export * from "./app/analysis/model.ts";
 export * from "./app/analysis/fixtures.ts";
 export * from "./app/analysis/iddaa-odds.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {scanRecommendations,refreshGeneratedCoupon,calculateForecast,recommendations,validateGeneratedCoupon,leagues,cornerRecommendations,couponEstimate,
 couponSelectionLabel,hasUnsupportedCornerCombination,quoteFor}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-15T12:00:00Z");
const fixture=(id="target",kickoff="2026-11-16T18:00:00Z")=>({id,home:"Arsenal",away:"Chelsea",kickoff,score:null});
const history=Array.from({length:40},(_,i)=>({id:"history"+i,home:"Arsenal",away:"Chelsea",kickoff:new Date(now-(i+1)*12*3_600_000).toISOString(),score:[2,1]}));
function candidate(id="target",kickoff){const f=fixture(id,kickoff);return {fixture:f,feed:{league:leagues.find(l=>l.id==="en"),season:2026,fixtures:[...history,f]}};}
const snapshot=(odd=2.1)=>({status:"ready",mode:"prematch",minimumSelections:1,fetchedAt:now,eventId:123,event:{id:123,home:"Arsenal",away:"Chelsea",kickoff:"2026-11-16T18:00:00Z"},markets:[{outcomes:[{marketId:"1x",odd}]}]});

test("manual scanner handles future allowed fixtures, keeps alternatives on price failure, and never adds unlisted matches",async t=>{
 t.mock.method(Date,"now",()=>now);
 let status=503,reads=0;
 t.mock.method(globalThis,"fetch",async()=>{reads++;return Response.json(status===200?snapshot():{status:"unavailable",markets:[]},{status});});
 const selected=candidate(),outside=candidate("outside");
 const scope={mode:"manual",fixtureIds:["target"]},signal=new AbortController().signal;
 const missing=await scanRecommendations([selected,outside],scope,signal);
 assert.equal(reads,1);assert.equal(missing.choices.length,0);
 assert.ok(missing.analyses[0].recommendations.length>0);assert.ok(missing.analyses[0].reason);
 assert.equal(missing.analyses[1].forecast,null);assert.ok(missing.analyses[0].unavailable.some(x=>x.includes("Kart")));
 status=200;const complete=await scanRecommendations([selected],scope,signal);
 assert.equal(complete.priced,1);assert.ok(complete.choices.every(row=>row.forecast.fixture.id==="target"));
 const today=await scanRecommendations([selected],{mode:"today"},signal);assert.equal(today.choices.length,0);
});

test("transfer rereads source, rejects rescheduled identities and closed scope, and permits only manual future matches",async t=>{
 t.mock.method(Date,"now",()=>now);t.mock.method(globalThis,"fetch",async()=>Response.json(snapshot()));
 const selected=candidate(),f=calculateForecast(selected,now).forecast,scope={mode:"manual",fixtureIds:["target"]};
 const row=recommendations(f,snapshot(),now,true).find(row=>row.market==="1x");assert.ok(row);
 const coupon=validateGeneratedCoupon([row],now,scope);assert.ok(coupon);
 const signal=new AbortController().signal;
 const refreshed=await refreshGeneratedCoupon(coupon,signal,scope,{readFeed:async()=>selected.feed});
 assert.equal(refreshed.selections[0].forecast.fixture.id,"target");
 await assert.rejects(refreshGeneratedCoupon(coupon,signal,{mode:"manual",fixtureIds:[]},{readFeed:async()=>{throw new Error("must not read");}}),/kapsam/);
 await assert.rejects(refreshGeneratedCoupon(coupon,signal,scope,{readFeed:async()=>({...selected.feed,fixtures:[...history,{...selected.fixture,kickoff:"2026-11-17T18:00:00Z"}]})}),/aynı tarih/);
 await assert.rejects(refreshGeneratedCoupon(coupon,signal,scope,{readFeed:async()=>{throw new Error("source unavailable");}}),/source unavailable/);
});

test("corner recommendations need the matching team distribution and current actual quote, never card or player proxies",()=>{
 const f=calculateForecast(candidate("target","2026-11-15T18:00:00Z"),now).forecast;
 const dist=Array(11).fill(0);dist[9]=.2;dist[10]=.8;
 f.setPieces={corners:{home:5,away:5,total:dist,homeDist:[1],awayDist:[1],sample:{league:40,home:10,away:10}},cornersFirstHalf:null,cards:null,redCard:null,sample:{league:40,home:10,away:10}};
 const id="count:corners:over:9.5",prices={...snapshot(),markets:[{outcomes:[{marketId:id,odd:2.1},{marketId:"count:cards:over:3.5",odd:2}]}]};
 const rows=cornerRecommendations(f,prices,now,true);assert.equal(rows.length,1);assert.equal(rows[0].p,.8);assert.equal(rows[0].odd,2.1);
 assert.ok(couponSelectionLabel(id).includes("korneri"));
 assert.equal(couponEstimate([{fixtureId:"target",market:id}],[f]).p,.8);
 assert.equal(couponEstimate([{fixtureId:"target",market:id},{fixtureId:"target",market:"home"}],[f]),null);
 assert.equal(hasUnsupportedCornerCombination([{fixtureId:"target",market:id},{fixtureId:"target",market:"home"}]),true);
 assert.equal(cornerRecommendations(f,{...prices,fetchedAt:now-60001},now,true).length,0);
 assert.equal(cornerRecommendations({...f,setPieces:{...f.setPieces,corners:null}},prices,now,true).length,0);
 assert.equal(cornerRecommendations({...f,setPieces:{...f.setPieces,corners:{...f.setPieces.corners,sample:{league:40,home:2,away:10}}}},prices,now,true).length,0);
 assert.equal(cornerRecommendations(f,prices,now,true).some(row=>row.market.includes("cards")),false);
 assert.equal(quoteFor({...prices,fetchedAt:NaN},id,now),null);
 assert.equal(quoteFor({...prices,markets:[{outcomes:[{marketId:id,odd:NaN}]}]},id,now),null);
});
