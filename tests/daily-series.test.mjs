import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {build} from "esbuild";
const root=new URL("..",import.meta.url).pathname;
const raw=readFileSync(root+"/public/daily-series-20261116.json"),series=JSON.parse(raw),meta=JSON.parse(readFileSync(root+"/app/data/daily-series-meta.json"));
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`export * from './app/analysis/daily-series';export {baseMatches} from './app/data/records';export {calculateForecast} from './app/analysis/model';export {recommendations,matchRecommendations} from './app/analysis/recommendations';export {parseOpenMatchday} from './app/analysis/feed-source';export {leagues} from './app/analysis/fixtures';`},bundle:true,platform:"node",format:"esm",write:false});
const e=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

test("the frozen new cohort adds exactly 500 distinct matches to the original 500",()=>{
  const old=e.baseMatches.filter(m=>m.id.startsWith("TEST-"));assert.equal(old.length,500);assert.equal(series.matches.length,500);assert.equal(series.legacyCount+series.count,1000);
  assert.equal(new Set(series.matches.map(m=>m.id)).size,500);
  const keys=new Set(old.flatMap(m=>[-1,0,1].map(offset=>e.fixtureDayKey(m.home,m.away,new Date(Date.parse(m.date)+offset*86400000).toISOString().slice(0,10)))));
  const seen=new Set();for(const row of series.matches){
    const key=e.fixtureDayKey(row.home,row.away,row.day);assert.ok(!keys.has(key));assert.ok(!seen.has(key));seen.add(key);
    assert.ok(Date.parse(row.kickoff)>Date.parse(series.generatedAt));assert.equal(row.day,e.seriesDay(Date.parse(row.kickoff)));
    assert.ok(row.selections.length>=1&&row.selections.length<=3);assert.equal(new Set(row.selections.map(s=>s.family)).size,row.selections.length);
    for(const selection of row.selections){assert.ok(selection.p>=.60&&selection.p<1);assert.equal(selection.odd,null);assert.ok(selection.reasons.length>=3);}
    for(const ids of row.history){assert.equal(ids.length,5);assert.equal(new Set(ids).size,5);for(const id of ids){const past=series.history[id];assert.ok(past?.score);assert.ok(Date.parse(past.kickoff)+7200000<=Date.parse(series.generatedAt));}}
  }
});
test("all calendar days in the promised range contain matches, and published content matches the manifest",()=>{
  assert.equal(createHash("sha256").update(raw).digest("hex"),meta.sha256);
  assert.equal(series.days.reduce((n,day)=>n+day.count,0),500);
  for(let time=Date.parse(series.startDay);time<=Date.parse(series.endDay);time+=86400000){
    const day=new Date(time).toISOString().slice(0,10),row=series.days.find(x=>x.day===day);assert.ok(row?.count>0);assert.equal(row.count,series.matches.filter(m=>m.day===day).length);
  }
  assert.equal(series.days.length,18);assert.equal(new Set(series.matches.map(m=>m.leagueId)).size,meta.leagues);
});
test("the selector preserves daily coverage, skips gaps and deduplicates source copies",()=>{
  const row=(id,day,priority=1)=>({id,home:"Home "+id,away:"Away "+id,kickoff:day+"T18:00:00Z",priority});
  const input=[row("a","2026-11-16"),row("b","2026-11-19"),row("c","2026-11-19"),row("d","2026-11-20"),row("e","2026-11-20"),row("old","2020-01-01")];
  const copy={...input[1],id:"alias",priority:0};
  const selected=e.selectDailySeries([...input,copy],4,Date.parse("2026-11-16T10:00:00Z"));assert.equal(selected.length,4);assert.deepEqual([...new Set(selected.map(m=>e.seriesDay(Date.parse(m.kickoff))))],["2026-11-19","2026-11-20"]);
  assert.throws(()=>e.selectDailySeries(input,10,Date.parse("2026-11-16")),/yeterli/);
});
test("without odds profitability stays unknown; assumptions have explicit expected win and loss amounts",()=>{
  const missing=e.profitScenario(.75,null,100);assert.equal(missing.expectedNet,null);assert.equal(missing.winNet,null);assert.equal(missing.lossNet,-100);assert.equal(missing.breakEven,1/.75);
  assert.equal(e.profitScenario(.75,2,100).expectedNet,50);assert.equal(e.profitScenario(.75,1.2,100).expectedNet<0,true);
  for(const args of [[0,2,100],[1,2,100],[NaN,2,100],[.5,1,100],[.5,2,0],[.5,Infinity,100],[.5,2,100001]])assert.equal(e.profitScenario(...args),null);
});
test("every frozen probability and last-five record reproduces with the current engine and archived source bytes",()=>{
  const archive=root+"/public/daily-series-sources-20261116.tar.gz";
  const manifest=JSON.parse(execFileSync("tar",["-xOzf",archive,"manifest.json"],{maxBuffer:4_000_000}));
  const contents=new Map();for(const source of manifest){
    const bytes=execFileSync("tar",["-xOzf",archive,source.file],{maxBuffer:4_000_000});assert.equal(createHash("sha256").update(bytes).digest("hex"),source.sha256);contents.set(source.url,bytes.toString("utf8"));
  }
  const feeds=new Map();for(const leagueId of new Set(series.matches.map(m=>m.leagueId))){
    const league=e.leagues.find(l=>l.id===leagueId),sources=series.sources.filter(s=>s.leagueId===leagueId);
    const fixtures=e.parseOpenMatchday(contents.get(sources.find(s=>s.url.includes("/fixtures_")).url),contents.get(sources.find(s=>s.url.includes("/results_")).url),league,2026,Date.parse(series.generatedAt));
    feeds.set(leagueId,{league,season:2026,fixtures,source:{name:"open-matchday",url:sources[0].url},fetchedAt:sources[0].fetchedAt});
  }
  for(const row of series.matches){
    const feed=feeds.get(row.leagueId),fixture=feed.fixtures.find(f=>f.id===row.fixtureId);assert.ok(fixture);assert.equal(fixture.score,null);
    const forecast=e.calculateForecast({fixture,feed},Date.parse(series.generatedAt)).forecast;assert.ok(forecast);
    assert.deepEqual([forecast.homeGoals,forecast.awayGoals],row.expectedGoals);assert.deepEqual([forecast.homeForm.last.map(x=>x.id),forecast.awayForm.last.map(x=>x.id)],row.history);
    const choices=e.matchRecommendations(e.recommendations(forecast,null,Date.parse(series.generatedAt)).filter(c=>c.p>=.60));assert.deepEqual(choices.map(c=>[c.market,c.p]),row.selections.map(c=>[c.market,c.p]));
  }
});
