import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export {fixtureStatus,searchFixtures,sameTeam,teamKey,leagues} from './app/analysis/fixtures';
 export {goalForecast,eventProbability} from './app/analysis/model';
 export {couponEstimate,readCouponSelections,decimalOdds} from './app/analysis/coupon';
`},bundle:true,platform:"node",format:"esm",write:false});
const {fixtureStatus,searchFixtures,sameTeam,teamKey,leagues,goalForecast,eventProbability,couponEstimate,readCouponSelections,decimalOdds}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-16T08:00:00Z"),league=leagues.find(l=>l.id==="en");
const fixture=(id="a",kickoff="2026-11-20T18:00:00Z",home="Manchester City",away="Chelsea")=>({id,kickoff,home,away,score:null});
const forecast=f=>({...goalForecast(1.8,.9),fixture:f,status:"upcoming"});
const feed=fixtures=>({league,fixtures});

test("same physical fixture under different source IDs is one joint event in manual coupon estimates",()=>{
  const first=forecast(fixture()),alias=forecast(fixture("alias",undefined,"Man City"));
  const estimate=couponEstimate([{fixtureId:"a",market:"home"},{fixtureId:"alias",market:"over-2.5"}],[first,alias]);
  assert.equal(estimate.matches.length,1);assert.equal(estimate.p,eventProbability(first,["home","over-2.5"]));
  const contradiction=couponEstimate([{fixtureId:"a",market:"home"},{fixtureId:"alias",market:"away"}],[first,alias]);assert.equal(contradiction.p,0);
});
test("conflicting source model snapshots for one physical fixture abstain instead of choosing the first",()=>{
  const first=forecast(fixture()),different={...forecast(fixture("alias")),...goalForecast(.4,2.1)};
  const legs=[{fixtureId:"a",market:"home"},{fixtureId:"alias",market:"home"}];assert.equal(couponEstimate(legs,[first,different]),null);
  const later=forecast(fixture("later","2026-11-21T18:00:00Z"));assert.equal(couponEstimate([{fixtureId:"a",market:"home"},{fixtureId:"later",market:"home"}],[first,later]).matches.length,2);
});
test("repeated pairings and single-team searches require explicit selection rather than silently choosing the nearest",()=>{
  const rows=[fixture(),fixture("later","2026-12-01T18:00:00Z")];
  assert.equal(searchFixtures("Man City Chelsea",[feed(rows)],now).auto,null);
  assert.equal(searchFixtures("Man City",[feed([fixture(),fixture("other","2026-11-22T18:00:00Z","Man City","Arsenal")])],now).auto,null);
});
test("an explicit Istanbul calendar date resolves the intended fixture and rejects a malformed date",()=>{
  const rows=[fixture(),fixture("later","2026-12-01T22:30:00Z")];
  for(const query of ["Man City Chelsea 2026-12-02","Man City Chelsea 02.12.2026"]){assert.equal(searchFixtures(query,[feed(rows)],now).auto?.fixture.id,"later");}
  assert.equal(searchFixtures("Man City Chelsea 2026-02-30",[feed(rows)],now).matches.length,0);
  assert.equal(searchFixtures("Man City Chelsea 2026-12-03",[feed(rows)],now).matches.length,0);
});
test("women, youth and reserve qualifiers cannot silently resolve to a men's first team fixture",()=>{
  const men=fixture("men",undefined,"Arsenal","Chelsea");
  for(const query of ["Arsenal Women – Chelsea Women","Arsenal U19 – Chelsea U19","Arsenal II – Chelsea II","Arsenal B – Chelsea B"]){assert.equal(searchFixtures(query,[feed([men])],now).matches.length,0,query);}
  const women=fixture("women",undefined,"Arsenal Women","Chelsea Women"),youth=fixture("u19",undefined,"Arsenal U19","Chelsea U19"),reserve=fixture("b",undefined,"Arsenal B","Chelsea B");
  assert.equal(searchFixtures("Arsenal Women – Chelsea Women",[feed([men,women])],now).auto?.fixture.id,"women");
  assert.equal(searchFixtures("Arsenal U19 – Chelsea U19",[feed([men,youth])],now).auto?.fixture.id,"u19");
  assert.equal(searchFixtures("Arsenal B – Chelsea B",[feed([men,reserve])],now).auto?.fixture.id,"b");
});
test("invalid kickoff timestamps and invalid clocks never turn into upcoming fixtures",()=>{
  assert.equal(fixtureStatus({...fixture(),kickoff:"not-a-date"},now),"inconsistent");assert.equal(fixtureStatus(fixture(),NaN),"inconsistent");
  assert.equal(couponEstimate([{fixtureId:"a",market:"home"}],[forecast({...fixture(),kickoff:"not-a-date"})]),null);
});
test("unrecognized compact coupon headings cannot carry the previous match into another bet",()=>{
  const selected={fixture:fixture(),feed:feed([])};
  const parsed=readCouponSelections("Manchester City – Chelsea\nMS 1\nUnknown A–Unknown B\nMS 2",[selected]);
  assert.deepEqual(parsed.legs,[{fixtureId:"a",market:"home"},{fixtureId:"",market:"away"}]);
  assert.equal(couponEstimate(parsed.legs,[forecast(selected.fixture)]),null);
});
test("positive probabilities below the numeric range stay distinguishable from impossible joint events",()=>{
  const base=forecast(fixture()),rows=Array.from({length:300},(_,i)=>({...base,fixture:fixture(String(i),undefined,"Home "+i,"Away "+i)}));
  const estimate=couponEstimate(rows.map(f=>({fixtureId:f.fixture.id,market:"score-0-0"})),rows);
  assert.equal(estimate.p,0);assert.equal(estimate.underflow,true);assert.ok(Number.isFinite(estimate.logProbability));
  assert.ok(Math.abs(estimate.logProbability-300*Math.log(eventProbability(base,["score-0-0"])))<1e-8);
  const impossible=couponEstimate([{fixtureId:"a",market:"home"},{fixtureId:"a",market:"away"}],[base]);assert.equal(impossible.underflow,false);assert.equal(impossible.logProbability,-Infinity);
});
test("finite large generated prices remain analyzable in decimal and scientific notation without an arbitrary cap",()=>{
  const large=2**100,imported=String(Number(large.toFixed(10)));
  assert.equal(decimalOdds(imported),large);assert.equal(decimalOdds("10000000000000000"),1e16);assert.equal(decimalOdds("1,25e+30"),1.25e30);
  assert.equal(decimalOdds("1e308"),1e308);
  for(const value of ["Infinity","NaN","1e309","1e-999","1e1000","2e1e2","2+3","1", "9".repeat(401)])assert.equal(decimalOdds(value),null,value);
});


test("official Feyenoord short name resolves the KNVB cup tie without changing team identity",()=>{
  const tie=fixture("knvb-gvvv-feyenoord","2026-12-16T17:45:00Z","GVVV","Feyenoord Rotterdam");
  const knvb={league:leagues.find(l=>l.slug==="NED_CUP_knvb-beker"),fixtures:[tie]};
  const observed=Date.parse("2026-12-16T06:11:00Z");
  for(const name of ["Feyenoord","Feyenoord Rotterdam"]){
    assert.equal(searchFixtures("16.12.2026 GVVV - "+name,[knvb],observed).auto?.fixture,tie);
  }
  for(const q of ["17.12.2026 GVVV - Feyenoord","GVVV - Feyenoord Women","GVVV - Feyenoord U19","GVVV - Feyenoord II"]){
    assert.equal(searchFixtures(q,[knvb],observed).matches.length,0,q);
  }
  assert.equal(sameTeam("Feyenoord","Feyenoord Rotterdam"),false);
  assert.equal(teamKey("Feyenoord Rotterdam"),"feyenoord rotterdam");
});
