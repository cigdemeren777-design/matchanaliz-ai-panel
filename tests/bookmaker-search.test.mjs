import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {RecommendationDetails,matchedListing} from './app/analysis/recommendation-panel';
export {matchedListing};export const render=(row,event)=>renderToStaticMarkup(React.createElement(RecommendationDetails,{row,bookmakerEvent:event,showMatch:true,now:Date.parse('2026-11-17T01:00:00Z')}));
`},bundle:true,platform:'node',format:'cjs',write:false});
const loaded={exports:{}};new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
const {render,matchedListing}=loaded.exports;
const kickoff='2026-11-17T19:45:00Z';
const row=(home,away)=>({forecast:{fixture:{home,away,kickoff},feed:{fixtures:[],league:{name:'UEFA Uluslar Ligi'}},homeForm:{last:[]},awayForm:{last:[]}},market:'under-2.5',p:.64,odd:null,reasons:[]});
test('matched Turkish bulletin names are the primary heading and individually copyable search terms',()=>{
 for(const [home,away,trHome,trAway] of [['Poland','Sweden','Polonya','İsveç'],['Ukraine','Georgia','Ukrayna','Gürcistan']]){
  const event={id:123,home:trHome,away:trAway,kickoff};
  assert.equal(matchedListing({home,away,kickoff},event),event);
  const html=render(row(home,away),event);
  assert.ok(html.includes(`<h4>${trHome} – ${trAway}</h4>`));
  assert.ok(html.includes(`aria-label="${trHome} adını kopyala"`));
  assert.ok(html.includes(`aria-label="${trAway} adını kopyala"`));
  assert.ok(html.includes(`İstatistik kaynağındaki ad: ${home} – ${away}`));
  assert.match(html,/tüm filtreleri temizle/);
 }
});
test('wrong date, reversed venue and unrelated event cannot supply provider names or copy terms',()=>{
 const fixture={home:'Poland',away:'Sweden',kickoff};
 for(const event of [{id:1,home:'İsveç',away:'Polonya',kickoff},{id:1,home:'Polonya',away:'İsveç',kickoff:'2026-11-18T19:45:00Z'},{id:1,home:'Ukrayna',away:'Gürcistan',kickoff}]){
  assert.equal(matchedListing(fixture,event),undefined);
  const html=render(row('Poland','Sweden'),event);
  assert.match(html,/<h4>Poland – Sweden<\/h4>/);
  assert.ok(!html.includes('adını kopyala'));
 }
});
test('analysis-only rows preserve source names without suggesting a verified app listing',()=>{
 const html=render(row('Poland','Sweden'));
 assert.match(html,/<h4>Poland – Sweden<\/h4>/);
 assert.ok(!html.includes('İddaa’da bu adla ara'));
});
