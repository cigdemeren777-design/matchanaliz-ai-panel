import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const sql=new DatabaseSync(":memory:");
for(const migration of ["0002_flippant_stardust.sql","0006_count_journal.sql"]){
  sql.exec(readFileSync(new URL("drizzle/"+migration,root),"utf8"));
}
const context={user:"owner",feed:null,report:undefined,offline:false,feeds:0};
const env={DB:{prepare(query){return {bind(...params){return {async raw(){
  const stmt=sql.prepare(query);stmt.setReturnArrays(true);return stmt.all(...params);
},async run(){return {meta:sql.prepare(query).run(...params)};}};}};}}};
globalThis.countJournalTests={env,context,headers:async()=>new Headers(context.user?
  {"oai-authenticated-user-id":context.user,"oai-authenticated-user-email":"test@example.test"}:{})};
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents:`
  export * from './app/api/count-journal/route';
  export {POST as sync} from './app/api/count-journal/sync/route';
  export {leagues} from './app/analysis/fixtures';
  export * from './app/analysis/count-journal';
  export * from './app/analysis/referee-profile';
  export {refereeProfile} from './lib/referee-history';`},bundle:true,platform:"node",format:"esm",write:false,
  plugins:[{name:"public-sources-and-runtime",setup(builder){
    builder.onResolve({filter:/^(cloudflare:workers|next\/headers|next\/navigation|\.\/selected-count-source|\.\.\/match-count-history\/route|\.\.\/app\/analysis\/feed-source)$/},
      ({path})=>({path,namespace:"test"}));
    builder.onResolve({filter:/lib\/prospective-count-store$/},()=>({path:"prospective-count-store",namespace:"test"}));
    builder.onLoad({filter:/.*/,namespace:"test"},({path})=>({contents:{
      "prospective-count-store":"export async function updateProspectiveCountPilot(){return null;}",
      "cloudflare:workers":"export const env=globalThis.countJournalTests.env;",
      "next/headers":"export const headers=globalThis.countJournalTests.headers;",
      "next/navigation":"export function redirect() {}",
      "./selected-count-source":"const c=globalThis.countJournalTests.context;export async function fetchFinalCountReport(){return c.report;}",
      "../match-count-history/route":"export async function GET(){return Response.json({status:'unavailable'});}",
      "../app/analysis/feed-source":"const c=globalThis.countJournalTests.context;export async function readLeague(){c.feeds++;if(c.offline)throw Error('offline');return c.feed;}",
    }[path]}));
  }}],
});
const api=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
delete globalThis.countJournalTests;

test("locks server probabilities, only reads the owner's picks, and recovers final data idempotently",async t=>{
  const kickoff="2026-12-01T20:00:00Z",start=Date.parse(kickoff);
  let now=start-3_600_000;t.mock.method(Date,"now",()=>now);
  const match={leagueId:"en",season:2026,id:"new-match",home:"Arsenal",away:"Chelsea",kickoff};
  const target={...match,score:null};
  const source={name:"Local",url:"https://archive.example.test/results"};
  const old=Array.from({length:48},(_,i)=>({...target,id:"s"+i,kickoff:new Date(start-(i+2)*86400000).toISOString(),
    home:i%2?"Arsenal":"Another Home",away:i%2?"Another Away":"Chelsea",score:[1,0],
    counts:{home_corners:"7",away_corners:"5",home_yellow:"1",away_yellow:"2",home_red:"0",away_red:"0"}}));
  context.feed={league:api.leagues.find(league=>league.id==="en"),season:2026,fixtures:[...old,target],source};
  const endpoint="https://example.test/api/count-journal";
  const post=(task,origin="https://example.test")=>api.POST(new Request(endpoint,{method:"POST",headers:{origin},body:JSON.stringify(task)}));
  const get=async()=>(await api.GET(new Request(endpoint+"?key="+encodeURIComponent(api.countFixtureKey(match))))).json();
  const lock={action:"lock",fixture:match,kind:"corners",line:8.5};
  assert.equal((await post(lock,"https://other.test")).status,403);
  assert.equal((await post({...lock,p:.90})).status,400);
  assert.equal((await post({...lock,fixture:{...match,away:"Chelsea Women"}})).status,422);
  assert.equal((await post(lock)).status,201);
  assert.equal((await post(lock)).status,200);
  const before=(await get()).picks[0];
  assert.ok(before.p>.5);
  assert.equal(before.direction,"over");
  assert.equal((await get()).picks.length,1);
  assert.equal((await get()).metrics.length,0);
  context.user="another";
  assert.deepEqual((await get()).picks,[]);
  context.user="owner";
  now=start+3*3_600_000;
  assert.equal((await post(lock)).status,422);
  context.feed.fixtures=[...old,{...target,score:[1,0]}];
  let response=await api.sync();
  assert.deepEqual(await response.json(),{ok:true,checked:1});
  assert.equal((await get()).picks[0].outcome,undefined);
  assert.deepEqual(await (await api.sync()).json(),{ok:true,checked:0});
  context.offline=true;
  context.report={status:"ready",finalCounts:{id:"1234",kickoff,totals:{corners:10,cards:0,cornersFirstHalf:4,cardsFirstHalf:0}}};
  now+=2*3_600_000;
  response=await api.sync();
  assert.deepEqual(await response.json(),{ok:true,checked:1});
  const after=await get();
  assert.equal(after.picks[0].p,before.p);
  assert.equal(after.picks[0].lockedAt,before.lockedAt);
  assert.equal(after.picks[0].outcome.value,10);
  assert.equal(after.match.resolved.cards.value,0);
  assert.equal(after.metrics[0].hits,1);
  assert.equal(after.metrics[0].brier,(1-before.p)**2);
  assert.equal(after.match.done,true);
  assert.deepEqual(await (await post({action:"recover",fixture:match})).json(),{error:"Günlük kaydı şu anda işlenemedi."});
  context.offline=false;
  const other={...target,id:"finished-other",kickoff:new Date(start-86_400_000).toISOString(),score:[1,1]};
  context.feed.fixtures.push(other);
  assert.equal((await post({action:"recover",fixture:{...match,id:other.id,kickoff:other.kickoff}})).status,200);
  assert.equal(sql.prepare("select count(*) as n from matchanaliz_count_journal_matches").get().n,2);
});

test("4+ team shots freeze the selected side before kickoff and score the verified normal-time result",async t=>{
  const kickoff="2026-12-12T20:00:00Z",start=Date.parse(kickoff);
  let now=start-3_600_000;t.mock.method(Date,"now",()=>now);
  const match={leagueId:"en",season:2026,id:"shot-match",home:"Arsenal",away:"Chelsea",kickoff};
  const target={...match,score:null};
  const old=Array.from({length:48},(_,i)=>({...target,id:"shot-history-"+i,kickoff:new Date(start-(i+2)*86400000).toISOString(),
    home:i%2?"Arsenal":"Another Home",away:i%2?"Another Away":"Chelsea",score:[2,1],shots:[1,2]}));
  context.offline=false;context.user="shot-owner";context.report=undefined;
  context.feed={league:api.leagues.find(league=>league.id==="en"),season:2026,fixtures:[...old,target],source:{name:"Local",url:"https://archive.example.test/stats"}};
  const url="https://example.test/api/count-journal";
  const post=kind=>api.POST(new Request(url,{method:"POST",headers:{origin:"https://example.test"},body:JSON.stringify(kind)}));
  const get=async()=>await (await api.GET(new Request(url+"?key="+encodeURIComponent(api.countFixtureKey(match))))).json();
  const lock={action:"lock",fixture:match,kind:"homeShots",line:3.5};
  assert.equal((await post({...lock,line:4.5})).status,422);
  assert.equal((await post(lock)).status,201);
  assert.equal((await post(lock)).status,200);
  const before=(await get()).picks[0];
  assert.ok(before.p<.5);
  assert.equal(before.direction,"over");
  assert.match(before.model,/v182/);
  now=start+3*3_600_000;
  assert.equal((await post(lock)).status,422);
  context.feed.fixtures=[...old,{...target,score:[1,0]}];
  context.report={status:"ready",finalShots:{id:"12345",counts:[4,2]}};
  await api.sync();
  const after=await get();
  assert.equal(after.picks.length,1);
  assert.equal(after.picks[0].p,before.p);
  assert.equal(after.picks[0].outcome.value,4);
  assert.equal(after.picks[0].lockedAt,before.lockedAt);
  assert.equal(after.metrics[0].hits,1);
  assert.equal(after.metrics[0].logLoss,-Math.log(before.p));
  assert.equal(after.metrics[0].model,before.model);
  context.user="owner";
});

test("disagreements never become scores and unrelated fields preserve zero",()=>{
  const archive="https://archive.test/match",provider="https://provider.test/match";
  const old={corners:{value:9,sources:[archive]},cards:{value:0,sources:[archive]}};
  const conflict=api.combineCountResults(old,{corners:{value:10,sources:[provider]}});
  assert.equal(conflict.corners.value,null);
  assert.equal(conflict.cards.value,0);
  assert.equal(api.combineCountResults(conflict,{corners:{value:10,sources:[provider]}}).corners.value,null);
  assert.equal(api.combineCountResults(conflict,{corners:{value:10,sources:[provider,archive]}}).corners.value,10);
});

test("referee profile needs one explicit match referee and prior regulation card samples",async()=>{
  const official=(fullName,displayName)=>({fullName,position:{displayName}});
  assert.equal(api.matchReferee([official("Sample Assistant","Assistant Referee")]),undefined);
  assert.equal(api.matchReferee([official("Sample One","Referee"),official("Sample Two","Referee")]),undefined);
  const referee=api.matchReferee([official("Sample One","Referee"),official("Sample Assistant","Assistant Referee")]);
  const record=(id,kickoff,cards,key=referee.key)=>({id,kickoff,cards,key});
  const cutoff=Date.parse("2026-12-01T20:00:00Z");
  const prior=[record("1","2026-11-01T20:00:00Z",2),record("2","2026-11-06T20:00:00Z",0),
    record("1","2026-11-01T20:00:00Z",2),record("3","2026-12-02T20:00:00Z",12),record("4","2026-11-01T20:00:00Z",6,"other")];
  const result=await api.refereeProfile(referee,"3","eng.1",cutoff,prior);
  assert.deepEqual([result.name,result.matches,result.average],["Sample One",2,1]);
});
