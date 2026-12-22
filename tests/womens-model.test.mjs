import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({entryPoints:[new URL("../app/analysis/womens-model.ts",import.meta.url).pathname],bundle:true,platform:"node",format:"esm",write:false});
const {womensGoalRates,womensChampionsLeagueSlug,womensModelName}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const day=86_400_000,cutoff=Date.parse("2026-11-01T12:00:00Z");
// Synthetic, women-scoped model-contract fixtures; not claims of real results.
const feed=()=>({league:{id:"uefa_w_champions-league",slug:womensChampionsLeagueSlug,name:"Kadınlar Şampiyonlar Ligi",country:"Avrupa",cup:true},season:2026,
  source:{name:"Synthetic verified-normal-time contract",url:"https://example.test/women"},fetchedAt:new Date(cutoff).toISOString(),
  fixtures:Array.from({length:30},(_,i)=>({id:"women-"+i,home:i%2?"Arsenal":"Other",away:i%3?"Chelsea":"Rival",
    kickoff:new Date(Date.parse("2026-10-01T12:00:00Z")+i*day).toISOString(),score:[2,1],regularTimeVerified:true}))});
const rates=(value,at=cutoff)=>womensGoalRates(value,"Arsenal","Chelsea",at);

test("women-only raw venue rates use the supplied competition history and no men's prior",()=>{
  const source=feed(),result=rates(source);
  assert.equal(result.model,womensModelName);
  assert.deepEqual([result.homeGoals,result.awayGoals],[2,1]);
  assert.deepEqual(result.leagueGoals,[2,1]);
  assert.equal(result.leagueSample,30);assert.equal(result.homeSample,15);assert.equal(result.awaySample,20);
  assert.equal(result.homeTeamSample,15);assert.equal(result.awayTeamSample,20);
  assert.ok(result.history.every(row=>row.regularTimeVerified===true&&row.id.startsWith("women-")));
  assert.equal(result.history[0].id,"women-29");
  assert.equal("periods" in result,false);assert.equal("rho" in result,false);
  const men={...source,league:{...source.league,slug:"UEFA_1_champions-league"}};
  assert.equal(rates(men),null,"same bare club names do not admit a men's competition feed");
  men.fixtures.forEach(row=>row.score=[19,18]);
  const independent=rates(feed());assert.deepEqual([independent.homeGoals,independent.awayGoals],[2,1]);
});

test("women's model requires thirty verified matches, five per team and three in the relevant venue",()=>{
  const short=feed();short.fixtures.pop();assert.equal(rates(short),null);
  const unverified=feed();delete unverified.fixtures[0].regularTimeVerified;assert.equal(rates(unverified),null);
  const badScore=feed();badScore.fixtures[0].score=[2,null];assert.equal(rates(badScore),null);
  const fewTeam=feed();let left=4;
  fewTeam.fixtures.forEach(row=>{if(row.home==="Arsenal"&&left-->0)return;if(row.home==="Arsenal")row.home="Other";});
  assert.equal(rates(fewTeam),null);
  const fewVenue=feed();let home=0,away=0;
  fewVenue.fixtures.forEach(row=>{if(row.home!=="Arsenal")return;if(home++<2)return;row.home="Other";if(away++<3)row.away="Arsenal";});
  assert.equal(rates(fewVenue),null);
});

test("cutoff keeps exact two-hour completion and date-only forty-eight-hour delays",()=>{
  const exact=feed();exact.fixtures[0].kickoff=new Date(cutoff-2*3_600_000).toISOString();
  assert.equal(rates(exact).leagueSample,30);
  exact.fixtures[0].kickoff=new Date(cutoff-2*3_600_000+1).toISOString();assert.equal(rates(exact),null);
  const dateOnly=feed();dateOnly.fixtures[0].dateOnly=true;
  dateOnly.fixtures[0].kickoff=new Date(cutoff-48*3_600_000).toISOString();assert.equal(rates(dateOnly).leagueSample,30);
  dateOnly.fixtures[0].kickoff=new Date(cutoff-48*3_600_000+1).toISOString();assert.equal(rates(dateOnly),null);
  const later=feed();later.fixtures.push({...later.fixtures[0],id:"future",kickoff:new Date(cutoff+day).toISOString(),score:[20,20]});
  assert.deepEqual([rates(later).homeGoals,rates(later).awayGoals],[2,1]);
});

test("women's history freshness and physical duplicates cannot inflate the training sample",()=>{
  const source=feed(),latest=Math.max(...source.fixtures.map(row=>Date.parse(row.kickoff)));
  assert.ok(rates(source,latest+28*day));assert.equal(rates(source,latest+28*day+1),null);
  const duplicate=feed();duplicate.fixtures.push({...duplicate.fixtures[0],id:"duplicate-alias"});
  assert.equal(rates(duplicate).leagueSample,30);
  duplicate.fixtures.at(-1).score=[3,1];assert.equal(rates(duplicate),null);
  const reused=feed();reused.fixtures[1].id=reused.fixtures[0].id;assert.equal(rates(reused),null);
});

test("invalid or numerically unsupported rates fail closed instead of clipping women's scores",()=>{
  const source=feed();source.fixtures.forEach(row=>row.score=[0,0]);assert.equal(rates(source),null);
  const extreme=feed();extreme.fixtures.forEach(row=>row.score=[row.home==="Arsenal"?20:1,1]);
  assert.equal(rates(extreme),null,"raw expectation above the existing score-grid support is not capped to six");
  assert.equal(rates(feed(),NaN),null);
  assert.equal(womensGoalRates(feed(),"Arsenal","Arsenal",cutoff),null);
});
