import assert from 'node:assert/strict';import test from 'node:test';import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`export {recoverFixtureSearch} from './app/analysis/fixture-recovery';export {readSearchLeague} from './lib/league-fixtures';export {leagues,searchFixtures} from './app/analysis/fixtures';export {loadFeeds,readLeague} from './app/analysis/feed-source';`},bundle:true,platform:'node',format:'esm',write:false});
const {recoverFixtureSearch,readSearchLeague,leagues,searchFixtures,loadFeeds,readLeague}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

test('the next fixture feed starts while an older provider is still pending',async()=>{
 const previousFetch=globalThis.fetch,previousWindow=globalThis.window;
 const selected=leagues.filter(league=>!league.cup&&/^[A-Z]{3}_[1-7]_/.test(league.slug)).slice(0,13),started=[];
 let release;
 const waiting=new Promise(resolve=>{release=resolve;});
 globalThis.window={};
 globalThis.fetch=async input=>{
  const id=new URL(input,"https://example.test").searchParams.get("league");
  started.push(id);
  if(id===selected[0].id)await waiting;
  return Response.json({league:{id},fixtures:[]});
 };
 try{
  const loading=loadFeeds(new Date("2026-11-26T12:00:00Z"),selected,true);
  await new Promise(resolve=>setImmediate(resolve));
  const lastStarted=started.includes(selected[12].id);
  release();
  const result=await loading;
  assert.equal(lastStarted,true);
  assert.deepEqual(result.feeds.map(feed=>feed.league.id),selected.map(league=>league.id));
 }finally{
  globalThis.fetch=previousFetch;
  if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
 }
});

test('the official Saudi schedule carries only verified fixture identities and expires',async()=>{
 const league=leagues.find(item=>item.slug==='SAU_1_pro-league');
 const unavailable=async()=>new Response('',{status:503});
 const feed=await readSearchLeague(league,2026,unavailable,Date.parse('2026-11-26T18:00:00Z'));
 const fixture=feed.fixtures.find(row=>row.home==='Al Faisaly'&&row.away==='Diriyah');
 assert.equal(fixture.kickoff,'2026-11-26T17:30:00.000Z');
 assert.equal(fixture.score,null);
 assert.ok(feed.partial);
 assert.equal(fixture.sourceUrl,feed.source.url);
 await assert.rejects(()=>readSearchLeague(league,2026,unavailable,Date.parse('2026-11-28T00:00:00Z')));
});
const now=Date.parse('2026-11-20T10:00:00Z');

test('Scottish Cup third-round official kickoff data works offline and keeps primary fixture IDs',async()=>{
 const league=leagues.find(item=>item.slug==='SCO_CUP_scottish-cup');
 const offline=async()=>new Response('',{status:503});
 const at=Date.parse('2026-11-27T09:00Z');
 const fallback=await readSearchLeague(league,2026,offline,at);
 assert.equal(fallback.fixtures.length,20);
 assert.equal(fallback.fixtures[0].kickoff,'2026-11-27T19:30:00.000Z');
 assert.ok(fallback.fixtures.slice(1).every(row=>row.kickoff==='2026-11-28T15:00:00.000Z'&&row.score===null));
 const csv='gw,date,time,home,away\n1,2026-11-27,,Largs Thistle,Ayr\n';
 const merged=await readSearchLeague(league,2026,async()=>new Response(csv),at);
 assert.equal(merged.fixtures.length,20);
 assert.ok(merged.fixtures[0].id.startsWith(league.id+'-2026-1-'));
 assert.equal(merged.fixtures[0].dateOnly,undefined);
 await assert.rejects(()=>readSearchLeague(league,2026,offline,Date.parse('2026-11-29T00:00Z')));
});

test('the Varberg return leg keeps its fixture ID and uses the verified neutral venue and kickoff',async()=>{
 const league=leagues.find(item=>item.slug==='SWE_1_allsvenskan');
 const fixtures='gw,date,time,home,away\n13,2026-11-28,,Varberg,Ostersund\n';
 const results='gw,date,time,home,away,ft_home,ft_away,source\n12,2026-11-21,,Ostersund,Varberg,0,2,soccerway\n';
 const at=Date.parse('2026-11-27T12:00:00Z');
 const feed=await readSearchLeague(league,2026,async url=>new Response(String(url).includes('/fixtures_')?fixtures:results),at);
 const found=searchFixtures('Varbergs BoIS – Östersunds FK',[feed],at).auto.fixture;
 assert.equal(found.kickoff,'2026-11-28T12:00:00.000Z');
 assert.equal(found.neutral,true);
 assert.equal(found.promotionPlayoff,true);
 assert.equal(feed.fixtures.find(row=>row.score).promotionPlayoff,true);
 assert.ok(found.id.endsWith('13-varberg-ostersund'));
});
const event={id:'401999999',date:'2026-11-20T18:00:00Z',competitions:[{status:{type:{name:'STATUS_SCHEDULED'}},competitors:[{homeAway:'home',team:{displayName:'AGF Aarhus'}},{homeAway:'away',team:{displayName:'Lyngby'}}]}]};
test('missing CSV kickoff is replaced only by a timed provider event, without inventing scores',async()=>{
 const league=leagues.find(l=>l.slug==='DEN_1_superliga');
 const request=async url=>String(url).includes('site.api.espn.com')?Response.json({events:[event]}):new Response('gw,date,time,home,away\n15,2026-11-20,,Aarhus,Lyngby\n');
 const feed=await readSearchLeague(league,2026,request,now);assert.equal(feed.fixtures.length,1);assert.equal(feed.fixtures[0].kickoff,event.date.replace('Z','.000Z'));assert.equal(feed.fixtures[0].score,null);assert.equal(searchFixtures('Aarhus v Lyngby',[feed],now).auto.fixture.id,feed.fixtures[0].id);
 const withoutClock=await readSearchLeague(league,2026,async url=>String(url).includes('espn')?new Response('',{status:503}):request(url),now);
 assert.equal(withoutClock.fixtures[0].dateOnly,true);
 assert.equal(withoutClock.fixtures[0].id,feed.fixtures[0].id);
 assert.equal(searchFixtures('Aarhus v Lyngby 20.11.2026',[withoutClock],now).auto.fixture.id,feed.fixtures[0].id);
});
test('server keeps primary results and falls back to schedule evidence when primary is unavailable',async()=>{
 const league=leagues.find(l=>l.id==='fr');
 const feed=await readSearchLeague(league,2026,async url=>new Response(String(url).includes('fixtures_')?'gw,date,time,home,away\n11,2026-11-20,20:45,Estac Troyes,Havre Athletic Club\n':'gw,date,time,home,away\n'),now);
 assert.equal(searchFixtures('Troyes v Le Havre',[feed],now).auto.fixture.home,'Estac Troyes');
 const fallback=await readSearchLeague(league,2026,async url=>String(url).includes('site.api.espn.com')?Response.json({events:[event]}):new Response('',{status:503}),now);assert.equal(fallback.fixtures.length,1);assert.equal(fallback.fixtures[0].score,null);
});

test('EFL League One and League Two can recover timed fixtures from their own ESPN competition',async()=>{
 for (const [slug,code,home,away] of [
  ['ENG_3_league-one','eng.3','Reading','Bromley'],
  ['ENG_4_league-two','eng.4','Bristol Rovers','Gillingham'],
 ]) {
  const league=leagues.find(item=>item.slug===slug);
  const fixtureEvent={...event,competitions:[{...event.competitions[0],competitors:[
   {homeAway:'home',team:{displayName:home}},{homeAway:'away',team:{displayName:away}},
  ]}]};
  const fixtureFeed=await readSearchLeague(league,2026,async url=>String(url).includes(`/soccer/${code}/scoreboard`)
   ?Response.json({events:[fixtureEvent]}):new Response('',{status:503}),now);
  const match=searchFixtures(`${home} v ${away}`,[fixtureFeed],now).auto?.fixture;
  assert.equal(match?.kickoff,'2026-11-20T18:00:00.000Z');
  assert.equal(match.score,null);
 }
});

test('the browser recovers public fixture and result files when the panel API and primary host fail',async()=>{
 const previous=globalThis.window;
 const league=leagues.find(item=>item.slug==='POL_1_ekstraklasa');
 const urls=[];
 globalThis.window={};
 try {
  const feed=await readLeague(league,2026,async input=>{
   const url=String(input);
   urls.push(url);
   if(!url.startsWith('https://cdn.jsdelivr.net/'))return new Response('',{status:503});
   const fixtures='gw,date,time,home,away\n16,2026-11-27,,Gornik Zabrze,Wisla Plock\n';
   const results='gw,date,time,home,away,ft_home,ft_away,source\n15,2026-11-22,,Wisla Plock,Legia,0,1,soccerway\n';
   return new Response(url.includes('/fixtures_')?fixtures:results);
  });
  assert.equal(urls.length,5);
  assert.match(urls[0],/^\/api\/league-fixtures\?/);
  assert.equal(feed.fixtures.find(row=>!row.score)?.dateOnly,true);
  assert.deepEqual(feed.fixtures.find(row=>row.score)?.score,[0,1]);
 }finally{
  if(previous===undefined)delete globalThis.window;else globalThis.window=previous;
 }
});

test('explicit backup verification recovers a fixture missing from healthy CSV without replacing existing IDs',async()=>{
 const league=leagues.find(l=>l.id==='fr');
 const csv='gw,date,time,home,away\n11,2026-11-20,20:45,Marseille,Monaco\n';
 const recovered={...event,competitions:[{...event.competitions[0],competitors:[
  {homeAway:'home',team:{displayName:'Lille'}},{homeAway:'away',team:{displayName:'Auxerre'}}
 ]}]};
 const urls=[];
 const provider=async url=>{
  urls.push(String(url));
  if(String(url).includes('site.api.espn.com'))return Response.json({events:[recovered]});
  return new Response(String(url).includes('fixtures_')?csv:'gw,date,time,home,away\n');
 };
 const before=await readSearchLeague(league,2026,provider,now);
 assert.ok(!urls.some(url=>url.includes('espn.com')));
 assert.equal(searchFixtures('Lille – Auxerre',[before],now).auto,null);
 const after=await readSearchLeague(league,2026,provider,now,true);
 assert.equal(searchFixtures('Lille – Auxerre',[after],now).auto?.fixture.score,null);
 assert.equal(after.fixtures.find(row=>row.home==='Marseille').id,before.fixtures[0].id);
 const offline=await readSearchLeague(league,2026,url=>String(url).includes('espn.com')?new Response('',{status:503}):provider(url),now,true);
 assert.equal(offline.partial,true);
 assert.equal(offline.fixtures[0].id,before.fixtures[0].id);
});

test('backup verification only consults the relevant competitions and leaves established matches intact',async()=>{
 const league=leagues.find(l=>l.id==='fr'),other=leagues.find(l=>l.id==='en');
 const source={name:'mock',url:'https://example.test'};
 const fixture=(id,home,away,kickoff='2026-11-19T19:00:00Z',score=[1,0])=>({id,home,away,kickoff,score});
 const make=(league,fixtures)=>({league,season:2026,source,fixtures,fetchedAt:new Date(now).toISOString()});
 const start=make(league,[fixture('p1','Marseille','Lille'),fixture('p2','Auxerre','Monaco')]);
 const unrelated=make(other,[fixture('p3','Chelsea','Arsenal')]);
 const missing=fixture('espn-1','Lille','Auxerre','2026-11-20T15:00:00Z',null);
 const initially={feeds:[start,unrelated],missing:[],partial:[]};
 const dates=[];
 const r=await recoverFixtureSearch(initially,['Lille – Auxerre'],now,undefined,async l=>{
  dates.push(l.id);
  return make(l,[missing,{...start.fixtures[0],id:'espn-p1',score:null}]);
 });
 assert.deepEqual(dates,[league.id]);
 const fixtures=r.feeds.find(f=>f.league.id===league.id).fixtures;
 assert.deepEqual(fixtures.map(f=>f.id),['p1','p2','espn-1']);
 assert.equal(searchFixtures('Lille – Auxerre',r.feeds,now).auto?.fixture.id,missing.id);
 assert.equal(searchFixtures('Lille – Auxerre 21.11.2026',r.feeds,now).auto,null);
 const noChange=await recoverFixtureSearch(r,['Lille – Auxerre'],now,undefined,()=>assert.fail('should not refetch'));
 assert.equal(noChange,r);
});

test('incomplete fixture feeds retain a backup fixture after kickoff without inventing a score',async()=>{
 const league=leagues.find(l=>l.slug==='NOR_1_eliteserien');
 const clock=Date.parse('2026-12-06T18:00:00Z');
 const game={...event,date:'2026-12-06T16:00:00Z',competitions:[{...event.competitions[0],competitors:[
  {homeAway:'home',team:{displayName:'Brann'}},{homeAway:'away',team:{displayName:'Molde'}}
 ]}]};
 const feed=await readSearchLeague(league,2026,async url=>String(url).includes('espn.com')?
  Response.json({events:[game]}):new Response('',{status:503}),clock);
 assert.equal(feed.fixtures.length,1);
 assert.equal(feed.fixtures[0].score,null);
 assert.equal(feed.fixtures[0].kickoff,'2026-12-06T16:00:00.000Z');
});

test('official NFF round 30 and Sarıyer fixture persist during a bounded outage without invented scores',async()=>{
 const clock=Date.parse('2026-12-13T18:30:00Z');
 const offline=async()=>new Response('',{status:503});
 const norway=leagues.find(l=>l.slug==='NOR_1_eliteserien');
 const feed=await readSearchLeague(norway,2026,offline,clock);
 assert.equal(feed.fixtures.length,8);
 assert.ok(feed.partial&&feed.fixtures.every(row=>row.kickoff==='2026-12-13T16:00:00.000Z'&&row.score===null));
 assert.equal(new Set(feed.fixtures.map(row=>row.id)).size,8);
 await assert.rejects(()=>readSearchLeague(norway,2026,offline,Date.parse('2026-12-15T01:00:00Z')));
 const turkey=leagues.find(l=>l.slug==='TUR_2_first-league');
 const first=await readSearchLeague(turkey,2026,offline,clock);
 const recovered=first.fixtures.find(row=>row.id==='tff-318264');
 assert.deepEqual([recovered.home,recovered.away,recovered.kickoff,recovered.score],['Sarıyer','Bursaspor','2026-12-13T16:00:00.000Z',null]);
});

test("verified CFA occurrence remains searchable during a bounded Cyprus source gap",async()=>{
 const league=leagues.find(item=>item.slug==="CYP_1_first-division");
 const unavailable=async()=>new Response("",{status:503});
 const now=Date.parse("2026-12-15T19:14:00Z");
 const feed=await readSearchLeague(league,2026,unavailable,now,true);
 assert.equal(feed.partial,true);
 assert.equal(feed.fixtures.length,1);
 assert.deepEqual([feed.fixtures[0].home,feed.fixtures[0].away,feed.fixtures[0].kickoff,feed.fixtures[0].score],
  ["Omonia Aradippou","Omonia","2026-12-15T17:00:00.000Z",null]);
 assert.equal(searchFixtures("Omonia Aradippou Omonia 15.12.2026",[feed],now).auto?.fixture.id,feed.fixtures[0].id);
 await assert.rejects(readSearchLeague(league,2026,unavailable,Date.parse("2026-12-18T17:00:00Z"),true));
});
