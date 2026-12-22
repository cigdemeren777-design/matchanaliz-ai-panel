import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`export * from './app/analysis/recommendation-explorer';export {goalForecast} from './app/analysis/model';export {validateGeneratedCoupon} from './app/analysis/recommendations';`},bundle:true,platform:"node",format:"esm",write:false});
const {higherOddsAlternatives,exploreCoupons,validateExploratoryCoupon,goalForecast,validateGeneratedCoupon}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-16T10:00:00Z"),scope={mode:"today"};
function selection(id,p=.8,odd=2,market="home"){
  const home="Home "+id,away="Away "+id,last=(team,atHome)=>Array.from({length:5},(_,i)=>({id:team+i,kickoff:new Date(now-(i+1)*86400000).toISOString(),home:atHome?team:"Other",away:atHome?"Other":team,score:[2,1]}));
  return {forecast:{...goalForecast(1.5,1),fixture:{id,home,away,kickoff:"2026-11-16T18:00:00Z",score:null},status:"upcoming",homeForm:{last:last(home,true)},awayForm:{last:last(away,false)},leagueSample:50,homeSample:10,awaySample:10},market,p,odd,observedAt:now,minimumSelections:1,family:"test",reasons:[]};
}
test("higher-price alternatives retain genuine prices and rank probability rather than price alone",()=>{
  const rows=[selection("a",.8,1.1),selection("a",.7,1.6,"1x"),selection("a",.4,4,"over-2.5"),selection("a",.5,null,"btts")];
  const actual=higherOddsAlternatives(rows,now);assert.deepEqual(actual.map(row=>row.market),["1x","over-2.5"]);assert.deepEqual(actual.map(row=>row.p),[.7,.4]);
  assert.deepEqual(higherOddsAlternatives(rows,now,{minimumOdd:3}).map(row=>row.market),["over-2.5"]);
  assert.deepEqual(higherOddsAlternatives(rows,now,{excludeMarkets:["1x"]}).map(row=>row.market),["over-2.5"]);
});
test("exploration leaves legacy three-match/3.00 policy unchanged while allowing larger coupons",async()=>{
  const rows=Array.from({length:4},(_,i)=>selection(String(i),.8,2));
  assert.equal(validateGeneratedCoupon(rows,now),null);
  const options={minimumOdds:2,maxMatches:null,limit:50};
  assert.ok(validateExploratoryCoupon(rows,now,scope,options));
  const result=await exploreCoupons(rows,now,options);assert.ok(result.coupons.some(c=>c.selections.length===4&&c.odd===16));assert.ok(result.coupons.length>3);
  const limited=await exploreCoupons(rows,now,{...options,maxMatches:2});assert.ok(limited.coupons.every(c=>c.selections.length<=2));
});
test("MBS can require more than three matches without adding an unpriced or weak leg",async()=>{
  const rows=Array.from({length:4},(_,i)=>({...selection(String(i),.8,1.3),minimumSelections:4}));
  const result=await exploreCoupons(rows,now,{minimumOdds:2});assert.equal(result.coupons.length,1);assert.equal(result.coupons[0].selections.length,4);
  assert.equal((await exploreCoupons(rows.slice(0,3),now,{minimumOdds:2})).coupons.length,0);
});
test("pagination has no global three-result cap and returns stable nonoverlapping pages",async()=>{
  const rows=Array.from({length:6},(_,i)=>selection(String(i),.8,3));
  const first=await exploreCoupons(rows,now,{minimumOdds:2,limit:10});
  const second=await exploreCoupons(rows,now,{minimumOdds:2,limit:10,offset:10});assert.equal(first.coupons.length,10);assert.equal(first.hasMore,true);assert.equal(second.coupons.length,10);
  assert.ok(second.coupons.every(c=>!first.coupons.some(f=>f.key===c.key)));
  assert.deepEqual((await exploreCoupons([...rows].reverse(),now,{minimumOdds:2,limit:10})).coupons.map(c=>c.key),first.coupons.map(c=>c.key));
});
test("optional total price bounds and probability thresholds are validated at transfer",()=>{
  const row=selection("a",.4,4);
  assert.ok(validateExploratoryCoupon([row],now,scope,{minimumOdds:3}));
  assert.equal(validateExploratoryCoupon([row],now,scope,{minimumOdds:3,maximumOdds:3.99}),null);
  assert.equal(validateExploratoryCoupon([row],now,scope,{minimumOdds:3,minimumLegProbability:.5}),null);
  assert.equal(validateExploratoryCoupon([row],now,scope,{minimumOdds:3,minimumCouponProbability:.5}),null);
  assert.throws(()=>validateExploratoryCoupon([row],now,scope,{minimumOdds:3,maximumOdds:2}),/ayar/);
});
test("unknown MBS, stale prices, absent quotes, insufficient history and excessive market disagreement stay excluded",async()=>{
  const base=selection("a");
  for(const row of [{...base,minimumSelections:null},{...base,minimumSelections:undefined},{...base,odd:null},{...base,odd:Infinity},{...base,p:NaN},{...base,observedAt:now-60001},{...base,observedAt:now+5000},{...base,marketReference:.1},{...base,forecast:{...base.forecast,homeForm:{last:[]}}}]){
    assert.equal(validateExploratoryCoupon([row],now,scope,{minimumOdds:2}),null);assert.equal((await exploreCoupons([row],now,{minimumOdds:2})).coupons.length,0);
  }
});
test("physical fixture aliases cannot create duplicates or conflicting quote choices",async()=>{
  const row=selection("a"),alias={...row,forecast:{...row.forecast,fixture:{...row.forecast.fixture,id:"another-source"}}};
  assert.equal(validateExploratoryCoupon([row,alias],now,scope,{minimumOdds:2}),null);
  assert.equal((await exploreCoupons([row,alias],now,{minimumOdds:2})).coupons.length,1);
  assert.equal((await exploreCoupons([row,{...alias,odd:2.1}],now,{minimumOdds:2})).coupons.length,0);
});
test("manual scope excludes outsiders and an aborted exploratory search terminates",async()=>{
  const row=selection("a"),other=selection("b");
  const result=await exploreCoupons([row,other],now,{minimumOdds:2},undefined,{mode:"manual",fixtureIds:["a"]});assert.deepEqual(result.coupons.map(c=>c.key),["a:home"]);
  const abort=new AbortController();abort.abort();await assert.rejects(exploreCoupons([row],now,{minimumOdds:2},abort.signal));
  assert.equal(validateExploratoryCoupon([row],Date.parse(row.forecast.fixture.kickoff),scope,{minimumOdds:2}),null);
});
test("large finite decimal products do not fail merely because BigInt numerator and denominator exceed Number",()=>{
  const rows=Array.from({length:180},(_,i)=>selection(String(i),.99,1.1));
  const result=validateExploratoryCoupon(rows,now,scope,{minimumOdds:2});assert.ok(result);assert.ok(Number.isFinite(result.odd));assert.ok(Math.abs(result.odd/1.1**180-1)<1e-12);
});
test("pruned search reports its finite beam instead of claiming global optimality",async()=>{
  const rows=Array.from({length:10},(_,i)=>[selection(String(i),.8,1.5,"home"),selection(String(i),.7,2.5,"over-2.5"),selection(String(i),.6,3,"btts")]).flat();
  const result=await exploreCoupons(rows,now,{minimumOdds:3,limit:10});assert.equal(result.searchLimited,true);assert.ok(result.examined>0);assert.equal(result.eligibleFixtures,10);
});
