import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({stdin:{resolveDir:new URL("../",import.meta.url).pathname,contents:`
  export * from "./app/analysis/ratings.ts";
  export * from "./app/analysis/model.ts";
  export * from "./app/analysis/fixtures.ts";`},
  bundle:true,platform:"node",format:"esm",write:false});
const {goalRates,priorAvailableAt,calculateForecast,fixtureStatus,leagues}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const row=(id,kickoff,score=[2,1])=>({id,kickoff,home:"Arsenal",away:"Chelsea",score});

test("frozen May 2026 strength cannot leak into earlier forecasts",()=>{
  const before=Date.parse("2026-04-01T12:00:00Z");
  const rows=[row("old","2026-03-20T12:00:00Z")];
  assert.equal(goalRates(rows,"Arsenal","Chelsea","ENG_1_premier-league",before).basis,"season");
  assert.equal(goalRates([],"Arsenal","Chelsea","ENG_1_premier-league",before),null);
  assert.equal(goalRates([],"Arsenal","Chelsea","ENG_1_premier-league",priorAvailableAt).basis,"history");
});

test("frozen history is not counted twice and later or unfinished games have no influence",()=>{
  const cutoff=Date.parse("2026-11-14T12:00:00Z");
  const current=[row("recent","2026-11-01T12:00:00Z")];
  const reference=goalRates(current,"Arsenal","Chelsea","ENG_1_premier-league",cutoff);
  const polluted=[...current,row("frozen","2026-05-20T12:00:00Z",[20,0]),
    row("future","2026-11-15T12:00:00Z",[20,0]),row("not-finished","2026-11-14T11:00:00Z",[20,0])];
  assert.deepEqual(goalRates(polluted,"Arsenal","Chelsea","ENG_1_premier-league",cutoff),reference);
  assert.deepEqual(goalRates([...polluted].reverse(),"Arsenal","Chelsea","ENG_1_premier-league",cutoff),reference);
});

test("historical seasons use the validated cold-strength model instead of a year-specific bypass",()=>{
  const kickoff="2025-11-14T18:00:00Z",cutoff=Date.parse(kickoff)-1;
  const history=Array.from({length:40},(_,i)=>({id:"history-"+i,
    kickoff:new Date(cutoff-(i+1)*86_400_000).toISOString(),
    home:i%2?"Opponent "+i:"Arsenal",away:i%2?"Chelsea":"Opponent "+i,score:[2,1]}));
  const fixture={id:"target",home:"Arsenal",away:"Chelsea",kickoff,score:null};
  const feed={league:leagues.find(item=>item.slug==="ENG_1_premier-league"),season:2025,fixtures:[...history,fixture]};
  const expected=goalRates(history,fixture.home,fixture.away,feed.league.slug,cutoff);
  const forecast=calculateForecast({fixture,feed},cutoff).forecast;
  assert.equal(expected.basis,"season");
  assert.equal(forecast.basis,"claude");
  assert.equal(forecast.homeGoals,expected.home);
  assert.equal(forecast.awayGoals,expected.away);
});

test("confirmed dates without clocks extend goal coverage without early result leakage",()=>{
  const fixture={...row("date-only","2026-11-27T00:00:00.000Z",null),dateOnly:true};
  const at=Date.parse("2026-11-27T12:00:00Z");
  const known=Array.from({length:30},(_,i)=>({...row("known-"+i,new Date(Date.UTC(2026,10,24-i)).toISOString()),dateOnly:true}));
  const tooLate={...row("too-late","2026-11-25T00:00:00.000Z",[12,0]),dateOnly:true};
  const league=leagues.find(item=>item.slug==="POL_1_ekstraklasa");
  const predict=rows=>calculateForecast({fixture,feed:{league,season:2026,fixtures:rows}},at).forecast;
  assert.equal(fixtureStatus(fixture,at),"date-only");
  const baseline=predict(known),withLateScore=predict([...known,tooLate]);
  assert.equal(baseline.latestScoreDateOnly,true);
  assert.equal(baseline.leagueSample,30);
  assert.equal(withLateScore.homeGoals,baseline.homeGoals);
  assert.equal(withLateScore.leagueSample,30);
});

test("thin venue samples can use five matches per team from both venues in the same league",()=>{
  const kickoff="2026-11-27T19:00:00Z",at=Date.parse(kickoff)-1;
  const league=leagues.find(item=>item.slug==="ENG_6_national-league-south");
  const fixture={id:"target",home:"Folkestone",away:"Dover",kickoff,score:null};
  const history=Array.from({length:40},(_,i)=>({id:String(i),kickoff:new Date(at-(i+1)*86_400_000).toISOString(),score:[2,1],
    home:i<2?fixture.home:i<5?"Opponent":i<10?"Other":"Home "+i,
    away:i>=2&&i<5?fixture.home:i>=5&&i<10?fixture.away:"Away "+i}));
  const evaluate=fixtures=>calculateForecast({fixture,feed:{league,season:2026,fixtures}},at).forecast;
  const fallback=evaluate(history);
  assert.deepEqual(fallback.leagueTeamSample,[5,5]);
  assert.equal(fallback.homeSample,2);
  assert.equal(fallback.basis,"poisson");
  assert.equal(evaluate(history.filter(row=>row.id!=="4")),null);
});
