import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from "./app/analysis/recommendations.ts";
 export * from "./app/analysis/coupon-constraints.ts";
 export * from "./app/analysis/model.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {generateCoupons,validateGeneratedCoupon,couponHistoryReady,recommendations,physicalMatchKey,priceProduct,displayPrice,comparePrice,goalForecast}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-15T12:00:00Z");
const fixture=(id,home="Home "+id,away="Away "+id,kickoff="2026-11-15T18:00:00Z")=>({id,home,away,kickoff,score:null});
function forecast(id,home,away,kickoff){
 const f=fixture(id,home,away,kickoff);
 const last=team=>Array.from({length:5},(_,i)=>({id:team+"-past-"+i,home:team,away:"Opponent",kickoff:new Date(now-(i+1)*86400000).toISOString(),score:[2,1]}));
 return {...goalForecast(1.8,.9),fixture:f,status:"upcoming",homeForm:{last:last(f.home),gf:10,ga:5},awayForm:{last:last(f.away),gf:10,ga:5},leagueSample:50,homeSample:10,awaySample:10};
}
const pick=(id,odd,minimumSelections=1,p=.85)=>({forecast:forecast(id),market:"1x",family:"test",p,odd,minimumSelections,observedAt:now,reasons:[]});
const compare=(a,b)=>b.p-a.p||a.selections.length-b.selections.length||a.odd-b.odd||a.key.localeCompare(b.key);
function exhaustive(rows){
 const result=[];
 const visit=(start,selections)=>{
  const valid=validateGeneratedCoupon(selections,now);if(valid)result.push(valid);
  if(selections.length===3)return;
  for(let i=start;i<rows.length;i++)if(!selections.some(row=>physicalMatchKey(row.forecast)===physicalMatchKey(rows[i].forecast)))visit(i+1,[...selections,rows[i]]);
 };
 visit(0,[]);return result.sort(compare).slice(0,3);
}

test("decimal price product accepts exact 3.00 in any multiplication order and rejects genuine excess",async()=>{
 const rows=[pick("a",1.25,3),pick("b",1.5,3),pick("c",1.6,3)];
 assert.notEqual([...rows].reverse().reduce((p,row)=>p*row.odd,1),3); // reproduces the original IEEE754 fault
 const coupon=validateGeneratedCoupon(rows,now);assert.ok(coupon);assert.equal(coupon.odd,3);
 assert.equal(validateGeneratedCoupon([...rows].reverse(),now).odd,3);
 assert.equal(comparePrice(priceProduct([1.25,1.5,1.6]),3),0);
 assert.equal(displayPrice(priceProduct([1.25,1.6])),2);
 assert.equal(validateGeneratedCoupon([rows[0],rows[1],{...rows[2],odd:1.600001}],now),null);
 assert.equal((await generateCoupons(rows,now))[0].odd,3);
});

test("physical fixture identity prevents two provider IDs/aliases from counting as different matches",async()=>{
 const first={...pick("a",1.5),forecast:forecast("a","Manchester City","Chelsea")};
 const alias={...pick("b",1.6),market:"home",forecast:forecast("b","Man City","Chelsea")};
 assert.equal(physicalMatchKey(first.forecast),physicalMatchKey(alias.forecast));
 assert.equal(validateGeneratedCoupon([first,alias],now),null);
 assert.equal((await generateCoupons([first,alias],now)).length,0);
 const reverse={...alias,forecast:forecast("b","Chelsea","Man City")};
 assert.ok(validateGeneratedCoupon([first,reverse],now));
 const later={...alias,forecast:forecast("b","Man City","Chelsea","2026-11-15T19:00:00Z")};
 assert.ok(validateGeneratedCoupon([first,later],now));
});

test("source minimum-selection count is applied at complete coupon level and unknown constraints abstain",async()=>{
 const rows=[pick("a",1.25,3),pick("b",1.5,1),pick("c",1.6,2)];
 assert.equal(validateGeneratedCoupon([rows[0]],now),null);
 assert.equal(validateGeneratedCoupon(rows.slice(0,2),now),null);
 assert.ok(validateGeneratedCoupon(rows,now));
 assert.equal(validateGeneratedCoupon([{...pick("x",2),minimumSelections:null}],now),null);
 assert.equal(validateGeneratedCoupon([{...pick("x",2),minimumSelections:4}],now),null);
 const generated=await generateCoupons(rows,now);assert.equal(generated.length,2);assert.ok(generated.filter(c=>c.selections.some(row=>row.forecast.fixture.id==="a")).every(c=>c.selections.length===3));
});

test("top-three range search equals exhaustive count-aware enumeration",async()=>{
 let seed=81;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
 for(let iteration=0;iteration<20;iteration++){
  const rows=Array.from({length:18},(_,i)=>({...pick(String(i%6),1.05+Math.floor(random()*190)/100,1+Math.floor(random()*3),.65+random()*.34),market:["home","1x","over-2.5"][Math.floor(i/6)]}));
  const expected=exhaustive(rows),actual=await generateCoupons(rows,now);
  assert.deepEqual(actual.map(row=>row.key),expected.map(row=>row.key));
 }
});

test("two-match national-team evidence stays analyzable but cannot produce an automatic coupon",()=>{
 const row=pick("thin",2.75),f=row.forecast;
 f.homeForm.last=f.homeForm.last.slice(0,2);f.awayForm.last=f.awayForm.last.slice(0,2);f.homeSample=2;f.awaySample=2;
 assert.equal(couponHistoryReady(f,now),false);
 assert.equal(validateGeneratedCoupon([row],now),null);
 assert.ok(recommendations(f,null,now).length>0);
});

test("large complete-market disagreement is an abstention policy, not a rewritten model probability",()=>{
 const row={...pick("disagreement",2.75,1,.672),marketReference:.29};
 assert.equal(validateGeneratedCoupon([row],now),null);
 assert.equal(row.p,.672);
 assert.ok(validateGeneratedCoupon([{...row,marketReference:.60}],now));
 assert.ok(validateGeneratedCoupon([{...row,marketReference:undefined}],now));
});
