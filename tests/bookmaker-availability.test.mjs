import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export {readRecommendationOdds,splitRecommendationAvailability} from './app/analysis/recommendation-data';
 export {matchedIddaaFixture} from './app/analysis/iddaa-odds';
`},bundle:true,platform:"node",format:"esm",write:false});
const {readRecommendationOdds,splitRecommendationAvailability,matchedIddaaFixture}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const now=Date.parse("2026-11-16T08:00:00Z"),fixture={id:"target",home:"Fenerbahçe",away:"Galatasaray",kickoff:"2026-11-16T18:00:00Z"};
const event={id:123,home:"FB",away:"GS",kickoff:fixture.kickoff};
const row=(market,odd=2)=>({market,p:.6,odd,observedAt:now,forecast:{fixture}});

test("current prices without the matching source event identity fail the HTTP boundary",async t=>{
  t.mock.method(Date,"now",()=>now);
  const valid={status:"ready",mode:"prematch",fetchedAt:now,serverNow:now,minimumSelections:1,eventId:event.id,event,markets:[{outcomes:[{marketId:"home",odd:2}]}]};
  let body=valid;t.mock.method(globalThis,"fetch",async()=>Response.json(body));
  assert.equal((await readRecommendationOdds({fixture},new AbortController().signal)).event.id,event.id);
  for(const patch of [{event:undefined},{eventId:999},{event:{...event,id:0}},{event:{...event,home:"GS",away:"FB"}},{event:{...event,home:"Fenerbahçe II"}},{event:{...event,kickoff:"2026-11-16T18:06:00Z"}}]){
    body={...valid,...patch};await assert.rejects(readRecommendationOdds({fixture},new AbortController().signal),/maç.*doğrulanamadı/);
  }
});

test("bookmaker lists keep missing, expired and wrong-event rows explicitly analysis-only",()=>{
  const current=row("home"),unpriced=row("under-2.5",null),expired={...row("away"),observedAt:now-60001};
  const other=row("draw"),otherFixture={...other,forecast:{fixture:{...fixture,id:"other",home:"Other Team"}}};
  const result=splitRecommendationAvailability([{bookmakerEvent:event,recommendations:[current,unpriced,expired,otherFixture]}],now);
  assert.deepEqual(result.sportsbook,[current]);assert.deepEqual(result.analysisOnly,[unpriced,expired,otherFixture]);
  const unknown=splitRecommendationAvailability([{recommendations:[current]}],now);assert.equal(unknown.sportsbook.length,0);assert.deepEqual(unknown.analysisOnly,[current]);
  assert.equal(splitRecommendationAvailability([{bookmakerEvent:event,recommendations:[current]}],Date.parse(fixture.kickoff)).sportsbook.length,0);
});

test("source names retain search aliases while another venue or kickoff cannot be substituted",()=>{
  assert.equal(matchedIddaaFixture(event,fixture.home,fixture.away,Date.parse(fixture.kickoff)),true);
  assert.equal(matchedIddaaFixture(event,fixture.away,fixture.home,Date.parse(fixture.kickoff)),false);
  assert.equal(matchedIddaaFixture(event,fixture.home,fixture.away,Date.parse(fixture.kickoff)+360000),false);
});
