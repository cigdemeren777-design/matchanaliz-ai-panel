import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {build} from "esbuild";

const root=new URL("../",import.meta.url),db=new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("drizzle/0000_glossy_bushwacker.sql",root),"utf8"));
let currentUser;
const env={DB:{prepare(query){return {bind(...params){return {
  async run(){return {meta:db.prepare(query).run(...params)};},
  async raw(){const statement=db.prepare(query);statement.setReturnArrays(true);return statement.all(...params);},
};}};}}};
globalThis.recordsAccessTest={env,async headers(){return new Headers(currentUser?{
  "oai-authenticated-user-id":currentUser,"oai-authenticated-user-email":currentUser+"@example.test",
}:{});}};
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents:'export {GET,PUT} from "./app/api/records/route.ts";export {baseMatches} from "./app/data/records.ts";'},
  bundle:true,platform:"node",format:"esm",write:false,plugins:[{name:"test-runtime",setup(builder){
    builder.onResolve({filter:/^(cloudflare:workers|next\/headers|next\/navigation)$/},({path})=>({path,namespace:"test-runtime"}));
    builder.onLoad({filter:/.*/,namespace:"test-runtime"},({path})=>({contents:{
      "cloudflare:workers":"export const env=globalThis.recordsAccessTest.env",
      "next/headers":"export const headers=globalThis.recordsAccessTest.headers",
      "next/navigation":"export function redirect() {}",
    }[path]}));
  }}]});
const {GET,PUT,baseMatches}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
delete globalThis.recordsAccessTest;
const empty=()=>({matches:{},results:{},coupons:{},rounds:{},tasks:{}});
const write=(revision,data,origin="https://example.test")=>new Request("https://example.test/api/records",{
  method:"PUT",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({revision,data}),
});

test("personal workspace access isolates users, rejects stale writes, and denies unauthenticated reads",async()=>{
  assert.equal((await GET()).status,401);
  assert.equal((await PUT(write(0,empty()))).status,401);
  currentUser="alice";
  assert.equal((await PUT(write(0,empty(),"https://other.test"))).status,403);
  const data=empty();
  data.coupons.private={id:"private",date:"2026-11-14",name:"Alice private coupon",odds:2,status:"pending",note:"Private"};
  assert.equal((await PUT(write(0,data))).status,200);
  assert.equal((await (await GET()).json()).data.coupons.private.name,"Alice private coupon");
  assert.equal((await PUT(write(0,empty()))).status,409);
  currentUser="bob";
  assert.deepEqual((await (await GET()).json()).data,empty());
  currentUser=undefined;
  const guest=await GET();assert.equal(guest.status,401);
  assert.ok(!(await guest.text()).includes("Alice private coupon"));
});

test("reported real coupons remain owner-private and preserve revision protection",async()=>{
  const report={id:"RPT-private",provider:"iddaa",source:"manual",reportedAt:"2026-11-16T00:00:00Z",receiptTime:"Private receipt",origin:"other",result:"lost",displayedTotalOdds:"2.10",stake:"200.00",payout:"0.00",currency:"TRY",note:"Private financial record",legs:[{home:"Home A",away:"Away B",market:{kind:"btts",side:"yes"},odds:"2.10",reportedResult:"lost",score:[0,0],halfScore:null,firstHalfCorners:null,firstHalfCards:null}]};
  currentUser="receipt-owner";const data={...empty(),couponReports:{[report.id]:report}};
  assert.equal((await PUT(write(0,data))).status,200);
  const own=await GET();assert.equal(own.headers.get("Cache-Control"),"private, no-store");assert.equal((await own.json()).data.couponReports[report.id].stake,"200.00");
  assert.equal((await PUT(write(0,data))).status,409);
  const invalid={...data,couponReports:{wrong:report}};assert.equal((await PUT(write(1,invalid))).status,400);
  currentUser="receipt-other";assert.deepEqual((await (await GET()).json()).data,empty());
  currentUser=undefined;assert.equal((await GET()).status,401);assert.equal((await PUT(write(1,data))).status,401);
});

test("manual verification needs a score and distinct canonical source hosts",async()=>{
  currentUser="validation-owner";
  const result={status:"verified",score:"not a score",reason:"Manual evidence",source1:"https://example.test/result",source2:"https://second.test/result"};
  const data={...empty(),results:{"TEST-0001":result}};
  assert.equal((await PUT(write(0,data))).status,400);
  result.score="2-1";result.source2="https://www.example.test./result";
  assert.equal((await PUT(write(0,data))).status,400);
  result.source2="https://second.test/result";
  assert.equal((await PUT(write(0,data))).status,200);
  assert.equal((await (await GET()).json()).data.results["TEST-0001"].score,"2-1");
  currentUser=undefined;
});

test("simultaneous workspace writes keep one winning revision instead of losing an update",async()=>{
  currentUser="concurrent-owner";
  const writes=["first","second"].map(id=>({...empty(),coupons:{[id]:{id,date:"2026-11-16",name:id,odds:2,status:"pending",note:""}}}));
  const responses=await Promise.all(writes.map(data=>PUT(write(0,data))));
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const saved=await (await GET()).json();assert.equal(saved.revision,1);assert.equal(Object.keys(saved.data.coupons).length,1);
  currentUser=undefined;
});

test("comparison predictions are server-timestamped and cannot be edited or removed after locking",async t=>{
  t.mock.timers.enable({apis:["Date"],now:Date.parse("2026-11-16T10:00:00Z")});currentUser="locked-owner";
  const fixture=baseMatches.find(m=>m.id.startsWith("TEST-")&&m.date>"2026-11-16");assert.ok(fixture);
  const match={id:"MAN-locked",cohort:"forward",fixtureId:fixture.id,home:fixture.home,away:fixture.away,date:fixture.date,league:fixture.league,market:"1X2",model:"Audit comparator",pick:"1",prob:[.6,.2,.2],source:"Test",sourceUrl:"https://example.test/forecast",predictedAt:"2000-01-01T00:00:00Z"};
  const data={...empty(),matches:{[match.id]:match}};
  const response=await PUT(write(0,data));assert.equal(response.status,200);const saved=(await response.json()).data;
  assert.equal(saved.matches[match.id].locked,true);assert.equal(saved.matches[match.id].predictedAt,"2026-11-16T10:00:00.000Z");
  const edited=structuredClone(saved);edited.matches[match.id].prob=[.2,.6,.2];edited.matches[match.id].pick="X";
  assert.equal((await PUT(write(1,edited))).status,400);
  assert.equal((await PUT(write(1,empty()))).status,400);
  assert.equal((await (await GET()).json()).revision,1);currentUser=undefined;
});

test("a user can correct a legacy invalid result without losing immutable match checks",async()=>{
  currentUser="legacy-result-owner";
  const data={...empty(),results:{example:{status:"verified",score:"invalid",reason:"Legacy",source1:"https://one.test/result",source2:"https://two.test/result"}}};
  db.prepare("INSERT INTO matchanaliz_workspaces (owner,revision,data) VALUES (?,?,?)").run(currentUser,1,JSON.stringify(data));
  data.results.example.score="1-0";
  assert.equal((await PUT(write(1,data))).status,200);assert.equal((await (await GET()).json()).revision,2);currentUser=undefined;
});
