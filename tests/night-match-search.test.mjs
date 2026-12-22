import assert from 'node:assert/strict';import test from 'node:test';import {build} from 'esbuild';import {createRequire} from 'node:module';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`
export {readInternationalLeague,officialConcacafFixtures} from './app/analysis/international-source';export {leagues,sameTeam,searchFixtures} from './app/analysis/fixtures';
export {nightMatchSearch} from './app/analysis/manual-coupon-selection';export {inGenerationScope} from './app/analysis/recommendations';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';import {DailyCouponPanel} from './app/analysis/daily-coupon-panel';
export const render=()=>renderToStaticMarkup(React.createElement(DailyCouponPanel,{mode:'tonight',manualMatches:[],hasLegs:false,couponStateKey:'',importCoupon:()=>{},changeManualMatches:()=>{},changeMode:()=>{}}));
`},bundle:true,platform:'node',format:'cjs',write:false});
const loaded={exports:{}};new Function('require','module','exports',outputFiles[0].text)(createRequire(import.meta.url),loaded,loaded.exports);
const {readInternationalLeague,officialConcacafFixtures,leagues,sameTeam,searchFixtures,nightMatchSearch,inGenerationScope,render}=loaded.exports;
const now=Date.parse('2026-11-17T22:45:00Z'),league=leagues.find(l=>l.slug==='INTL_concacaf-nations'),offline=async()=>{throw new Error('offline')};
test('Mexico Jamaica is discoverable in Turkish and English from dated official calendar when live provider fails',async()=>{
 const feed=await readInternationalLeague(league,2026,offline,now);
 for(const query of ['Meksika','Mexico','Jamaika','Jamaica','Meksika – Jamaika']){
  const result=searchFixtures(query,[feed],now);assert.equal(result.matches.length,1,query);
  assert.equal(result.matches[0].fixture.kickoff,'2026-11-18T02:30:00.000Z');
 }
 assert.equal(sameTeam('Mexico U17','Meksika'),false);assert.equal(sameTeam('Jamaica Women','Jamaika'),false);
 assert.match(feed.source.name,/canlı değil/);assert.ok(feed.partial);assert.ok(feed.fixtures.every(f=>f.score===null));
});
test('night text narrows to named upcoming match and cannot admit other times, days or started fixtures',async()=>{
 const feed=await readInternationalLeague(league,2026,offline,now);
 const mexico=nightMatchSearch('Meksika',[feed],now);assert.equal(mexico.length,1);assert.equal(mexico[0].feed,feed,'query must preserve the complete model history');
 assert.ok(nightMatchSearch('',[feed],now).length>1);
 assert.equal(nightMatchSearch('Meksika – Jamaika 2026-11-18',[feed],now).length,1);
 assert.equal(nightMatchSearch('Meksika – Jamaika 2026-11-19',[feed],now).length,0);
 const f=mexico[0].fixture;
 const poisoned={...feed,fixtures:[{...f,id:'other-day',kickoff:'2026-11-19T02:30:00Z'},{...f,id:'day',kickoff:'2026-11-18T11:00:00Z'},{...f,id:'started',kickoff:'2026-11-17T22:00:00Z'}]};
 assert.equal(nightMatchSearch('Meksika',[poisoned],now).length,0);
 const scope={mode:'tonight',fixtureIds:[f.id]};
 assert.equal(inGenerationScope({fixture:f,status:'upcoming'},now,scope),true);
 assert.equal(inGenerationScope({fixture:{...f,id:'outsider'},status:'upcoming'},now,scope),false);
});
test('official fallback expires per match and cannot become an endless replacement for a live source',async()=>{
 assert.equal(officialConcacafFixtures(2027,now).length,0);
 assert.equal(officialConcacafFixtures(2026,Date.parse('2026-11-19T00:00:00Z')).length,0);
 await assert.rejects(readInternationalLeague(league,2026,offline,Date.parse('2026-11-19T00:00:00Z')));
});
test('near-term provider request covers the UTC boundary and explicit cancellation does not revive official snapshot',async()=>{
 let url='';const feed=await readInternationalLeague(league,2026,async input=>{url=String(input);return Response.json({events:[{id:'123456',date:'2026-11-18T02:30:00Z',competitions:[{status:{type:{name:'STATUS_CANCELED'}},competitors:[{homeAway:'home',team:{displayName:'Mexico'}},{homeAway:'away',team:{displayName:'Jamaica'}}]}]}]});},now);
 assert.match(url,/dates=20261116-/);assert.equal(feed.fixtures.length,0);assert.equal(feed.partial,false);
});
test('night coupon mode contains its own named match search and search action',()=>{
 const html=render();assert.match(html,/Gece maçı ara/);assert.match(html,/Gece maçlarını ara/);assert.match(html,/Meksika veya Meksika/);
});

test('partial provider listings are supplemented without duplicating or overriding rescheduled fixtures',async()=>{
 const event=(id,home,away,kickoff)=>({id,date:kickoff,competitions:[{neutralSite:false,status:{type:{name:'STATUS_SCHEDULED'}},competitors:[{homeAway:'home',team:{displayName:home}},{homeAway:'away',team:{displayName:away}}]}]});
 const provider=event('123456','United States','Haiti','2026-11-18T00:00:00Z');
 let feed=await readInternationalLeague(league,2026,async()=>Response.json({events:[provider]}),now);
 assert.equal(nightMatchSearch('Meksika',[feed],now).length,1);assert.equal(feed.fixtures.filter(f=>f.home==='United States').length,1);assert.ok(feed.partial);
 feed=await readInternationalLeague(league,2026,async()=>Response.json({events:[provider,event('234567','Mexico','Jamaica','2026-11-18T02:45:00Z')]}),now);
 const mexico=nightMatchSearch('Meksika',[feed],now);assert.equal(mexico.length,1);assert.equal(mexico[0].fixture.kickoff,'2026-11-18T02:45:00.000Z');
});

test('Osasuna Elche resolves the senior fixture from both short names',()=>{
 const f={id:'osasuna-elche',home:'CA Osasuna',away:'Elche CF',kickoff:'2026-12-06T13:00:00Z',score:null};
 const league=leagues.find(l=>l.name==='La Liga');
 const feed={league,fixtures:[f]};
 const date=Date.parse('2026-12-05T21:48:00Z');
 for(const query of ['Osasuna Elche','CA Osasuna Elche CF']){
  assert.deepEqual(searchFixtures(query,[feed],date).matches.map(r=>r.fixture.id),[f.id],query);
 }
 for(const q of ['Osasuna B','Osasuna Femenino','Elche Ilicitano','Elche CF B']){
  assert.equal(sameTeam(q,q.startsWith('O')?'CA Osasuna':'Elche CF'),false,q);
 }
});

test('Ligue 1 common short names find only the intended senior fixtures',()=>{
 const fixtures=[
  {id:'rennes-brest',home:'Stade Rennais FC',away:'Stade Brestois 29',kickoff:'2026-12-06T16:15:00Z',score:null},
  {id:'marseille-nice',home:'Olympique de Marseille',away:'OGC Nice',kickoff:'2026-12-06T19:45:00Z',score:null},
 ];
 const feed={league:leagues.find(l=>l.name==='Ligue 1'),fixtures};
 const date=Date.parse('2026-12-05T23:12:00Z');
 for(const [query,id] of [
  ['Rennes Brest','rennes-brest'],['Stade Rennais FC Stade Brestois 29','rennes-brest'],
  ['Marseille Nice','marseille-nice'],['Olympique de Marseille OGC Nice','marseille-nice'],
 ]){
  assert.deepEqual(searchFixtures(query,[feed],date).matches.map(r=>r.fixture.id),[id],query);
 }
 for(const [query,senior] of [['Rennes II','Stade Rennais FC'],['Brest B','Stade Brestois 29'],['Nice U19','OGC Nice'],['Nice Féminines','OGC Nice']]){
  assert.equal(sameTeam(query,senior),false,query);
 }
});

test('Excelsior short name finds the Eredivisie first team without youth or reserve matches',()=>{
 const f={id:'ado-excelsior',home:'ADO Den Haag',away:'Excelsior Rotterdam',kickoff:'2026-12-06T15:45:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='Eredivisie'),fixtures:[f]};
 const date=Date.parse('2026-12-06T00:18:00Z');
 for(const query of ['ADO Den Haag Excelsior','ADO Den Haag Excelsior Rotterdam']){
  assert.deepEqual(searchFixtures(query,[feed],date).matches.map(r=>r.fixture.id),[f.id],query);
 }
 for(const query of ['Excelsior U21','Excelsior Rotterdam II','Excelsior Women']){
  assert.equal(sameTeam(query,f.away),false,query);
 }
});

test('Portuguese and Austrian short names find the same senior fixture as full names',()=>{
 const date=Date.parse('2026-12-06T03:27:00Z');
 for(const [league,home,away,queries] of [
  ['Portekiz Ligi','Estoril Praia','Vitória SC',['Estoril Vitoria SC','Estoril Praia Vitória SC']],
  ['Austrian Bundesliga','Wolfsberger AC','A. Lustenau',['Wolfsberger Lustenau','Wolfsberger AC SC Austria Lustenau','Wolfsberger AC A. Lustenau']],
 ]){
  const fixture={id:'expected',home,away,kickoff:'2026-12-06T15:00:00Z',score:null};
  const feed={league:leagues.find(l=>l.name===league),fixtures:[fixture]};
  for(const query of queries) assert.deepEqual(searchFixtures(query,[feed],date).matches.map(r=>r.fixture.id),[fixture.id],query);
  if(league==='Austrian Bundesliga') assert.deepEqual(searchFixtures('Wolfsberger FC Lustenau',[feed],date).matches,[]);
 }
 for(const [query,senior] of [['Estoril U19','Estoril Praia'],['Lustenau II','A. Lustenau'],['FC Lustenau','A. Lustenau'],['Wolfsberger AC II','Wolfsberger AC']]){
  assert.equal(sameTeam(query,senior),false,query);
 }
});

test('HNL search accepts the full Dinamo Zagreb name for the abbreviated provider entry',()=>{
 const date=Date.parse('2026-12-06T07:59:00Z');
 const fixture={id:'dinamo-osijek',home:'Din. Zagreb',away:'Osijek',kickoff:'2026-12-06T17:00:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='HNL'),fixtures:[fixture]};
 for(const query of ['Dinamo Zagreb Osijek','GNK Dinamo Zagreb Osijek','Din. Zagreb Osijek']){
  assert.deepEqual(searchFixtures(query,[feed],date).matches.map(r=>r.fixture.id),[fixture.id],query);
 }
 for(const query of ['Dinamo Zagreb II','Dinamo Zagreb U19','Dinamo Zagreb Women','Dinamo Tbilisi','Dinamo Bucuresti']){
  assert.equal(sameTeam(query,fixture.home),false,query);
 }
});

test('AEK short name finds the rescheduled Greek league fixture without youth or reserve matches',()=>{
 const now=Date.parse('2026-12-06T10:18:00Z');
 const fixture={id:'olympiacos-aek',home:'Olympiacos',away:'AEK Athens',kickoff:'2026-12-23T18:00:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='Super League Greece'),fixtures:[fixture]};
 for(const query of ['Olympiacos AEK','Olympiacos AEK Athens','Olympiacos AEK 23.12.2026']){
  assert.deepEqual(searchFixtures(query,[feed],now).matches.map(r=>r.fixture.id),[fixture.id],query);
 }
 assert.deepEqual(searchFixtures('Olympiacos AEK 05.12.2026',[feed],now).matches,[]);
 for(const query of ['AEK Athens U19','AEK Athens II','AEK Athens Women','AEK Larnaca']){
  assert.equal(sameTeam(query,fixture.away),false,query);
 }
});

test('Atletico Betis finds the senior La Liga fixture using either short or full names',()=>{
 const t=Date.parse('2026-12-06T14:12:00Z');
 const f={id:'atletico-betis',home:'Atlético de Madrid',away:'Real Betis',kickoff:'2026-12-06T20:00:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='La Liga'),fixtures:[f]};
 for(const q of ['Atletico Betis','Atleti Betis','Atlético Madrid Real Betis']){
  assert.deepEqual(searchFixtures(q,[feed],t).matches.map(m=>m.fixture.id),[f.id],q);
 }
 for(const q of ['Betis Deportivo','Real Betis B','Real Betis U19','Real Betis Femenino']){
  assert.equal(sameTeam(q,f.away),false,q);
 }
});

test('Piast and Jagiellonia short names resolve the senior Ekstraklasa fixture',()=>{
 const f={id:'piast-jagiellonia',home:'Piast Gliwice',away:'Jagiellonia',kickoff:'2026-12-06T16:30:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='Ekstraklasa'),fixtures:[f]};
 for(const q of ['Piast Jagiellonia','Piast Gliwice – Jagiellonia Białystok','GKS Piast Gliwice Jagiellonia']){
  assert.deepEqual(searchFixtures(q,[feed],Date.parse('2026-12-06T20:05:00Z')).matches.map(m=>m.fixture.id),[f.id],q);
 }
 assert.equal(sameTeam('Piast Gliwice II','Piast'),false);
 assert.equal(sameTeam('Jagiellonia Białystok U19','Jagiellonia'),false);
 assert.equal(sameTeam('Raków II Częstochowa','Rakow'),false);
 assert.equal(sameTeam('Raków Częstochowa','Rakow'),true);
});

test('Vancouver San Jose short names find the MLS playoff across the Türkiye date boundary',()=>{
 const f={id:'van-sj',home:'Vancouver Whitecaps',away:'San Jose Earthquakes',kickoff:'2026-12-06T23:30:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='Major League Soccer'),fixtures:[f]};
 const now=Date.parse('2026-12-06T20:29:00Z');
 for(const q of ['Vancouver San Jose','Vancouver Whitecaps – San Jose Earthquakes','Vancouver San Jose 07.12.2026']){
  assert.deepEqual(searchFixtures(q,[feed],now).matches.map(m=>m.fixture.id),[f.id],q);
 }
 assert.deepEqual(searchFixtures('Vancouver San Jose 06.12.2026',[feed],now).matches,[]);
 assert.deepEqual(searchFixtures('Vancouver FC San Jose',[feed],now).matches,[]);
 for(const [other,senior] of [['Vancouver FC','Vancouver'],['Vancouver Whitecaps FC 2','Vancouver'],['San Jose Earthquakes II','San Jose']]){
  assert.equal(sameTeam(other,senior),false,other);
 }
});

test('Rijeka Lokomotiva and Rodez Reims find the exact senior fixtures',()=>{
 const now=Date.parse('2026-12-07T15:21:00Z');
 const cro={id:'rijeka',home:'Rijeka',away:'Lok. Zagreb',kickoff:'2026-12-07T17:00:00Z',score:null};
 const fra={id:'rodez',home:'Rodez Aveyron Football',away:'Stade de Reims',kickoff:'2026-12-07T19:45:00Z',score:null};
 const feeds=[{league:leagues.find(l=>l.name==='HNL'),fixtures:[cro]},{league:leagues.find(l=>l.name==='Ligue 2'),fixtures:[fra]}];
 for(const [q,id] of [['Rijeka Lokomotiva Zagreb','rijeka'],['HNK Rijeka NK Lokomotiva Zagreb','rijeka'],['Rodez Reims','rodez']]){
  assert.deepEqual(searchFixtures(q,feeds,now).matches.map(r=>r.fixture.id),[id],q);
 }
 for(const [q,senior] of [['Lokomotiva Zagreb U19',cro.away],['Lokomotiva Zagreb II',cro.away],['Reims II',fra.away],['Reims Féminines',fra.away],['Rodez U19',fra.home]]){
  assert.equal(sameTeam(q,senior),false,q);
 }
});

test('Dagenham and Redbridge names resolve the abbreviated senior fixture',()=>{
 const f={id:'dagenham-dorking',home:'Dag & Red',away:'Dorking',kickoff:'2026-12-08T19:45:00Z',score:null};
 const feed={league:leagues.find(l=>l.name==='National League South'),fixtures:[f]};
 for(const q of ['Dagenham Redbridge Dorking','Dagenham & Redbridge – Dorking Wanderers','Dagenham and Redbridge vs Dorking','Dag & Red Dorking']){
  assert.deepEqual(searchFixtures(q,[feed],Date.parse('2026-12-08T00:00:00Z')).matches.map(m=>m.fixture.id),[f.id],q);
 }
 assert.equal(sameTeam('Dagenham & Redbridge U21','Dag & Red'),false);
});

test('dated short Leicester search resolves the senior fixture only',()=>{
 const kickoff='2026-12-10T20:00:00Z';
 const fixture={id:'leicester-wednesday',home:'Leicester City',away:'Sheffield Wednesday',kickoff,score:null};
 const other={...fixture,id:'wrong-sheffield',away:'Sheffield United'};
 const youth={...fixture,id:'u21',home:'Leicester City U21',away:'Sheffield Wednesday U21'};
 const feed={league:leagues.find(l=>l.name==='EFL League One'),fixtures:[other,youth,fixture]};
 const now=Date.parse('2026-12-10T02:11:00Z');
 for(const q of ['Leicester - Sheffield Wednesday 10.12.2026','Leicester City - Sheffield Wednesday 10.12.2026','Leicester Sheffield Wednesday 10.12.2026']){
  const result=searchFixtures(q,[feed],now);
  assert.deepEqual(result.matches.map(m=>m.fixture.id),[fixture.id],q);
  assert.equal(result.auto?.fixture.id,fixture.id,q);
 }
 assert.deepEqual(searchFixtures('Leicester - Sheffield Wednesday 11.12.2026',[feed],now).matches,[]);
 assert.equal(sameTeam('Leicester','Leicester City'),false,'search alias must not remap model identities');
});

test('dated Kairat–Craiova shorthand matches only the published Conference League senior fixture',()=>{
 const fixture={id:'kairat-craiova',home:'Kairat Almaty',away:'U. Craiova',kickoff:'2026-12-10T15:30:00Z',score:null};
 const other={...fixture,id:'different-club',away:'FC U Craiova 1948'};
 const youth={...fixture,id:'u19',home:'Kairat Almaty U19',away:'Universitatea Craiova U19'};
 const conference=leagues.find(l=>l.slug==='UEFA_1_conference-league');
 const feed={league:conference,fixtures:[other,youth,fixture]};
 const time=Date.parse('2026-12-10T15:10Z');
 for(const q of ['Kairat - Craiova 10.12.2026','Kairat Almaty – Craiova 2026-12-10']){
  assert.deepEqual(searchFixtures(q,[feed],time).matches.map(x=>x.fixture.id),[fixture.id]);
  assert.equal(searchFixtures(q,[feed],time).auto?.fixture.id,fixture.id);
 }
 assert.deepEqual(searchFixtures('Kairat - Craiova 11.12.2026',[feed],time).matches,[]);
 assert.deepEqual(searchFixtures('Kairat - Craiova 10.12.2026',[{...feed,league:leagues.find(l=>l.name==='Premier League')}],time).matches,[]);
 assert.equal(sameTeam('Craiova','U. Craiova'),false);
});

test('Segunda searches official reserve names without selecting the first teams or the wrong day',()=>{
 const t=Date.parse('2026-12-12T05:15:00Z');
 const oviedo={id:'oviedo-b',home:'Real Oviedo',away:'Real Sociedad II',kickoff:'2026-12-12T17:30:00Z',score:null};
 const palmas={id:'palmas-b',home:'Las Palmas',away:'RC Celta Fortuna',kickoff:'2026-12-12T20:00:00Z',score:null};
 const pairs=[oviedo,palmas,{...oviedo,id:'oviedo-first',away:'Real Sociedad'},{...palmas,id:'palmas-first',away:'RC Celta'}];
 const division={league:leagues.find(l=>l.name==='Segunda División'),fixtures:pairs};
 for(const [query,id] of [['Real Oviedo - Real Sociedad B','oviedo-b'],['Real Oviedo - R. Sociedad B','oviedo-b'],
   ['Real Oviedo - Real Sociedad','oviedo-first'],['Las Palmas - Celta Fortuna','palmas-b'],['Las Palmas - Celta B','palmas-b'],
   ['Las Palmas - Celta','palmas-first']]){
  const result=searchFixtures(query,[division],t);
  assert.equal(result.auto?.fixture.id,id,query);
  assert.equal(result.matches[0]?.fixture.id,id,query);
 }
 assert.equal(searchFixtures('Las Palmas - Celta Fortuna 2026-12-13',[division],t).matches.length,0);
 assert.equal(sameTeam('Real Sociedad B','Real Sociedad II'),false);
 assert.equal(sameTeam('Celta Fortuna','RC Celta'),false);
});
