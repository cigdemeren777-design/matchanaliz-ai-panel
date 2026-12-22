import assert from 'node:assert/strict';import test from 'node:test';import {readFileSync} from 'node:fs';import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export * from './app/analysis/womens-source';export * from './app/analysis/womens-catalog';export {leagues,leaguesByCountry} from './app/analysis/league-catalog';export {readLeague} from './app/analysis/feed-source';export {GET as counts} from './app/api/match-count-history/route';export {GET as players} from './app/api/match-insights/route';export {GET as fixturesAPI} from './app/api/womens-champions-league/route';export {espnLeagues,isNationalEspnCompetition,matchEspnEvent} from './app/analysis/match-insights';export {calculateForecast,marketAvailable} from './app/analysis/model';export {matchIddaaEvent} from './app/analysis/iddaa-odds';export {firstMatchOccurrences} from './app/analysis/unique-matches';`},bundle:true,platform:'node',format:'esm',write:false});
const api=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const {leagues,womensChampionsSlug,parseWomensChampions,readWomensChampions,officialWomensFixtures}=api;
const league=leagues.find(l=>l.slug===womensChampionsSlug),now=Date.parse('2026-11-19T12:00Z'),kickoff='2026-11-19T20:00Z';
const teams=[{homeAway:'home',team:{id:'1',displayName:'Barcelona'},score:'2'},{homeAway:'away',team:{id:'2',displayName:'Arsenal'},score:'1'}];
const event=(id='123456',date=kickoff,status='STATUS_SCHEDULED')=>({id,date,competitions:[{date,status:{type:{name:status}},competitors:structuredClone(teams)}]});
const payload=events=>({leagues:[{slug:'uefa.wchampions'}],events});

test('UWCL catalog and feed use a dedicated women source and detail path, not national or male competition',async()=>{
 assert.ok(league);assert.equal(league.name,'UEFA Kadınlar Şampiyonlar Ligi');assert.equal(league.cup,true);
 assert.ok(api.leaguesByCountry.find(g=>g.country==='Avrupa kupaları').leagues.includes(league));
 assert.equal(api.espnLeagues[league.slug],'uefa.wchampions');assert.equal(api.isNationalEspnCompetition('uefa.wchampions'),false);
 const urls=[];const request=async url=>{urls.push(url);return Response.json(payload([event()]));};
 const feed=await api.readLeague(league,2026,request);
 assert.ok(urls.every(url=>url.includes('/uefa.wchampions/scoreboard?')));assert.ok(!urls.some(url=>url.includes('champions-league/fixtures_')));
 assert.equal(feed.league.id,league.id);assert.ok(feed.fixtures.some(f=>f.home==='Barcelona (Kadın)'));
 assert.throws(()=>parseWomensChampions({leagues:[{slug:'uefa.champions'}],events:[event()]},2026));
});

test('only explicit full-time scores enter women normal-time history; conflicts and invalid dates are rejected',()=>{
 const regular=event('100001','2026-11-01T20:00Z','STATUS_FULL_TIME');
 const rows=parseWomensChampions(payload([regular,event('100002','2026-11-02T20:00Z','STATUS_FINAL_AET'),event('100003','2026-11-03T20:00Z','STATUS_FINAL_PEN')]),2026);
 assert.deepEqual(rows[0].score,[2,1]);assert.equal(rows[0].regularTimeVerified,true);
 assert.ok(rows.slice(1).every(f=>f.score===null&&!f.regularTimeVerified));
 const conflict=structuredClone(regular);conflict.competitions[0].competitors[0].score='3';
 assert.deepEqual(parseWomensChampions(payload([regular,conflict]),2026),[]);
 const cancelled=structuredClone(regular);cancelled.competitions[0].status.type.name='STATUS_CANCELED';
 assert.deepEqual(parseWomensChampions(payload([regular,cancelled]),2026),[]);
 assert.deepEqual(parseWomensChampions(payload([cancelled,regular]),2026),[]);
 const missing=structuredClone(regular);delete missing.competitions[0].competitors[0].score;
 assert.equal(parseWomensChampions(payload([missing]),2026)[0].score,null);
 assert.deepEqual(parseWomensChampions(payload([event('200001','2022-01-01T20:00Z')]),2026),[]);
});

test('verified official schedule is bounded, expires, and yields real women fixtures when provider is unavailable',async()=>{
 const raw=JSON.parse(readFileSync(new URL('../app/data/uwcl-official-fixtures.json',import.meta.url),'utf8'));
 assert.equal(raw.records.length,14);assert.equal(new Set(raw.records.map(r=>r.id)).size,14);
 assert.equal(raw.records.filter(r=>r.kickoff.startsWith('2026-11-19')).length,5);
 assert.ok(raw.records.every(r=>r.score===null&&Date.parse(r.expiresAt)-Date.parse(r.kickoff)===6*3600000));
 assert.equal(officialWomensFixtures(2025,now).length,0);
 assert.equal(officialWomensFixtures(2026,Date.parse('2026-12-17T03:00Z')).length,0);
 const feed=await readWomensChampions(league,2026,async()=>new Response('',{status:503}),now);
 assert.equal(feed.fixtures.length,14);assert.equal(feed.partial,true);assert.ok(feed.fixtures.every(f=>f.score===null));
 assert.ok(feed.fixtures.some(f=>f.home==='Arsenal (Kadın)'&&f.away==='OL Lyonnes (Kadın)'&&f.kickoff==='2026-11-19T20:00:00.000Z'));
 const noHistory=api.calculateForecast({feed,fixture:feed.fixtures[0]},now);assert.equal(noHistory.forecast,null);
});

test('explicit provider cancellation or reschedule suppresses stale official calendar fallback',async()=>{
 const cancelled=event('111111','2026-11-19T20:00Z','STATUS_CANCELED');
 cancelled.competitions[0].competitors=[{homeAway:'home',team:{displayName:'Arsenal'}},{homeAway:'away',team:{displayName:'OL Lyonnes'}}];
 const feed=await readWomensChampions(league,2026,async()=>Response.json(payload([cancelled])),now);
 assert.ok(!feed.fixtures.some(f=>f.home==='Arsenal (Kadın)'&&f.away==='OL Lyonnes (Kadın)'));
 const alias=structuredClone(cancelled);alias.competitions[0].competitors[1].team.displayName='Lyon';
 const malformed={id:'333333',date:kickoff,competitions:[{competitors:{}}]};
 for(const events of [[alias],[cancelled,malformed],[alias,malformed]]){
  const suppressed=await readWomensChampions(league,2026,async()=>Response.json(payload(events)),now);
  assert.ok(!suppressed.fixtures.some(f=>f.home==='Arsenal (Kadın)'&&f.away==='OL Lyonnes (Kadın)'));
 }
 const changed=structuredClone(cancelled);changed.id='222222';changed.date='2026-11-20T20:00Z';changed.competitions[0].date=changed.date;changed.competitions[0].status.type.name='STATUS_SCHEDULED';
 const moved=await readWomensChampions(league,2026,async()=>Response.json(payload([changed])),now);
 const rows=moved.fixtures.filter(f=>f.home==='Arsenal (Kadın)'&&f.away==='OL Lyonnes (Kadın)');assert.equal(rows.length,1);assert.equal(rows[0].kickoff,'2026-11-20T20:00:00.000Z');
 const allCancelled=officialWomensFixtures(2026,now).map((row,i)=>({id:String(900000+i),date:row.kickoff,competitions:[{status:{type:{name:'STATUS_CANCELED'}},competitors:[{homeAway:'home',team:{displayName:row.home}},{homeAway:'away',team:{displayName:row.away}}]}]}));
 const empty=await readWomensChampions(league,2026,async()=>Response.json(payload(allCancelled)),now);assert.deepEqual(empty.fixtures,[]);
});

test('main analysis can use verified women-only history without cup blockade, male priors or half markets',()=>{
 const fixture=parseWomensChampions(payload([event()]),2026)[0];
 const history=Array.from({length:30},(_,i)=>({id:'synthetic-women-'+i,home:i%2?'Barcelona (Kadın)':'Other (Kadın)',away:i%3?'Arsenal (Kadın)':'Rival (Kadın)',kickoff:new Date(Date.parse('2026-10-15T12:00Z')+i*86400000).toISOString(),score:[2,1],regularTimeVerified:true}));
 const feed={league,season:2026,fixtures:[...history,fixture],source:{name:'Synthetic contract',url:'https://test/women'},fetchedAt:new Date(now).toISOString()};
 const result=api.calculateForecast({fixture,feed},now);assert.ok(result.forecast);assert.deepEqual([result.forecast.homeGoals,result.forecast.awayGoals],[2,1]);assert.ok(result.forecast.modelName.startsWith('Kadınlar'));
 assert.equal(result.forecast.periods,undefined);assert.equal(result.forecast.setPieces,null);assert.equal(api.marketAvailable(result.forecast,'iy-over-0.5'),false);
 const short={...feed,fixtures:feed.fixtures.slice(1)};assert.equal(api.calculateForecast({fixture,feed:short},now).forecast,null);
});

test('women event matching and physical identity stay separate from same-named men and bookmaker listings',()=>{
 const female=parseWomensChampions(payload([event()]),2026)[0];
 assert.ok(api.matchEspnEvent([event()],female.home,female.away,Date.parse(kickoff),true));
 assert.equal(api.matchEspnEvent([event()],female.home,female.away,Date.parse(kickoff)),null);
 const men={...female,id:'men',home:'Barcelona',away:'Arsenal'},feed={league,fixtures:[female]};
 assert.deepEqual(api.firstMatchOccurrences([{fixture:female,feed},{fixture:men,feed:{...feed,league:leagues.find(l=>l.slug==='UEFA_1_champions-league')}}]),[true,true]);
 const quote={i:1,sid:1,hn:'Barcelona',an:'Arsenal',d:Date.parse(kickoff)/1000};
 assert.equal(api.matchIddaaEvent([quote],female.home,female.away,Date.parse(kickoff)),null);
 assert.ok(api.matchIddaaEvent([{...quote,hn:'Barcelona (K)',an:'Arsenal (K)'}],female.home,female.away,Date.parse(kickoff)));
});

test('women fixture API rejects invalid season and both detail APIs reach the women provider',async t=>{
 t.mock.method(Date,'now',()=>now);const urls=[];
 t.mock.method(globalThis,'fetch',async input=>{const url=new URL(input);urls.push(url);if(url.pathname.endsWith('/scoreboard'))return Response.json(payload([event()]));if(url.pathname.endsWith('/schedule'))return Response.json({events:[]});return Response.json({});});
 assert.equal((await api.fixturesAPI(new Request('https://test/api/womens-champions-league?season=bad'))).status,400);
 const q=new URLSearchParams({league:league.slug,home:'Barcelona (Kadın)',away:'Arsenal (Kadın)',kickoff,refresh:'1'});
 for(const route of [api.counts,api.players]){const response=await route(new Request('https://test/api/details?'+q)),data=await response.json();assert.equal(response.status,200);assert.equal(data.status,'ready');}
 assert.ok(urls.some(u=>u.pathname.includes('/uefa.wchampions/teams/1/schedule')));
 assert.ok(!urls.some(u=>u.pathname.includes('/uefa.champions/')));
});


test('ESPN date-range rejection falls back to calendar-year women results and preserves strict 90-minute records',async()=>{
 const seen=[];
 const date='2026-12-10T20:00:00Z';
 const played=event();
 played.date=date;played.competitions[0].date=date;
 played.competitions[0].status.type.name='STATUS_FULL_TIME';
 played.competitions[0].competitors[0].score='2';played.competitions[0].competitors[1].score='0';
 const data=await readWomensChampions(league,2026,async url=>{
   const dates=new URL(url).searchParams.get('dates');seen.push(dates);
   if(dates.includes('-'))return new Response('',{status:400});
   if(dates==='2027')return new Response('',{status:503});
   return Response.json(payload(dates==='2026'?[played]:[]));
 },Date.parse('2026-12-15T22:13Z'));
 assert.deepEqual(seen,['20250701-20270630','2025','2026','2027']);
 const row=data.fixtures.find(f=>f.kickoff==='2026-12-10T20:00:00.000Z');
 assert.deepEqual(row?.score,[2,0]);assert.equal(row.regularTimeVerified,true);
 assert.equal(data.partial,true);
});


test('European women provider aliases replace the schedule copies rather than duplicating both teams',async()=>{
 const rows=[['401916969','Manchester City','Austria Vienna'],['401916967','OL Lyonnes','BK Häcken']].map(([id,home,away])=>{
  const e=event(),date='2026-12-16T20:00:00Z'; e.id=id;e.date=date;e.competitions[0].date=date;
  e.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName=home;
  e.competitions[0].competitors.find(t=>t.homeAway==='away').team.displayName=away;
  return e;
 });
 const result=await readWomensChampions(league,2026,async()=>Response.json(payload(rows)),Date.parse('2026-12-15T22:13Z'));
 assert.equal(result.fixtures.length,9);
 assert.equal(result.fixtures.filter(f=>f.home==='Manchester City (Kadın)').length,1);
 assert.equal(result.fixtures.filter(f=>f.home==='OL Lyonnes (Kadın)').length,1);
});

test('UWCL fixtures remain searchable through either live half without filing live goals as final',async()=>{
 const date='2026-12-16T20:00:00Z', now=Date.parse('2026-12-16T20:12:00Z');
 for(const state of ['STATUS_FIRST_HALF','STATUS_HALFTIME','STATUS_SECOND_HALF']){
  const match=event('401916968',date,state);
  match.competitions[0].competitors[0].team.displayName='OH Leuven';
  match.competitions[0].competitors[1].team.displayName='Chelsea';
  const feed=await readWomensChampions(league,2026,async()=>Response.json(payload([match])),now);
  const matches=feed.fixtures.filter(f=>f.home==='OH Leuven (Kadın)'&&f.away==='Chelsea (Kadın)');
  assert.equal(matches.length,1,state);
  assert.equal(matches[0].id,'uefa-w-champions-401916968');
  assert.equal(matches[0].score,null);
  assert.equal(matches[0].regularTimeVerified,undefined);
  assert.equal(feed.fixtures.length,9);
 }
});
