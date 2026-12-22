import assert from 'node:assert/strict';import test from 'node:test';import {build} from 'esbuild';import {createRequire} from 'node:module';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {CountPanel,CountMetric} from './app/analysis/count-panel';
export {automaticCountLines} from './app/analysis/automatic-count-lines';export {poissonCountOver} from './app/analysis/count-model';
export const renderPanel=props=>renderToStaticMarkup(React.createElement(CountPanel,props));
export const renderMetric=props=>renderToStaticMarkup(React.createElement(CountMetric,props));
`},bundle:true,platform:'node',format:'cjs',write:false});
const loaded={exports:{}};new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
const {automaticCountLines,poissonCountOver,renderPanel,renderMetric}=loaded.exports;
const now=Date.parse('2026-11-17T00:00:00Z'),fixture={home:'Arsenal',away:'Chelsea',kickoff:'2026-11-18T18:00:00Z',score:null};
const probability=line=>poissonCountOver(3.06,line);
const snapshot={status:'ready',mode:'prematch',fetchedAt:now,event:{id:123,...fixture},markets:[{statusVerified:true,outcomes:[{marketId:'count:corners:over:9.5',odd:1.9},{marketId:'count:corners:under:9.5',odd:1.9}]}]};
test('automatic analysis scenarios need no manual line, probabilities reconcile and central row avoids extreme percentage ranking',()=>{
 const result=automaticCountLines('cards',probability,fixture,null,now);
 assert.equal(result.bookmaker,false);assert.ok(result.central);assert.ok(result.rows.length>1);
 assert.equal(result.central.line,2.5);
 result.rows.forEach(row=>assert.ok(Math.abs(row.over+row.under-1)<1e-12));
 for(let i=1;i<result.rows.length;i++)assert.ok(result.rows[i].over<=result.rows[i-1].over);
 assert.equal(automaticCountLines('cards',()=>undefined,fixture,null,now).rows.length,0);
});
test('only fresh open matched prematch corner markets supply real lines; card points never enter count analysis',()=>{
 const result=automaticCountLines('corners',probability,fixture,snapshot,now);
 assert.equal(result.bookmaker,true);assert.deepEqual(result.rows.map(r=>r.line),[9.5]);
 for(const bad of [{...snapshot,fetchedAt:now-60001},{...snapshot,mode:'live'},{...snapshot,event:{...snapshot.event,home:'Chelsea',away:'Arsenal'}},{...snapshot,markets:[{...snapshot.markets[0],statusVerified:false}]},{...snapshot,status:'unavailable'}])assert.equal(automaticCountLines('corners',probability,fixture,bad,now).bookmaker,false);
 assert.equal(automaticCountLines('corners',probability,fixture,snapshot,Date.parse(fixture.kickoff)).bookmaker,false);
 assert.equal(automaticCountLines('cards',probability,fixture,snapshot,now).bookmaker,false);
});
test('all four panels render without statistic selectors or manual inputs, with honest unavailable state',()=>{
 const candidate={fixture,feed:{league:{slug:'unsupported'}}};
 const html=renderPanel({candidate});
 for(const label of ['Sarı + kırmızı kart adedi','İlk yarı kart adedi','Maç korneri','İlk yarı korneri'])assert.ok(html.includes(label+' otomatik tahmin'));
 assert.ok(!/<input|<select|<textarea/.test(html));assert.ok(!html.includes('Elle veri gir'));
 assert.match(html,/olasılık hesaplanmadı/);assert.ok(!html.includes('automatic-count-summary'));
});
test('verified history automatically yields predictions for cards and corners including first-half data',()=>{
 const record=i=>({id:String(i),home:'Arsenal',away:'Chelsea',kickoff:`2026-11-${String(10-i).padStart(2,'0')}T12:00:00Z`,yellow:[1,2],red:[0,0],cardsFirstHalf:2,corners:[5,4],cornersFirstHalf:4,firstHalfByTeam:[2,2],crosses:null,blocks:null,firstHalfBlocks:null,crossChances:[],directCrossCorners:[]});
 const records=Array.from({length:5},(_,i)=>record(i));
 const history={status:'ready',teams:[records,records],recent:[records.map(stats=>({...stats,side:0,stats})),records.map(stats=>({...stats,side:1,stats}))]};
 const candidate={fixture,feed:{league:{slug:'unsupported'}}};
 for(const kind of ['cards','cardsFirstHalf','corners','cornersFirstHalf']){
  const html=renderMetric({candidate,kind,history,supported:true,reload:()=>{}});
  assert.match(html,/automatic-count-summary.*[0-9],[0-9] (Üst|Alt).*%[0-9].*Model çizgisi/);assert.match(html,/alt üst olasılıkları/);assert.ok(!/<input|<select/.test(html));
 }
});
test('loading a supported feed does not announce that its data is insufficient',()=>{
 const base={candidate:{fixture,feed:{league:{slug:'ENG_1_premier-league'}}},kind:'cardsFirstHalf',supported:true,reload:()=>{}};
 const loading=renderMetric(base);
 assert.match(loading,/istatistikleri taranıyor/);
 assert.doesNotMatch(loading,/olasılık hesaplanmadı/);
 const completed=renderMetric({...base,history:{status:'ready'}});
 assert.match(completed,/olasılık hesaplanmadı/);
 assert.doesNotMatch(completed,/istatistikleri taranıyor/);
});
