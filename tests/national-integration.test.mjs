import assert from 'node:assert/strict';import test from 'node:test';import {build} from 'esbuild';import {createRequire} from 'node:module';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export {calculateForecast,eventProbability,marketAvailable} from './app/analysis/model';export {leagues} from './app/analysis/fixtures';export {readInternationalLeague} from './app/analysis/international-source';export {attachNationalHistory} from './app/analysis/national-history';export {recommendationEvidence} from './app/analysis/recommendation-evidence';export {default as archive} from './app/data/national-history.json';`},bundle:true,platform:'node',format:'esm',write:false});
const e=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=Date.parse('2026-11-16T22:55:00Z'),league=e.leagues.find(l=>l.slug==='INTL_concacaf-nations');
async function feed(){return e.attachNationalHistory(await e.readInternationalLeague(league,2026,async()=>{throw new Error('offline');},now),e.archive,now);}
test('Canada Guatemala produces independent score probabilities from verified national history after midnight',async()=>{
 const source=await feed(),fixture=source.fixtures[0],result=e.calculateForecast({fixture,feed:source},now);
 assert.ok(result.forecast,result.reason);const f=result.forecast;assert.equal(f.basis,'national');assert.match(f.modelName,/deneysel/);
 assert.ok(f.homeSample>=5&&f.awaySample>=5&&f.leagueSample>=30);assert.equal(f.homeForm.last.length,5);assert.equal(f.awayForm.last.length,5);
 assert.ok(Math.abs(['home','draw','away'].reduce((n,m)=>n+e.eventProbability(f,[m]),0)-1)<1e-10);
 assert.ok(e.eventProbability(f,['home'])>0&&e.eventProbability(f,['home'])<1);
 assert.equal(e.marketAvailable(f,'iy-home'),false);assert.equal(e.marketAvailable(f,'over-2.5'),true);assert.equal(f.setPieces,null);
 const evidence=e.recommendationEvidence(f,'over-2.5',now);assert.ok(evidence.teams.every(t=>t.sample===5));
 assert.ok(evidence.teams.flatMap(t=>t.records).some(r=>r.dateOnly));
 assert.ok(source.fixtures.every(row=>row.score===null));assert.ok(source.nationalRecords.every(row=>row.regularTimeVerified));
 assert.ok(JSON.stringify(source).length<2_000_000,'feed must fit the existing public source reader');
});
test('international prediction still abstains for missing or untrusted history and unknown neutral venue',async()=>{
 const source=await feed(),fixture=source.fixtures[0];
 const absent={...source,nationalRecords:[]};assert.equal(e.calculateForecast({fixture,feed:absent},now).forecast,null);
 assert.equal(e.calculateForecast({fixture:{...fixture,neutral:undefined},feed:source},now).forecast,null);
 const poisoned={...source,nationalRecords:source.nationalRecords.map(row=>({...row,regularTimeVerified:false}))};assert.equal(e.calculateForecast({fixture,feed:poisoned},now).forecast,null);
 const f=e.calculateForecast({fixture,feed:source},now).forecast;
 const future={...source.nationalRecords[0],id:'future',kickoff:'2026-11-17T00:00:00Z',score:[30,0]};
 const later=e.calculateForecast({fixture,feed:{...source,nationalRecords:[...source.nationalRecords,future]}},now).forecast;
 assert.equal(later.homeGoals,f.homeGoals);assert.equal(later.awayGoals,f.awayGoals);
});
test('neutral national evidence keeps team score orientation, excludes venue splits and links actual history sources',async()=>{
 const source=await feed(),fixture=source.fixtures[0],f=e.calculateForecast({fixture,feed:source},now).forecast;
 assert.ok(f);
 const evidence=e.recommendationEvidence(f,'home',now),canada=evidence.teams.find(t=>t.name==='Canada');
 const morocco=canada.records.find(r=>r.opponent==='Morocco');
 assert.equal(morocco.venue,'neutral');assert.equal(canada.gf,6);assert.equal(canada.ga,6);
 assert.equal(canada.venueSample,2);assert.equal(canada.venueGf,3);assert.equal(canada.venueGa,0);
 assert.ok(evidence.support.some(line=>line.startsWith('Canada:')&&line.includes('3 galibiyet')));
 assert.equal(evidence.sourceUrl,source.nationalHistory.source);assert.equal(evidence.source,'Milli takım normal süre geçmişi');
 assert.notEqual(evidence.sourceUrl,source.source.url);
 const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`
  import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
  import {RecommendationDetails} from './app/analysis/recommendation-panel';
  export const render=(row,now)=>renderToStaticMarkup(React.createElement(RecommendationDetails,{row,now}));
 `},bundle:true,platform:'node',format:'cjs',write:false});
 const loaded={exports:{}};new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
 const html=loaded.exports.render({forecast:f,market:'home',family:'Maç sonucu',p:.5,odd:null,reasons:[]},now);
 assert.match(html,/<td>Tarafsız<\/td>/);assert.ok(html.includes(`href="${source.nationalHistory.source}"`));
 assert.ok(html.includes('https://www.canadasoccer.com/match/6753/'));
});
test('history attachment retains older records for an archive-specific four-year model cutoff',async()=>{
 const source=await feed(),old=e.archive.records.find(row=>row.kickoff<'2022-01-01'&&row.nationalTrainingEligible);
 assert.ok(old);assert.ok(source.nationalRecords.some(row=>row.id===old.id));
 const oldCutoff=Date.parse('2024-01-01T12:00:00Z');
 const historical=e.attachNationalHistory(source,e.archive,oldCutoff);
 assert.ok(historical.nationalRecords.some(row=>row.id===old.id));
 assert.ok(historical.nationalRecords.every(row=>Date.parse(row.kickoff)+(row.dateOnly?48:2)*3_600_000<=oldCutoff));
});
