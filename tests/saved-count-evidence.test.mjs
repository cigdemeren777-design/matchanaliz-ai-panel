import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import test from "node:test";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents:`
 export {runWithSourceDatabase} from './lib/source-context';
 export {readSavedFinalCountReport,selectedFinalReport} from './lib/selected-count-source';
 export {finalMatchCounts} from './app/analysis/final-counts';
 export {finalTeamShots} from './app/analysis/team-shot-model';
 export {GET} from './app/api/match-count-history/route';`},bundle:true,platform:"node",format:"esm",write:false});
const api=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const kickoff="2026-12-09T19:45Z",now=Date.parse(kickoff)+6*3_600_000;
const sides=[{homeAway:"home",team:{id:"55",displayName:"Arsenal"},score:"1"},
  {homeAway:"away",team:{id:"66",displayName:"Chelsea"},score:"0"}];
const stats=(side,targets)=>({...side,statistics:[{name:"yellowCards",displayValue:"1"},{name:"redCards",displayValue:"0"},
  {name:"wonCorners",displayValue:"2"},{name:"shotsOnTarget",displayValue:String(targets)}]});
const play=(id,type,period,team)=>({id,type:{type},period:{number:period},...(team?{team}:{}),
  ...(id==="a"?{clock:{displayValue:"45'+3'"}}:{})});
const summary=(id,status="STATUS_FULL_TIME")=>({header:{id,competitions:[{date:kickoff,competitors:sides,status:{type:{name:status}}}]},
  boxscore:{teams:[stats(sides[0],3),stats(sides[1],4)]},keyEvents:[
    play("a","yellow-card",1,sides[0].team),play("b","yellow-card",2,sides[1].team),
  ]});

test("the detail endpoint recovers a stored final when the scoreboard fails",async t=>{
  t.mock.method(Date,"now",()=>now);
  const sql=new DatabaseSync(":memory:");
  sql.exec(readFileSync(new URL("drizzle/0003_crazy_kang.sql",root),"utf8"));
  const database={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)??null;},
    async all(){return {results:sql.prepare(query).all(...args)};},
    async run(){return {meta:sql.prepare(query).run(...args)};},};}};}};
  const put=(id,status)=>{
    const payload=JSON.stringify(summary(id,status));
    sql.prepare("INSERT INTO matchanaliz_source_snapshots VALUES(?,?,?,?,?,?,?,?,?)")
      .run(`eng.1/summary?event=${id}`,"eng.1","summary",payload,payload.length,now-1_000,now-1,now+1_000,1);
    sql.prepare("INSERT INTO matchanaliz_source_matches VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(`espn:${id}`,"eng.1",id,kickoff,"55","66",null,"[]",0,2,4,1,null,"espn-detail-v59",now-1_000);
  };
  put("994455","STATUS_FULL_TIME");
  t.mock.method(globalThis,"fetch",()=>Promise.resolve(new Response(null,{status:503})));
  const request=new Request("https://example.test/api/match-count-history?"+new URLSearchParams({
    league:"ENG_1_premier-league",home:"Arsenal",away:"Chelsea",kickoff,shots:"1",
  }));
  const response=await api.runWithSourceDatabase(database,()=>api.GET(request));
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.sourceLabel,"ESPN · kayıtlı maç raporu");
  assert.equal(data.finalCounts.totals.cardsFirstHalf,1);
  assert.equal(data.finalCounts.totals.cornersFirstHalf,null);
  assert.deepEqual(data.finalShots.counts,[3,4]);
  assert.deepEqual(data.finalScore.score,[1,0]);
  const saved=(slug,home,away,time)=>api.runWithSourceDatabase(database,()=>api.readSavedFinalCountReport(slug,home,away,time,now));
  assert.equal(await saved("ENG_1_premier-league","Chelsea","Arsenal",Date.parse(kickoff)),undefined);
  assert.equal(await saved("ENG_1_premier-league","Arsenal Women","Chelsea",Date.parse(kickoff)),undefined);
  assert.equal(await saved("ENG_1_premier-league","Arsenal","Chelsea",Date.parse(kickoff)+6*60_000),undefined);
  put("994456","STATUS_FINAL_AET");
  assert.equal(await saved("ENG_1_premier-league","Arsenal","Chelsea",Date.parse(kickoff)),undefined);
});

test("a conflicting regulation score cannot produce a settled card or shots outcome",()=>{
  const value=summary("994455");
  const event={id:"994455",date:kickoff,competitions:value.header.competitions};
  const verified=api.selectedFinalReport(event,value,"eng.1");
  assert.deepEqual(verified.finalScore.score,[1,0]);
  const alternate={...value,header:{...value.header,competitions:[{...value.header.competitions[0],competitors:[{...sides[0],score:"2"},sides[1]]}]}};
  assert.equal(api.selectedFinalReport(event,alternate,"eng.1"),undefined);
  const candidate={fixture:{id:"locked",kickoff,home:"Arsenal",away:"Chelsea",score:[2,0],shots:[3,4]},
    feed:{league:{cup:false},source:{url:"https://example.test/scores"}}};
  assert.equal(api.finalMatchCounts(candidate,now,verified).cards.value,null);
  assert.equal(api.finalTeamShots(candidate,now,verified).status,"conflict");
});
