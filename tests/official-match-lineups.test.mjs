import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
import {createRequire} from "node:module";

const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export {officialMatchLineup} from './app/analysis/official-match-lineups';
 export {MatchInsightsPanel} from './app/analysis/match-insights-panel';
 export {createElement} from 'react';export {renderToStaticMarkup} from 'react-dom/server';
`},bundle:true,platform:"node",format:"cjs",write:false});
const loaded={exports:{}};new Function("require","module","exports",outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
const {officialMatchLineup,MatchInsightsPanel,createElement,renderToStaticMarkup}=loaded.exports;
const candidate=()=>({fixture:{id:"tonight",home:"Besiktas",away:"H. Beer-Sheva",kickoff:"2026-11-26T17:45:00Z",score:null},
  feed:{league:{slug:"UEFA_1_europa-league",id:"uel",name:"UEFA Europa League",cup:true},fixtures:[]}});
const now=Date.parse("2026-11-26T17:46:00Z");

test("club-announced lineup provides both elevens and the published bench without fabricated athlete statistics",()=>{
  const data=officialMatchLineup(candidate(),now);
  assert.equal(data.source,"https://www.bjk.com.tr/tr/mac_merkezi/canli/27167");
  assert.deepEqual(data.starters.map(rows=>rows.length),[11,11]);
  assert.deepEqual(data.bench.map(rows=>rows.length),[12,11]);
  for(const [index,rows] of data.starters.entries())assert.equal(new Set([...rows,...data.bench[index]]).size,rows.length+data.bench[index].length);
  assert.equal(data.starters[0][0],"Doğan Alemdar");assert.equal(data.starters[1][0],"Marco Wolff");
  assert.ok(data.starters.flat().every(value=>typeof value==="string"));
  assert.equal("players" in data,false);assert.equal("probabilities" in data,false);
});

test("official lineup requires exact event, orientation, competition and observation cutoff",()=>{
  assert.equal(officialMatchLineup(candidate(),Date.parse("2026-11-26T17:03:00Z")),null);
  assert.equal(officialMatchLineup(candidate(),Date.parse("2026-11-26T17:45:07Z")),null);
  for(const change of [
    c=>{c.fixture.kickoff="2026-11-26T18:00:00Z";},
    c=>{[c.fixture.home,c.fixture.away]=[c.fixture.away,c.fixture.home];},
    c=>{c.feed.league.slug="UEFA_1_conference-league";},
    c=>{c.fixture.home="Besiktas Women";},
    c=>{c.fixture.home="Besiktas U19";},
  ]){const c=candidate();change(c);assert.equal(officialMatchLineup(c,now),null);}
});

test("official XI renders while ESPN is unavailable, with no made-up shot percentages",t=>{
  t.mock.method(Date,"now",()=>now);
  const html=renderToStaticMarkup(createElement(MatchInsightsPanel,{candidate:candidate(),upcoming:true}));
  assert.equal((html.match(/Kulübün doğruladığı ilk 11/g)??[]).length,2);
  assert.match(html,/Doğan Alemdar/);assert.match(html,/Marco Wolff/);
  assert.match(html,/Resmî yedekler/);assert.match(html,/Alexand/);
  assert.equal((html.match(/<td>—<\/td>/g)??[]).length,66);
  assert.doesNotMatch(html,/\d+[,.]?\d*%/);
});
