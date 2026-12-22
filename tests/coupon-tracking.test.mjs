import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const db=new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("drizzle/0002_flippant_stardust.sql",root),"utf8"));
db.exec(readFileSync(new URL("drizzle/0005_coupon_settlement_history.sql",root),"utf8"));
const historyFor=db.prepare("SELECT * FROM matchanaliz_coupon_settlement_events WHERE coupon_id = ? ORDER BY id");
let user;
const env={DB:{prepare(query){
  return {bind(...params){
    return {async run(){return {meta:db.prepare(query).run(...params)};},async raw(){
      const statement=db.prepare(query);
      statement.setReturnArrays(true);
      return statement.all(...params);
    }};
  }};
}}};
const {outputFiles}=await build({
  stdin:{resolveDir:root.pathname,contents:`
    export {GET,POST} from "./app/api/tracked-coupons/route.ts";
    export {POST as sync} from "./app/api/tracked-coupons/sync/route.ts";
    export * from "./app/analysis/tracking.ts";`},
  bundle:true,platform:"node",format:"esm",write:false,
  plugins:[{name:"runtime",setup(builder){
    builder.onResolve({filter:/^(cloudflare:workers|next\/headers|next\/navigation)$/},({path})=>({path,namespace:"mock"}));
    builder.onLoad({filter:/.*/,namespace:"mock"},({path})=>({contents:{
      "cloudflare:workers":"export const env = globalThis.couponTest.env",
      "next/headers":"export const headers = globalThis.couponTest.headers",
      "next/navigation":"export function redirect() {}",
    }[path]}));
  }}],
});
globalThis.couponTest={env,async headers(){
  return new Headers(user?{"oai-authenticated-user-id":user,"oai-authenticated-user-email":"tester@example.test"}:{});
}};
const {GET,POST,sync,settlement,learnedProbability,trackingMetrics,trackedCouponSummary}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
delete globalThis.couponTest;

test("coupon summaries compare locked expectations and count each settled match selection once",()=>{
  const match={leagueId:"en",season:2026,fixtureId:"one",markets:["home","under-2.5"],probabilities:{home:.625}};
  const other={...match,fixtureId:"two",markets:["home"],probabilities:undefined};
  const outcome=(fixtureId,score)=>({fixtureId,score});
  const missed={matches:[match],outcomes:[outcome("one",[0,0])],hit:false,probability:.5,savedAt:1};
  const won={matches:[other],outcomes:[outcome("two",[1,0])],hit:true,probability:.75};
  const combo={matches:[{...match,probabilities:{home:.75}},other],outcomes:[...missed.outcomes,...won.outcomes],hit:false,probability:.25,savedAt:2};
  const pending={...combo,hit:null};
  assert.deepEqual(trackedCouponSummary([pending,combo,won,missed]),{
    sizes:[{matches:1,played:2,hits:1,expectedHits:1.25},{matches:2,played:1,hits:0,expectedHits:.25}],
    misses:[{market:"home",played:2,misses:1}],
    calibration:[{market:"home",played:1,hits:0,expectedHits:.625}],
  });
  const conflict={...missed,outcomes:[outcome("one",[1,0])],hit:true};
  assert.deepEqual(trackedCouponSummary([conflict,missed,combo]).misses,[]);
  assert.deepEqual(trackedCouponSummary([conflict,missed,combo]).calibration,[]);
});

test("coupons lock once before kickoff and settle only against final source scores",async()=>{
  const oldFetch=globalThis.fetch, oldNow=Date.now;
  const year=new Date().getUTCMonth()<6?new Date().getUTCFullYear()-1:new Date().getUTCFullYear();
  const end=Date.parse(`${year}-11-10T18:00:00Z`);
  let clock=end-60*60_000;
  let final=false;
  let half=false;
  let sourceDown=false;
  let changedKickoff=false;
  Date.now=()=>clock;
  const sourceHeader="gw,date,time,home,away,ft_home,ft_away,ft_result,source,ht_home,ht_away";
  const history=Array.from({length:40},(_,i)=>{
    const date=new Date(end-(i+1)*86_400_000/2).toISOString().slice(0,10);
    return `${i+1},${date},14:00,${i%2?"Ev":"Diğer Ev"},${i%2?"Diğer Dep":"Dep"},2,1,H,espn`;
  }).join("\n");
  globalThis.fetch=async url=>sourceDown?new Response("",{status:503}):new Response(String(url).includes("fixtures_")?
    `gw,date,time,home,away\n41,${year}-11-10,19:00,Ev,Dep`:
    sourceHeader+"\n"+history+(final?`\n41,${year}-11-10,${changedKickoff?"20:00":"19:00"},Ev,Dep,0,0,D,espn${half?",0,0":""}`:""));
  const create=(markets,origin="https://example.test",manual)=>new Request("https://example.test/api/tracked-coupons",{
    method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({probability:1,manual,matches:[
      {leagueId:"bra_1_serie-a",season:year,fixtureId:`bra_1_serie-a-${year}-41-ev-dep`,markets},
    ]}),
  });
  try {
    assert.equal((await GET()).status,401);
    user="owner";
    assert.equal((await POST(create(["over-0.5"],"https://other.test"))).status,403);
    assert.equal((await POST(create(["rest-home"]))).status,400);
    const halfResponse=await POST(create(["iy-under-0.5","under-0.5"],"https://example.test",true));
    assert.equal(halfResponse.status,201);
    const halfCoupon=await halfResponse.json();
    assert.equal((await POST(create(["score-0-0"]))).status,422);
    const manual=await POST(create(["score-0-0"],"https://example.test",true));
    assert.equal(manual.status,201);
    const low=await manual.json();
    assert.ok(low.probability>0&&low.probability<.4);
    assert.equal(low.calibrated,null);
    const saved=await POST(create(["over-0.5"]));
    assert.equal(saved.status,201);
    const first=await saved.json();
    assert.ok(first.probability>=.5&&first.probability<1);
    assert.equal(first.matches[0].probabilities["over-0.5"],first.probability);
    assert.equal(first.hit,null);
    assert.equal((await (await POST(create(["over-0.5","over-0.5"]))).json()).id,first.id);
    assert.equal((await POST(create(["under-8.5"]))).status,201);
    clock=end+3*3_600_000;
    assert.equal((await POST(create(["under-7.5"]))).status,422);
    assert.equal((await sync()).status,200);
    assert.equal((await (await GET()).json()).metrics.n,0);
    final=true;
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    const done=await (await GET()).json();
    assert.equal(done.metrics.n,3);
    assert.equal(done.metrics.hits,2);
    assert.equal(done.coupons.find(row=>row.id===low.id).hit,true);
    const missed=done.coupons.find(row=>row.id===first.id);
    assert.equal(missed.hit,false);
    assert.deepEqual(missed.outcomes[0].score,[0,0]);
    assert.equal(missed.probability,first.probability);
    assert.deepEqual(missed.matches[0].probabilities,first.matches[0].probabilities);
    const awaitingHalf=done.coupons.find(row=>row.id===halfCoupon.id);
    assert.equal(awaitingHalf.hit,null);
    assert.equal(awaitingHalf.outcomes[0].won,null);
    assert.equal(awaitingHalf.outcomes[0].halfScore,undefined);
    sourceDown=true;
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    const interrupted=(await (await GET()).json()).coupons.find(row=>row.id===halfCoupon.id);
    assert.deepEqual(interrupted.outcomes,awaitingHalf.outcomes);
    assert.equal(interrupted.hit,null);
    sourceDown=false;
    half=true;
    changedKickoff=true;
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    const conflict=(await (await GET()).json()).coupons.find(row=>row.id===halfCoupon.id);
    assert.equal(conflict.hit,null);
    assert.equal(conflict.outcomes[0].conflict.kind,"fixture");
    assert.deepEqual(conflict.outcomes[0].score,[0,0]);
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    assert.deepEqual((await (await GET()).json()).coupons.find(row=>row.id===halfCoupon.id).outcomes,conflict.outcomes);
    changedKickoff=false;
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    const afterHalf=await (await GET()).json();
    const settledHalf=afterHalf.coupons.find(row=>row.id===halfCoupon.id);
    assert.equal(settledHalf.hit,true);
    assert.deepEqual(settledHalf.outcomes[0].halfScore,[0,0]);
    assert.equal(afterHalf.metrics.n,4);
    assert.equal(afterHalf.metrics.hits,3);
    const events=historyFor.all(halfCoupon.id);
    assert.equal(events.length,3);
    assert.deepEqual(events.map(event=>event.hit),[null,null,1]);
    assert.equal(events[0].previous_outcomes,null);
    assert.equal(events[1].previous_outcomes,events[0].outcomes);
    assert.equal(events[2].previous_outcomes,events[1].outcomes);
    assert.ok(events.every(event=>event.recorded_at>0));

    // A previously observed half-time dispute cannot be cleared by a feed with no half-time score.
    const partial={...settledHalf.outcomes[0],won:null,conflict:{
      kind:"half",source:"https://example.test/results",observedAt:clock,score:[0,0],halfScore:[1,0],
    }};
    db.prepare(`INSERT INTO matchanaliz_tracked_coupons
      (id, owner, fingerprint, saved_at, model_version, probability, matches, outcomes, next_check_at)
      SELECT 'legacy-partial', owner, 'legacy-partial', saved_at, model_version, probability, matches, ?, ?
      FROM matchanaliz_tracked_coupons WHERE id = ?`).run(JSON.stringify([partial]),clock,halfCoupon.id);
    half=false;
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    const disputed=(await (await GET()).json()).coupons.find(row=>row.id==="legacy-partial");
    assert.equal(disputed.hit,null);
    assert.deepEqual(disputed.outcomes,[partial]);
    assert.equal(historyFor.all(disputed.id).length,0);
    half=true;
    clock+=3*3_600_000;
    assert.equal((await sync()).status,200);
    const resolved=historyFor.all(disputed.id);
    assert.equal(resolved.length,1);
    assert.deepEqual(JSON.parse(resolved[0].previous_outcomes),[partial]);
    assert.equal(resolved[0].hit,1);
    user="another";
    assert.deepEqual((await (await GET()).json()).coupons,[]);
  } finally {
    user=undefined;
    Date.now=oldNow;
    globalThis.fetch=oldFetch;
  }
});

test("experimental correction uses nonoverlapping observations and compares prospective Brier",()=>{
  assert.equal(settlement(["home-total-under-2.5","home"],[2,0]),true);
  assert.equal(settlement(["home-total-under-2.5","home"],[2,1]),false);
  assert.equal(settlement(["iy-home"],[1,0]),null);
  assert.equal(settlement(["iy-home"],[1,0],[2,0]),null);
  assert.equal(settlement(["iy-home","htft-home-draw","2y-away"],[1,1],[1,0]),true);
  assert.equal(settlement(["iy-home","htft-home-draw","2y-away"],[1,1],[0,1]),false);
  const repeated=Array.from({length:30},()=>({probability:.72,calibrated:null,hit:false,matches:[{fixtureId:"same"}]}));
  assert.equal(learnedProbability(.75,repeated),null);
  const observations=repeated.map((row,i)=>({...row,matches:[{fixtureId:String(i)}]}));
  assert.equal(learnedProbability(.43,observations.map(row=>({...row,probability:.32}))),null);
  assert.ok(learnedProbability(.75,observations)<.75);
  assert.deepEqual(trackingMetrics([{probability:.75,calibrated:.5,hit:false}]),
    {n:1,hits:0,brier:.5625,calibrationN:1,baselineBrier:.5625,calibratedBrier:.25});
});

test("verified European league phase coupons can lock and settle while knockouts are rejected",async()=>{
  const oldFetch=globalThis.fetch,oldNow=Date.now;
  const leagueId="uefa_1_conference-league";
  const kickoff=Date.parse("2026-11-26T17:45:00Z");
  const teams=Array.from({length:36},(_,i)=>"Klub "+String.fromCharCode(65+(i%26))+Math.floor(i/26));
  const [home,away]=teams;
  const resultHeader="gw,date,time,home,away,ft_home,ft_away,ft_result,source,ht_home,ht_away";
  const fixtures="gw,date,time,home,away\n"+
    `4,2026-11-26,18:45,${home},${away}\n1,2027-02-18,21:00,${home},${away}`;
  const history=["2026-10-15","2026-10-22","2026-11-05"].flatMap((day,round)=>
    Array.from({length:18},(_,i)=>`${round+1},${day},18:45,${teams[(i*2+round)%36]},${teams[(i*2+round+1)%36]},2,1,H,espn,1,0`));
  let finished=false;
  user="phase-owner";
  Date.now=()=>finished?kickoff+3*3_600_000:kickoff-3_600_000;
  globalThis.fetch=async url=>new Response(String(url).includes("fixtures_")?fixtures:
    [resultHeader,...history,...(finished?[`4,2026-11-26,18:45,${home},${away},1,1,D,espn,1,0`]:[])].join("\n"));
  const lock=round=>POST(new Request("https://example.test/api/tracked-coupons",{
    method:"POST",headers:{Origin:"https://example.test","Content-Type":"application/json"},
    body:JSON.stringify({manual:true,matches:[{leagueId,season:2026,fixtureId:`${leagueId}-2026-${round}-${home.toLowerCase()}-${away.toLowerCase()}`,markets:["iy-home","over-1.5"]}]}),
  }));
  try{
    assert.equal((await lock(1)).status,422);
    const response=await lock(4);
    assert.equal(response.status,201,await response.clone().text());
    const locked=await response.json();
    assert.match(locked.modelVersion,/Konferans Ligi/);
    assert.equal(locked.hit,null);
    finished=true;
    assert.equal((await sync()).status,200);
    const settled=(await (await GET()).json()).coupons.find(row=>row.id===locked.id);
    assert.equal(settled.hit,true);
    assert.deepEqual(settled.outcomes[0].score,[1,1]);
    assert.deepEqual(settled.outcomes[0].halfScore,[1,0]);
    assert.equal(settled.probability,locked.probability);
  }finally{
    user=undefined;
    globalThis.fetch=oldFetch;
    Date.now=oldNow;
  }
});
