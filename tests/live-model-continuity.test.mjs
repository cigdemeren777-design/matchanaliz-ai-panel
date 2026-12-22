import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({stdin:{resolveDir:new URL("../",import.meta.url).pathname,contents:`
  export * from "./app/analysis/model.ts";
  export * from "./app/analysis/fixtures.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {calculateForecast,goalForecast,eventProbability,leagues}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} != ${b}`);
const kickoff=Date.parse("2026-11-14T18:00:00Z");
const fixture={id:"target",home:"Arsenal",away:"Chelsea",kickoff:new Date(kickoff).toISOString(),score:null};
const history=Array.from({length:40},(_,i)=>({id:"h"+i,
  home:i%2?"Opponent "+i:"Arsenal",away:i%2?"Chelsea":"Opponent "+i,
  kickoff:new Date(kickoff-(i+1)*86_400_000).toISOString(),score:[3,1]}));
const feed={league:leagues.find(item=>item.id==="en"),season:2026,fixtures:[...history,fixture]};
const pre=calculateForecast({fixture,feed},kickoff-1).forecast;

test("a result first observed after a forecast cutoff cannot enter its form or scoring rates",()=>{
  const latest={...history[0],score:[7,0],halfScore:[4,0]};
  const make=scoreObservedAt=>({...feed,fixtures:[{...latest,scoreObservedAt},...history.slice(1),fixture]});
  const before=calculateForecast({fixture,feed:make(new Date(kickoff).toISOString())},kickoff-1).forecast;
  assert.equal(before.leagueSample,history.length-1);
  assert.ok(!before.homeForm.last.some(row=>row.id===latest.id));
  const observed=calculateForecast({fixture,feed:make(new Date(kickoff-1).toISOString())},kickoff-1).forecast;
  assert.equal(observed.leagueSample,history.length);
  assert.notEqual(observed.homeGoals,before.homeGoals);
});

test("kickoff preserves pre-match team strength rather than replacing it with venue averages",()=>{
  const live={score:[0,0],minute:0,source:"Manuel",observedAt:kickoff};
  const forecast=calculateForecast({fixture:{...fixture,live},feed},kickoff).forecast;
  assert.equal(pre.basis,"claude");
  assert.equal(forecast.basis,pre.basis);
  close(forecast.homeGoals,pre.homeGoals);
  close(forecast.awayGoals,pre.awayGoals);
  // The live engine intentionally uses independent remaining-goal processes;
  // compare against that conditioning, not the pre-match low-score correction.
  const expected=goalForecast(pre.homeGoals,pre.awayGoals,live,0,pre.halfShare);
  for (const market of ["home","draw","away","over-2.5","btts"])
    close(eventProbability(forecast,[market]),eventProbability(expected,[market]));
});

test("later live forecasts condition the same scoring rates on elapsed time and observed score",()=>{
  const now=kickoff+75*60_000;
  const live={score:[1,0],halfTime:[0,0],minute:60,source:"Manuel",observedAt:now};
  const forecast=calculateForecast({fixture:{...fixture,live},feed},now).forecast;
  close(forecast.homeGoals,1+pre.homeGoals*(1-pre.halfShare)*30/45);
  close(forecast.awayGoals,pre.awayGoals*(1-pre.halfShare)*30/45);
  assert.ok(forecast.distribution.every(cell=>cell.home>=1&&cell.away>=0));
  close(eventProbability(forecast,["home"])+eventProbability(forecast,["draw"])+eventProbability(forecast,["away"]),1);
});

test("the league rate calibration preserves the expected first-half total and live kickoff continuity",()=>{
  const release=Date.parse("2026-11-30T00:00:00Z");
  const start=release+18*3_600_000;
  const target={...fixture,kickoff:new Date(start).toISOString()};
  const input={fixture:target,feed:{...feed,fixtures:[...history,target]}};
  const before=calculateForecast(input,release-1).forecast;
  const after=calculateForecast(input,start-1).forecast;
  assert.equal(before.goalCalibration,undefined);
  assert.match(after.goalCalibration,/v121/);
  assert.notEqual(eventProbability(before,["x2"]),eventProbability(after,["x2"]));
  const firstTotal=forecast=>forecast.periods[0].rates.reduce((a,b)=>a+b,0);
  close(firstTotal(before),firstTotal(after));
  close(eventProbability(after,["home"])+eventProbability(after,["x2"]),1);
  const live={score:[0,0],minute:0,source:"Manuel",observedAt:start};
  const atKickoff=calculateForecast({...input,fixture:{...target,live}},start).forecast;
  close(atKickoff.homeGoals,after.homeGoals);
  close(atKickoff.awayGoals,after.awayGoals);
  close(firstTotal(atKickoff),firstTotal(after));
  const neutral=calculateForecast({...input,fixture:{...target,neutral:true}},start-1).forecast;
  assert.equal(neutral.goalCalibration,undefined);
});
