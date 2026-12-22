import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from "./app/analysis/recommendations.ts";
 export * from "./app/analysis/model.ts";
 export * from "./app/analysis/coupon.ts";
 export * from "./app/analysis/tracking.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {recommendations,matchRecommendations,generateCoupons,validateGeneratedCoupon,todayUpcoming,turkeyDay,goalForecast,eventProbability,couponEstimate,decimalOdds,trackingInput,recommendationPolicy,recommendationShortlists,inGenerationScope,recommendationEvidence,recommendationLabel}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-15T12:00:00Z");
const forecast=(id="a",kickoff="2026-11-15T18:00:00Z")=>{
 const home=id==="a"?"Team A":"Team A "+id,away=id==="a"?"Team B":"Team B "+id;
 const last=(team,atHome)=>Array.from({length:5},(_,i)=>({id:team+"past"+i,home:atHome?team:"Other",away:atHome?"Other":team,kickoff:new Date(now-(i+1)*86400000).toISOString(),score:[2,1]}));
 return {...goalForecast(1.8,.9,undefined,-.08),fixture:{id,home,away,kickoff,score:null},status:"upcoming",homeForm:{last:last(home,true),gf:10,ga:5},awayForm:{last:last(away,false),gf:5,ga:10},leagueSample:50,homeSample:10,awaySample:10};
};
const selection=(id,market,p,odd,observedAt=now)=>({forecast:forecast(id),market,p,odd,observedAt,family:"test",reasons:[]});
const compare=(a,b)=>b.p-a.p||a.selections.length-b.selections.length||a.odd-b.odd||a.key.localeCompare(b.key);
function brute(rows){
 const out=[];
 function visit(start,chosen){
   const valid=validateGeneratedCoupon(chosen,now);if(valid)out.push(valid);
   if(chosen.length===3)return;
   for(let i=start;i<rows.length;i++)if(!chosen.some(row=>row.forecast.fixture.id===rows[i].forecast.fixture.id))visit(i+1,[...chosen,rows[i]]);
 }
 visit(0,[]);return out.sort(compare).slice(0,3);
}

test("match alternatives use independent market families and verified prices without requiring them",()=>{
 const f=forecast(),rows=recommendations(f,null,now),top=matchRecommendations(rows);
 assert.equal(top.length,3);assert.equal(new Set(top.map(row=>row.family)).size,3);
 top.forEach(row=>{assert.equal(row.p,eventProbability(f,[row.market]));assert.equal(row.odd,null);assert.ok(row.reasons[0].includes("son 5 maç"));});
 assert.equal(recommendations(f,null,now,true).length,0);
 const snapshot={status:"ready",mode:"prematch",fetchedAt:now,markets:[{outcomes:[{marketId:"home",odd:1.8}]}]};
 assert.equal(recommendations(f,snapshot,now,true)[0].odd,1.8);
 const priced=matchRecommendations(recommendations(f,snapshot,now),true);
 assert.equal(priced[0].market,"home");
 assert.equal(priced[0].odd,1.8);
 assert.equal(new Set(priced.map(row=>row.family)).size,3);
 assert.equal(recommendations(f,snapshot,now+60001,true).length,0);
 assert.equal(recommendations({...f,status:"live"},snapshot,now).length,0);
 assert.equal(recommendations(f,snapshot,Date.parse(f.fixture.kickoff)).length,0);
});

test("optimizer matches exhaustive enumeration for randomized prices and probabilities",async()=>{
 let seed=17;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
 for(let iteration=0;iteration<25;iteration++){
  const rows=Array.from({length:24},(_,i)=>selection(String(i%6),["home","1x","over-2.5","under-2.5"][Math.floor(i/6)],.35+random()*.64,1.01+random()*3));
  const expected=brute(rows),actual=await generateCoupons(rows,now);
  assert.deepEqual(actual.map(row=>row.key),expected.map(row=>row.key));
  actual.forEach((coupon,i)=>{assert.ok(Math.abs(coupon.p-expected[i].p)<1e-12);assert.ok(coupon.odd>=2);assert.ok(coupon.selections.length<=3);});
 }
});

test("single matches, exact 2.00, ties and repeated fixture exclusions are deterministic",async()=>{
 const rows=[selection("a","home",.8,1.25),selection("b","home",.75,1.6),selection("c","home",.6,2),selection("a","1x",.95,1.1)];
 const coupons=await generateCoupons(rows,now);
 assert.deepEqual(coupons.map(row=>row.key),brute(rows).map(row=>row.key));
 assert.ok(coupons.some(row=>row.selections.length===1));
 assert.ok(coupons.some(row=>row.odd===2));
 assert.deepEqual((await generateCoupons([...rows].reverse(),now)).map(row=>row.key),coupons.map(row=>row.key));
 assert.equal(validateGeneratedCoupon([rows[0],rows[3]],now),null);
 assert.equal((await generateCoupons([selection("a","home",.9,1.2)],now)).length,0);
 const tied=["a","b","c","d"].map(id=>selection(id,"home",.8,2));
 assert.deepEqual((await generateCoupons(tied,now)).map(row=>row.key),brute(tied).map(row=>row.key));
});

test("expired, future-dated, invalid prices and ended matches are not daily coupons",async()=>{
 const invalid=[selection("a","home",.8,null),selection("b","home",.8,2,now-60001),selection("c","home",.8,2,now+2000),selection("d","home",NaN,2),selection("e","home",.8,Infinity)];
 assert.equal((await generateCoupons(invalid,now)).length,0);
 assert.equal(validateGeneratedCoupon([selection("a","home",.8,2)],now+60001),null);
 assert.equal(todayUpcoming(forecast("a","2026-11-16T18:00:00Z"),now),false);
 assert.equal(todayUpcoming(forecast("a","2026-11-15T11:00:00Z"),now),false);
 assert.equal(turkeyDay(Date.parse("2026-11-15T21:00Z")),"2026-11-16");
 assert.equal(turkeyDay(NaN),"");
 const abort=new AbortController();abort.abort();await assert.rejects(generateCoupons([selection("a","home",.8,2)],now,abort.signal));
});

test("three imported forecasts compute as a complete coupon and tracking accepts three distinct matches",()=>{
 const forecasts=[forecast("a"),forecast("b"),forecast("c")],legs=forecasts.map(f=>({fixtureId:f.fixture.id,market:"1x"}));
 const estimate=couponEstimate(legs,forecasts);
 assert.equal(estimate.matches.length,3);
 assert.ok(Math.abs(estimate.p-forecasts.reduce((n,f)=>n*eventProbability(f,["1x"]),1))<1e-12);
 const matches=forecasts.map(f=>({fixtureId:f.fixture.id,leagueId:"en",season:2026,markets:["1x"]}));
 assert.equal(trackingInput.safeParse({matches}).success,true);
 assert.equal(trackingInput.safeParse({matches:[...matches,{...matches[0],fixtureId:"d"}]}).success,false);
 assert.equal(trackingInput.safeParse({matches:[matches[0],matches[0]]}).success,false);
 assert.ok(decimalOdds("2.3456789123")>2);assert.equal(decimalOdds("NaN"),null);
});

test("central lines remove broad under bias without changing base probabilities or forcing either direction",()=>{
 const f=forecast();const rows=recommendations(f,null,now);
 assert.equal(rows.some(row=>row.market==="under-4.5"||row.market==="under-8.5"||row.market==="over-0.5"),false);
 assert.ok(rows.some(row=>row.market==="over-2.5"));assert.ok(rows.some(row=>row.market==="under-2.5"));
 assert.equal(rows.find(row=>row.market==="over-2.5").p,eventProbability(f,["over-2.5"]));
 const high={...forecast("high"),...goalForecast(2.5,1.6)},low={...forecast("low"),...goalForecast(.7,.6)};
 const shortlists=recommendationShortlists([...recommendations(high,null,now),...recommendations(low,null,now)]);
 assert.deepEqual(shortlists.over.map(row=>row.forecast.fixture.id),["high"]);
 assert.deepEqual(shortlists.under.map(row=>row.forecast.fixture.id),["low"]);
 assert.ok(shortlists.over[0].market==="over-2.5");assert.ok(shortlists.under[0].market==="under-2.5");
 assert.equal(recommendationShortlists([selection("weak","over-2.5",.59,null)]).over.length,0);
});

test("manual scope accepts only selected future fixtures and never adds a same-day outsider",async()=>{
 const f=forecast("future","2026-11-18T18:00:00Z");
 const future={...selection("future","home",.8,2),forecast:f};
 const outsider=selection("outsider","home",.9,2);
 const scope={mode:"manual",fixtureIds:["future"]};
 assert.equal(inGenerationScope(f,now,scope),true);assert.equal(todayUpcoming(f,now),false);
 assert.equal(validateGeneratedCoupon([future],now),null);
 assert.ok(validateGeneratedCoupon([future],now,scope));
 assert.equal(validateGeneratedCoupon([outsider],now,scope),null);
 const coupons=await generateCoupons([future,outsider],now,undefined,scope);
 assert.deepEqual(coupons.map(row=>row.key),["future:home"]);
 assert.equal((await generateCoupons([future],now,undefined,{mode:"manual"})).length,0);
});

test("risk policy rejects weak legs, low joint chance, excessive odds and contradictory duplicate listings",async()=>{
 assert.equal(recommendationPolicy.minimumLegProbability,.6);
 assert.equal(validateGeneratedCoupon([selection("weak","home",.599,2)],now),null);
 assert.equal(validateGeneratedCoupon([selection("high","home",.8,3.01)],now),null);
 const lowJoint=[selection("a","home",.6,1.3),selection("b","home",.6,1.3),selection("c","home",.6,1.3)];
 assert.equal(validateGeneratedCoupon(lowJoint,now),null);
 assert.equal(validateGeneratedCoupon([selection("cards","count:cards:over:4.5",.8,2)],now),null);
 const conflict=[selection("same","home",.8,2),selection("same","home",.8,2.1)];
 assert.equal((await generateCoupons(conflict,now)).length,0);
 assert.equal((await generateCoupons([conflict[0],conflict[0]],now)).length,1);
 assert.equal(recommendationLabel("count:cornersFirstHalf:over:4.5"),"İlk yarı korneri 4,5 Üst");
});

test("last-five evidence keeps missing halves/shots apart from zeros and excludes future data",()=>{
 const f=forecast();
 const rows=Array.from({length:6},(_,i)=>({id:"past"+i,home:i%2?"Other":"Team A",away:i%2?"Team A":"Other",kickoff:new Date(now-(i+1)*86400000).toISOString(),score:i%2?[1,0]:[2,1],halfScore:i===0?[0,0]:undefined,shots:i===0?[0,0]:undefined}));
 rows[0].counts={home_corners:"0",away_corners:"0",home_corners_1h:"0",away_corners_1h:"0"};
 const future={...rows[0],id:"future",kickoff:"2026-11-16T18:00:00Z",score:[20,20]};
 f.homeForm={...f.homeForm,last:[future,...rows]};
 f.feed={fixtures:[...rows,future],source:{name:"Test source"}};
 const e=recommendationEvidence(f,"over-2.5",now);
 assert.equal(e.teams[0].sample,5);assert.equal(e.teams[0].records.some(row=>row.id==="future"),false);
 assert.equal(e.teams[0].halfSample,1);assert.equal(e.teams[0].halfGoals,0);
 assert.equal(e.teams[0].shotsSample,1);assert.equal(e.teams[0].shotsFor,0);
 assert.deepEqual(e.teams[0].records[0].shotsOnTarget,[0,0]);assert.equal(e.teams[0].records[1].shotsOnTarget,null);
 assert.ok(e.support.some(text=>text.includes("aynı seçim")));assert.ok(e.contrary.some(text=>text.includes("gerçekleşmedi")));
 assert.ok(e.scope.includes("bağlı lig"));
 assert.equal(e.teams[0].records.at(-1).opponentPpg,null);
 const corners=recommendationEvidence(f,"count:cornersFirstHalf:over:4.5",now);
 assert.deepEqual(corners.teams[0].records[0].cornersFirstHalf,[0,0]);assert.equal(corners.teams[0].records[1].cornersFirstHalf,null);
 assert.ok(corners.support.some(text=>text.includes("0/1")));assert.ok(corners.contrary.some(text=>text.includes("verisi eksik")));
});
