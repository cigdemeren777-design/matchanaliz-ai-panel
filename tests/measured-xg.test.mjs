import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({
  stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
    export {measuredMatchXg} from "./app/analysis/measured-xg";
    export {answerQuestion} from "./app/analysis/questions";
    export {resolveFinishedLockedFixture} from "./app/analysis/tracking";
    export {default as snapshot} from "./app/data/measured-xg-december.json";
  `},bundle:true,platform:"node",format:"esm",write:false,
});
const {measuredMatchXg,answerQuestion,snapshot,resolveFinishedLockedFixture}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const en=snapshot.leagues["ENG_1_premier-league"];
const feed={season:2026,league:{slug:"ENG_1_premier-league",name:"Premier League"}};
const now=Date.parse("2026-12-09T21:00:00Z");

test("completed matches expose matched xG with its pinned source and long provider names",()=>{
  const fixture={id:"current-provider-fixture",home:"Hull City",away:"Manchester United",kickoff:"2026-08-22T11:30:00Z",score:[2,0]};
  const candidate={fixture,feed:{...feed,fixtures:[fixture]}};
  const evidence=measuredMatchXg(candidate,now);
  assert.deepEqual(evidence,{values:[1.01,1.83],source:en.source});
  const answer=answerQuestion("Hull City maç xG",[{analysis:{candidate,forecast:null},forecast:null,news:null,scenario:null}],null,"");
  assert.ok(answer.some(line=>line.includes("1,01")&&line.includes("1,83")&&line.includes("Football-Data")));
});

test("a known finished clock pair can settle an early lock while preserving the locked fixture identity",()=>{
  const row=en.rows.find(r=>r.sourceKickoff);
  const fixture={...row,id:"known-id",kickoff:row.sourceKickoff};
  const currentFeed={...feed,fixtures:[fixture]};
  const locked={...row,fixtureId:fixture.id};
  const before=Math.min(Date.parse(row.kickoff),Date.parse(row.sourceKickoff));
  assert.equal(resolveFinishedLockedFixture(currentFeed,locked,before-1,now),fixture);
  assert.equal(resolveFinishedLockedFixture(currentFeed,locked,before,now),null);
  assert.equal(resolveFinishedLockedFixture(currentFeed,{...locked,fixtureId:"other-id"},before-1,now),null);
  assert.equal(resolveFinishedLockedFixture({...currentFeed,fixtures:[{...fixture,score:[8,7]}]},locked,before-1,now),null);
  assert.equal(resolveFinishedLockedFixture({...currentFeed,fixtures:[{...fixture,score:null}]},locked,before-1,now),null);
  assert.equal(resolveFinishedLockedFixture({...currentFeed,fixtures:[fixture,{...fixture}]},locked,before-1,now),null);
});

test("only an explicitly recorded source-clock alternate can match a completed game",()=>{
  const row=en.rows.find(r=>r.sourceKickoff);
  assert.ok(row);
  const fixture={...row,id:"openliga-compatible-id",kickoff:row.sourceKickoff};
  assert.deepEqual(measuredMatchXg({fixture,feed},now)?.values,row.xg);
  assert.equal(measuredMatchXg({fixture:{...fixture,kickoff:new Date(Date.parse(row.kickoff)+30*60_000).toISOString()},feed},now),null);
  assert.equal(measuredMatchXg({fixture:{...fixture,home:row.away,away:row.home},feed},now),null);
  assert.equal(measuredMatchXg({fixture:{...fixture,score:[row.score[0]+1,row.score[1]]},feed},now),null);
  assert.equal(measuredMatchXg({fixture:{...fixture,score:null},feed},now),null);
  assert.equal(measuredMatchXg({fixture,feed},Date.parse(fixture.kickoff)+60*60_000),null);
  assert.equal(measuredMatchXg({fixture:{...fixture,scoreObservedAt:"2026-12-10T00:00:00Z"},feed},now),null);
  assert.equal(measuredMatchXg({fixture,feed:{...feed,season:2027}},now),null);
});

test("each published xG row is unique and has finite source values",()=>{
  for(const [slug,league] of Object.entries(snapshot.leagues)){
    const candidateFeed={...feed,league:{slug}};
    assert.match(league.source,/^https:\/\/raw\.githubusercontent\.com\/Char2mant\/futbol-veri-aynasi\/[0-9a-f]{40}\//);
    for(const fixture of league.rows){
      assert.ok(fixture.xg.length===2&&fixture.xg.every(n=>Number.isFinite(n)&&n>=0&&n<=15));
      assert.deepEqual(measuredMatchXg({fixture,feed:candidateFeed},now)?.values,fixture.xg);
      if(fixture.sourceKickoff){
        const shifted={...fixture,kickoff:fixture.sourceKickoff,id:"result-id"};
        const start=Math.min(Date.parse(fixture.kickoff),Date.parse(fixture.sourceKickoff));
        assert.equal(resolveFinishedLockedFixture({...candidateFeed,fixtures:[shifted]},
          {...fixture,fixtureId:shifted.id},start-1,now),shifted);
      }
    }
  }
});
