import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const sql=new DatabaseSync(":memory:");
for(const migration of ["0002_flippant_stardust.sql","0006_count_journal.sql","0007_prospective_count_samples.sql"]){
  sql.exec(readFileSync(new URL(`drizzle/${migration}`,root),"utf8"));
}
const ctx={feed:null,report:null};
const DB={prepare(query){return {bind(...params){return {async raw(){
  const stmt=sql.prepare(query);stmt.setReturnArrays(true);return stmt.all(...params);
},async run(){return {meta:sql.prepare(query).run(...params)};}};}};}};
globalThis.prospectiveTest={DB,ctx};
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents:`
  export {GET} from './app/api/model-count-pilot/route';
  export {POST as sync} from './app/api/count-journal/sync/route';
  export {leagues} from './app/analysis/league-catalog';
  export {prospectiveCountPicks,prospectiveCountLeagues} from './app/analysis/prospective-counts';`,loader:"js"},
  bundle:true,platform:"node",format:"esm",write:false,plugins:[{name:"runtime-and-evidence",setup(builder){
    builder.onResolve({filter:/^(cloudflare:workers|\.\.\/app\/analysis\/feed-source|\.\/selected-count-source)$/},
      ({path})=>({path,namespace:"runtime"}));
    builder.onLoad({filter:/.*/,namespace:"runtime"},({path})=>({contents:{
      "cloudflare:workers":"export const env=globalThis.prospectiveTest;",
      "../app/analysis/feed-source":"const {ctx}=globalThis.prospectiveTest;export async function readLeague(){if(!ctx.feed)throw Error('offline');return ctx.feed;}export function seasonStart(now){return now.getUTCFullYear()-Number(now.getUTCMonth()<6);}",
      "./selected-count-source":"const {ctx}=globalThis.prospectiveTest;export async function fetchFinalCountReport(){return ctx.report;}",
    }[path]}));
  }}]});
const api=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
delete globalThis.prospectiveTest;
const hour=3_600_000;

test("hourly run freezes paired forecasts and settles only an identified normal-time match",async t=>{
  let now=Date.parse("2026-12-12T15:00:00Z");
  while(api.prospectiveCountLeagues[Math.floor(now/hour)%api.prospectiveCountLeagues.length]!=="ITA_1_serie-a")now+=hour;
  const start=now+3*hour,kickoff=new Date(start).toISOString();
  t.mock.method(Date,"now",()=>now);
  const target={id:"match",home:"Inter",away:"Monza",kickoff,score:null};
  const source={name:"Archive A",url:"https://example.test/results"};
  const old=Array.from({length:48},(_,i)=>({...target,id:`past-${i}`,
    kickoff:new Date(start-(i+2)*24*hour).toISOString(),home:i%2?"Inter":"Torino",away:i%2?"Pisa":"Monza",
    score:[2,i%3],halfScore:[1,0],shots:[i%5+2,i%4+2],
    counts:{home_yellow:"2",away_yellow:String(i%5),home_red:"0",away_red:"0",
      home_corners:String(i%2?7:3),away_corners:String(i%2?6:3)}}));
  const league=api.leagues.find(league=>league.slug==="ITA_1_serie-a");
  ctx.feed={league,season:2026,fixtures:[...old,target],source};
  const empty=await (await api.GET()).json();assert.equal(empty.locked,0);assert.equal(empty.settled,0);
  for(const fixture of [{...target,postponed:true},{...target,away:"Monza U19"},{...target,dateOnly:true},
    {...target,live:{score:[0,0]}},{...target,score:[1,0]},{...target,knockoutStage:true}]){
    assert.deepEqual(api.prospectiveCountPicks({fixture,feed:ctx.feed},now),[]);
  }
  const first=await (await api.sync()).json();
  assert.deepEqual(first,{ok:true,checked:0,pilot:{locked:5,settled:0}});
  const picks=()=>sql.prepare("select id,locked_at,probability,baseline from matchanaliz_prospective_count_samples order by id").all();
  const locked=picks();assert.ok(locked.every(row=>row.probability!==row.baseline&&row.locked_at<start));
  assert.equal((await (await api.GET()).json()).settled,0);
  assert.equal((await (await api.sync()).json()).checked,0);

  now=start+3*hour;
  const final={...target,score:[2,1],shots:[5,2],counts:{home_yellow:"3",away_yellow:"2",home_red:"0",away_red:"0"}};
  ctx.feed={...ctx.feed,fixtures:[...old,{...final,kickoff:new Date(start+hour).toISOString()}]};
  assert.equal((await (await api.sync()).json()).pilot.settled,0);
  now+=4*hour;
  ctx.feed={...ctx.feed,fixtures:[...old,{...final,regularTimeVerified:false}]};
  assert.equal((await (await api.sync()).json()).pilot.settled,0);
  now+=4*hour;
  ctx.feed={...ctx.feed,fixtures:[...old,target]};
  ctx.report={status:"ready",finalScore:{id:"1234",kickoff,score:final.score},
    finalShots:{id:"1234",counts:final.shots},finalCounts:{id:"1234",kickoff,totals:{cards:5,corners:10,cardsFirstHalf:2,cornersFirstHalf:4}}};
  assert.equal((await (await api.sync()).json()).pilot.settled,4);
  const partial=await (await api.GET()).json();
  assert.equal(partial.locked,5);assert.equal(partial.settled,4);
  assert.equal(partial.metrics.find(row=>row.market==="firstHalfGoals").pending,1);
  now+=4*hour;
  ctx.feed={...ctx.feed,fixtures:[...old,{...final,halfScore:[1,0]}]};
  assert.equal((await (await api.sync()).json()).pilot.settled,1);
  const summary=await (await api.GET()).json();
  assert.equal(summary.settled,5);assert.equal(summary.locked,5);
  for(const row of summary.metrics){
    const prior=locked.find(item=>JSON.parse(item.id)[3]===row.market),occurred=Number(row.market!=="awayShots");
    assert.equal(row.occurred,occurred);
    assert.equal(row.current.brier,(prior.probability-occurred)**2);
    assert.equal(row.previous.brier,(prior.baseline-occurred)**2);
  }
  ctx.feed=null;now+=4*hour;
  assert.equal((await (await api.sync()).json()).pilot.settled,0);
  assert.deepEqual(picks(),locked);
  assert.deepEqual(await (await api.GET()).json(),summary);
});
