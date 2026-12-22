import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from "./app/analysis/recommendation-data.ts";
 export * from "./app/analysis/recommendations.ts";
 export * from "./app/analysis/model.ts";
 export * from "./app/analysis/fixtures.ts";
 export {validateExploratoryCoupon} from "./app/analysis/recommendation-explorer.ts";
 export {couponEstimate} from "./app/analysis/coupon.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {refreshGeneratedCoupon,readRecommendationOdds,calculateForecast,recommendations,validateGeneratedCoupon,validateExploratoryCoupon,couponEstimate,leagues}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-15T12:00:00Z");
const fixture={id:"target",home:"Arsenal",away:"Chelsea",kickoff:"2026-11-15T18:00:00Z",score:null};
const history=Array.from({length:40},(_,i)=>({id:"history"+i,home:"Arsenal",away:"Chelsea",kickoff:new Date(now-(i+1)*12*3_600_000).toISOString(),score:[2,1]}));
const feed={league:leagues.find(l=>l.id==="en"),season:2026,fixtures:[...history,fixture]};

test("transfer refreshes prices, recomputes the model and rejects suspended, stale, missing and below-two quotes",async t=>{
 t.mock.method(Date,"now",()=>now);
 const forecast=calculateForecast({fixture,feed},now).forecast;assert.ok(forecast);
 let odd=2.1,status="ready",fetchedAt=now;
 t.mock.method(globalThis,"fetch",async input=>{
  const url=new URL(String(input),"https://test");assert.equal(url.searchParams.get("home"),"Arsenal");assert.equal(url.searchParams.get("kickoff"),fixture.kickoff);
  return Response.json({status,mode:"prematch",minimumSelections:1,fetchedAt,eventId:123,event:{id:123,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff},markets:odd?[{outcomes:[{marketId:"1x",odd}]}]:[]});
 });
 const snapshot={status:"ready",mode:"prematch",fetchedAt:now,markets:[{outcomes:[{marketId:"1x",odd:2}]}]};
 const row=recommendations(forecast,snapshot,now,true)[0];
 const coupon=validateGeneratedCoupon([row],now);assert.ok(coupon);
 const signal=new AbortController().signal;
 let sourceReads=0;
 const deps={readFeed:async()=>{sourceReads++;return feed;}};
 const refresh=()=>refreshGeneratedCoupon(coupon,signal,undefined,deps);
 const updated=await refresh();
 assert.equal(sourceReads,1);
 assert.equal(updated.odd,2.1);assert.equal(updated.selections[0].observedAt,now);
 odd=1.99;await assert.rejects(refresh(),/2,00/);
 odd=0;await assert.rejects(refresh(),/doğrulanamadı/);
 odd=2;fetchedAt=now-60001;await assert.rejects(refresh(),/doğrulanamadı/);
 status="unavailable";await assert.rejects(readRecommendationOdds(forecast,signal),/oranı yok/);
 status="ready";fetchedAt=now;
 t.mock.method(Date,"now",()=>Date.parse(fixture.kickoff)+1);
 await assert.rejects(refresh(),/başladı/);
});

test("expanded six-match coupons refresh every source price and retain all legs for analysis",async t=>{
 t.mock.method(Date,"now",()=>now);
 const targets=Array.from({length:6},(_,i)=>({...fixture,id:"expanded"+i,home:"Home "+i,away:"Away "+i}));
 const past=targets.flatMap((target,j)=>Array.from({length:10},(_,i)=>({...target,id:`history-${j}-${i}`,kickoff:new Date(now-(i+1)*86400000).toISOString(),score:[2,1]})));
 const source={...feed,fixtures:[...past,...targets]};
 const forecasts=targets.map(fixture=>calculateForecast({fixture,feed:source},now).forecast);assert.ok(forecasts.every(Boolean));
 let liveOdd=2;
 t.mock.method(globalThis,"fetch",async input=>{
   const params=new URL(String(input),"https://test").searchParams,target=targets.find(row=>row.home===params.get("home"));assert.ok(target);
   return Response.json({status:"ready",mode:"prematch",minimumSelections:1,fetchedAt:now,eventId:123,event:{id:123,home:target.home,away:target.away,kickoff:target.kickoff},markets:[{outcomes:[{marketId:"1x",odd:liveOdd}]}]});
 });
 const rows=forecasts.map(f=>recommendations(f,{status:"ready",mode:"prematch",minimumSelections:1,fetchedAt:now,markets:[{outcomes:[{marketId:"1x",odd:2}]}]},now,true)[0]);
 const options={minimumOdds:40,minimumLegProbability:.01};
 const coupon=validateExploratoryCoupon(rows,now,{mode:"today"},options);assert.ok(coupon);
 const deps={readFeed:async()=>source,validate:(rows,time,scope)=>validateExploratoryCoupon(rows,time,scope,options)};
 const updated=await refreshGeneratedCoupon(coupon,new AbortController().signal,undefined,deps);
 assert.equal(updated.selections.length,6);assert.equal(updated.odd,64);
 const estimate=couponEstimate(updated.selections.map(row=>({fixtureId:row.forecast.fixture.id,market:row.market})),updated.selections.map(row=>row.forecast));assert.equal(estimate.matches.length,6);
 liveOdd=1.1;await assert.rejects(refreshGeneratedCoupon(coupon,new AbortController().signal,undefined,deps),/seçtiğin üretim koşullarını/);
});
