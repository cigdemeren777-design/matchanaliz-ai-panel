import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles} = await build({
  entryPoints:[new URL("../app/analysis/match-integrity.ts",import.meta.url).pathname],
  bundle:true,platform:"node",format:"esm",write:false,
});
const {matchIntegrityHistory} = await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64")
);

const fixture={id:"selected",kickoff:"2026-11-23T20:00:00Z",home:"Alpha",away:"Beta",score:[6,0]};
const row=(id,day,home,away,score,extra={})=>({
  id,kickoff:`2026-11-${day}T20:00:00Z`,home,away,score,...extra,
});
const candidate=(fixtures,league={cup:false})=>({fixture,feed:{league,fixtures}});
const now=Date.parse("2026-11-24T20:00:00Z");

test("historical figures use earlier completed games and distinguish absent half-time data",()=>{
  const decisive=row("first",20,"Alpha","Gamma",[5,1],{halfScore:[0,1]});
  const result=matchIntegrityHistory(candidate([
    fixture, {...fixture,id:"copied-selected"}, decisive, {...decisive,id:"duplicate"},
    row("second",21,"Beta","Delta",[1,0],{halfScore:[1,1]}),
    row("future",24,"Alpha","Delta",[9,0]),
    row("unplayed",22,"Alpha","Beta",null),
    row("other-stage",20,"Alpha","Beta",[9,0],{division:"other"}),
    row("disputed-a",19,"Gamma","Delta",[1,0]),
    row("disputed-b",19,"Gamma","Delta",[0,1]),
  ]),now);
  assert.deepEqual(result.league,{matches:2,largeMargin:1,highScoring:1,halfTimeKnown:1,comebackWins:1});
  assert.equal(result.home.matches,1);
  assert.equal(result.away.halfTimeKnown,0);
});

test("cup scores require explicit normal-time verification",()=>{
  const completed=row("cup",20,"Alpha","Gamma",[4,0]);
  assert.equal(matchIntegrityHistory(candidate([completed],{cup:true}),now).league.matches,0);
  assert.equal(matchIntegrityHistory(candidate([{...completed,regularTimeVerified:true}],{cup:true}),now).league.matches,1);
});
