import assert from 'node:assert/strict';import test from 'node:test';import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export * from './app/analysis/international-source';export {leagues,searchFixtures,fixtureStatus} from './app/analysis/fixtures';export {calculateForecast} from './app/analysis/model';export {GET} from './app/api/international-fixtures/route';`},bundle:true,platform:'node',format:'esm',write:false});
const {readInternationalLeague,parseInternationalFixtures,leagues,searchFixtures,fixtureStatus,calculateForecast,GET}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league=leagues.find(l=>l.slug==='INTL_concacaf-nations'),now=Date.parse('2026-11-16T12:00:00Z');
const event=(state='STATUS_SCHEDULED')=>({id:'987654',date:'2026-11-17T01:00:00Z',competitions:[{status:{type:{name:state}},competitors:[{homeAway:'away',team:{displayName:'Guatemala'}},{homeAway:'home',team:{displayName:'Canada'}}]}]});
test('national fixture feed preserves orientation and Istanbul date without inventing regular-time scores',()=>{
 const fixtures=parseInternationalFixtures({events:[event()]},league,2026);assert.equal(fixtures.length,1);assert.equal(fixtures[0].home,'Canada');assert.equal(fixtures[0].score,null);
 const feed={league,season:2026,fixtures,source:{name:'test',url:'https://example.test'},fetchedAt:new Date(now).toISOString()};
 for(const query of ['Kanada Guatemela','Canada Guatemala','Kanada Guatemala 17.11.2026'])assert.equal(searchFixtures(query,[feed],now).matches.length,1);
 assert.equal(searchFixtures('Kanada Guatemala 16.11.2026',[feed],now).matches.length,0);
 const result=calculateForecast({fixture:fixtures[0],feed},now);assert.equal(result.forecast,null);assert.match(result.reason,/yüzdesi hesaplanmaz/);
 assert.equal(parseInternationalFixtures({events:[event('STATUS_FINAL')]},league,2026)[0].score,null);
});
test('cancelled, conflicting, malformed, and wrong-year national events are excluded',()=>{
 assert.equal(parseInternationalFixtures({events:[event('STATUS_CANCELED')]},league,2026).length,0);
 assert.equal(parseInternationalFixtures({events:[event()]},league,2027).length,0);
 const conflict={...event(),date:'2026-11-17T02:00:00Z'};assert.equal(parseInternationalFixtures({events:[event(),conflict]},league,2026).length,0);
 const bad=event();bad.competitions[0].competitors[0].team.displayName=42;assert.equal(parseInternationalFixtures({events:[null,bad]},league,2026).length,0);
});
test('official fallback is explicit, dated, unscored and expires rather than becoming a fake live feed',async()=>{
 const failed=async()=>{throw new Error('offline')};
 const feed=await readInternationalLeague(league,2026,failed,now);assert.equal(feed.partial,true);assert.match(feed.source.name,/canlı değil/);assert.equal(feed.fixtures[0].score,null);assert.equal(fixtureStatus(feed.fixtures[0],now),'upcoming');
 await assert.rejects(readInternationalLeague(league,2026,failed,Date.parse('2026-11-19T00:00:00Z')));
 await assert.rejects(readInternationalLeague(leagues.find(l=>l.slug==='INTL_friendlies'),2026,failed,now));
});
test('live feed uses whitelisted competition and does not replace provider fixtures with the static fallback',async()=>{
 let url;const feed=await readInternationalLeague(league,2026,async input=>{url=String(input);return Response.json({events:[event()]});},now);
 assert.match(url,/concacaf.nations.league\/scoreboard/);assert.equal(feed.partial,true);assert.match(feed.fixtures[0].id,/987654/);assert.equal(feed.fixtures.filter(f=>f.home==='Canada'&&f.away==='Guatemala').length,1);
});
test('new national endpoint rejects arbitrary source codes and invalid seasons',async()=>{
 for(const query of ['league=__proto__&year=2026','league=evil&year=2026','league=INTL_concacaf-nations&year=1999'])assert.equal((await GET(new Request('https://example.test/api/international-fixtures?'+query))).status,400);
});
test('a refused cross-year scoreboard retries a short in-year window and accepts an empty programme',async()=>{
 const at=Date.parse('2026-12-11T11:45:00Z');
 const urls=[];
 const schedule=await readInternationalLeague(league,2026,async input=>{
  urls.push(String(input));
  return urls.length===1?new Response(null,{status:400}):Response.json({events:[]});
 },at);
 assert.match(urls[0],/dates=20261210-20270311&limit=1000/);
 assert.match(urls[1],/dates=20261210-20261231&limit=250/);
 assert.equal(schedule.partial,true);
 assert.deepEqual(schedule.fixtures,[]);
 await assert.rejects(readInternationalLeague(league,2026,async()=>new Response(null,{status:503}),at));
});
