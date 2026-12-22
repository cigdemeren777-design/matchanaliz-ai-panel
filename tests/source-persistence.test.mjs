import assert from 'node:assert/strict';import test from 'node:test';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export * from './lib/source-context';export * from './lib/source-store';export * from './lib/source-match-records';export * from './lib/espn-soccer';export {GET as overview} from './app/api/source-data/route';export {GET as countsAPI} from './app/api/match-count-history/route';export {GET as playersAPI} from './app/api/match-insights/route';export {readCountMatch} from './app/analysis/count-history';export {readPlayerAppearances} from './app/analysis/match-insights';`},bundle:true,platform:'node',format:'esm',write:false});
const moduleURL='data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64');let sequence=0;
const load=()=>import(moduleURL+'#'+sequence++);
const captured=()=>structuredClone(JSON.parse(readFileSync(new URL('./fixtures/espn-captured-player-summary.json',import.meta.url),'utf8')).summary);
const fixed=Date.parse('2026-11-20T12:00Z'),path='eng.1/summary?event=401879286';
function database(){
 const sql=new DatabaseSync(':memory:');sql.exec("CREATE TABLE matchanaliz_workspaces(owner TEXT PRIMARY KEY,data TEXT); INSERT INTO matchanaliz_workspaces VALUES('owner','immutable-user-records');");
 sql.exec(readFileSync(new URL('../drizzle/0003_crazy_kang.sql',import.meta.url),'utf8'));
 const statement=(query,args=[])=>({bind:(...next)=>statement(query,next),first:async()=>sql.prepare(query).get(...args)??null,all:async()=>({results:sql.prepare(query).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(query).run(...args).changes)}})});
 return {sql,db:{prepare:query=>statement(query)}};
}

test('a cold Worker reuses persisted public data, retains observation time, and never persists bookmaker prices',async t=>{
 t.mock.method(Date,'now',()=>fixed);const {sql,db}=database(),a=await load(),b=await load();const original=captured();original.pickcenter=[{provider:{name:'not-for-persistence'}}];let calls=0;
 await a.runWithSourceDatabase(db,async()=>{await a.readStoredSource(path,60000,false,async()=>{calls++;return original;});assert.equal(a.sourceStorageUsage().stored,1);});
 const saved=JSON.parse(sql.prepare('SELECT payload FROM matchanaliz_source_snapshots').get().payload);assert.equal(saved.pickcenter,undefined);
 await b.runWithSourceDatabase(db,async()=>{const row=await b.readStoredSource(path,60000,false,async()=>{throw Error('unexpected network');});assert.equal(row.origin,'persistent');assert.equal(row.observedAt,fixed);assert.equal(b.sourceStorageUsage().persistentHits,1);assert.deepEqual(b.readPlayerAppearances(row.data,'361'),b.readPlayerAppearances(original,'361'));});
 assert.equal(calls,1);assert.equal(sql.prepare('SELECT data FROM matchanaliz_workspaces').get().data,'immutable-user-records');sql.close();
});

test('expired completed summaries survive transient outage with explicit stale metadata and backoff; recovery refreshes them',async t=>{
 let clock=fixed;t.mock.method(Date,'now',()=>clock);const {sql,db}=database(),a=await load();let calls=0;
 await a.runWithSourceDatabase(db,()=>a.readStoredSource(path,1000,false,async()=>captured()));clock+=1001;
 await a.runWithSourceDatabase(db,async()=>{const data=await a.readStoredSource(path,1000,false,async()=>{calls++;throw new a.SourceReadError('http',429);});assert.equal(data.origin,'stale');assert.equal(data.observedAt,fixed);assert.equal(a.sourceStorageUsage().staleUses,1);});
 await a.runWithSourceDatabase(db,async()=>{const data=await a.readStoredSource(path,1000,true,async()=>{calls++;return captured();});assert.equal(data.origin,'stale');assert.equal(a.sourceStorageUsage().backoffSkips,1);});assert.equal(calls,1);
 clock+=30000;await a.runWithSourceDatabase(db,async()=>{const row=await a.readStoredSource(path,1000,true,async()=>{calls++;return captured();});assert.equal(row.origin,'network');assert.equal(row.observedAt,clock);});
 assert.equal(calls,2);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM matchanaliz_source_failures').get().n,0);sql.close();
});

test('expired schedules and scheduled-match lineups never become a stale last-five window',async t=>{
 let clock=fixed;t.mock.method(Date,'now',()=>clock);const {sql,db}=database(),a=await load(),schedule='eng.1/teams/361/schedule?season=2026';
 await a.runWithSourceDatabase(db,()=>a.readStoredSource(schedule,1000,false,async()=>({events:[]})));
 const current=captured();current.header.competitions[0].status.type.name='STATUS_SCHEDULED';
 await a.runWithSourceDatabase(db,()=>a.readStoredSource(path,1000,false,async()=>current));clock+=1001;
 for(const key of [schedule,path])await a.runWithSourceDatabase(db,async()=>{await assert.rejects(a.readStoredSource(key,1000,false,async()=>{throw new TypeError('offline');}));assert.equal(a.sourceStorageUsage().staleUses,0);});
 sql.close();
});

test('unavailable storage does not block real network reads or falsely report successful persistence',async t=>{
 t.mock.method(Date,'now',()=>fixed);const a=await load();const broken={prepare(){throw Error('private SQL details');}};
 await a.runWithSourceDatabase(broken,async()=>{const row=await a.readStoredSource(path,1000,false,async()=>captured());assert.equal(row.origin,'network');assert.equal(a.sourceStorageUsage().stored,0);assert.ok(a.sourceStorageUsage().persistenceFailures>0);assert.ok(!JSON.stringify(a.sourceStorageUsage()).includes('private'));});
});

test('normalized evidence requires schedule identity and preserves missing fields instead of zero',async t=>{
 t.mock.method(Date,'now',()=>fixed);const {sql,db}=database(),a=await load(),data=captured();const event={id:data.header.id,date:data.header.competitions[0].date,competitions:structuredClone(data.header.competitions)};
 const wrong=structuredClone(event);wrong.competitions[0].competitors[0].team.id='999';
 await a.runWithSourceDatabase(db,async()=>{
  await a.saveVerifiedSummary(wrong,data,'eng.1',fixed);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM matchanaliz_source_matches').get().n,0);
  await a.saveVerifiedSummary(event,data,'eng.1',fixed);
  const record=sql.prepare('SELECT * FROM matchanaliz_source_matches').get();assert.equal(record.player_count,28);assert.equal(record.event_id,event.id);assert.equal(record.first_half_corners,null);
  const response=await a.overview(),overview=await response.json();assert.equal(overview.status,'ready');assert.equal(overview.competitions[0].matches,1);assert.equal(overview.competitions[0].withPlayers,1);assert.equal(overview.competitions[0].withFirstHalfCorners,0);
  const changed=structuredClone(data);changed.rosters=[];await a.saveVerifiedSummary(event,changed,'eng.1',fixed-1000);assert.equal(sql.prepare('SELECT player_count FROM matchanaliz_source_matches').get().player_count,28);
 });sql.close();
});

test('a changed provider path can recover the verified completed summary but never a different match',async t=>{
 t.mock.method(Date,'now',()=>fixed);
 const {sql,db}=database(),a=await load(),data=captured();
 const event={id:data.header.id,date:data.header.competitions[0].date,competitions:structuredClone(data.header.competitions)};
 const offline=async()=>{throw new TypeError('offline');};
 await a.runWithSourceDatabase(db,async()=>{
  await a.readStoredSource(path,60_000,false,async()=>data);
  assert.equal(await a.completedMatchSummary(event,offline),null);
  await a.saveVerifiedSummary(event,data,'eng.1',fixed);
  const recovered=await a.completedMatchSummary(event,offline);
  assert.equal(recovered.stored,true);
  assert.deepEqual(a.readPlayerAppearances(recovered.data,'361'),a.readPlayerAppearances(data,'361'));
  const wrong=structuredClone(event);wrong.competitions[0].competitors[0].team.id='999';
  assert.equal(await a.completedMatchSummary(wrong,offline),null);
 });sql.close();
});

test('a verified lineup survives a small kickoff difference across UTC midnight',async t=>{
 t.mock.method(Date,'now',()=>fixed);
 const a=await load(),data=captured(),competition=data.header.competitions[0];
 competition.date='2026-11-21T00:02:00Z';
 competition.status.type.name='STATUS_SCHEDULED';
 const current={id:data.header.id,date:competition.date,competitions:[competition]};
 t.mock.method(globalThis,'fetch',async input=>{
  const url=new URL(input);
  if(url.pathname.endsWith('/scoreboard')){
   assert.equal(url.searchParams.get('dates'),'20261120-20261121');
   return Response.json({events:[current]});
  }
  if(url.pathname.endsWith('/schedule'))return Response.json({events:[]});
  return Response.json(data);
 });
 const home=competition.competitors.find(row=>row.homeAway==='home').team.displayName;
 const away=competition.competitors.find(row=>row.homeAway==='away').team.displayName;
 const query=new URLSearchParams({league:'ENG_1_premier-league',home,away,kickoff:'2026-11-20T23:59:00Z'});
 const result=await a.playersAPI(new Request('https://test/api/details?'+query));
 assert.equal(result.status,200);
 assert.deepEqual((await result.json()).lineup,[true,true]);
});

test('conflicting history IDs keep their slot without lending stats to either fixture',async t=>{
 t.mock.method(Date,'now',()=>fixed);
 const a=await load(),data=captured(),competition=data.header.competitions[0];
 const past={id:data.header.id,date:competition.date,competitions:[competition],league:{slug:'eng.1'}};
 const changed={...past,date:new Date(Date.parse(past.date)+86_400_000).toISOString()};
 const kickoff='2026-11-21T12:00:00Z';
 const current={id:'999998',date:kickoff,competitions:[{...competition,date:kickoff,status:{type:{name:'STATUS_SCHEDULED'}}}]};
 let requests=0;
 t.mock.method(globalThis,'fetch',async input=>{
  const url=new URL(input);
  if(url.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
  if(url.pathname.endsWith('/schedule'))return Response.json({events:url.pathname.includes('/all/')?[past]:[changed]});
  if(url.searchParams.get('event')===past.id)requests++;
  return Response.json({header:{id:current.id,competitions:current.competitions}});
 });
 const home=competition.competitors.find(row=>row.homeAway==='home').team.displayName;
 const away=competition.competitors.find(row=>row.homeAway==='away').team.displayName;
 const query=new URLSearchParams({league:'ENG_1_premier-league',home,away,kickoff,shots:'1'});
 const request=()=>new Request('https://test/api/details?'+query);
 const [counts,players]=await Promise.all([a.countsAPI(request()).then(r=>r.json()),a.playersAPI(request()).then(r=>r.json())]);
 assert.deepEqual(counts.teams,[[],[]]);
 assert.ok(counts.recent.every(rows=>rows.length===1&&rows[0].conflict&&rows[0].stats===null));
 assert.deepEqual(players.playerWindows.map(row=>[row.matches,row.available]),[[1,0],[1,0]]);
 assert.equal(requests,0);
});

test('source-specific keys keep women and men separate and expired retention is not revived',async t=>{
 let clock=fixed;t.mock.method(Date,'now',()=>clock);const {sql,db}=database(),a=await load();
 await a.runWithSourceDatabase(db,async()=>{await a.readStoredSource('uefa.wchampions/scoreboard?dates=20261120',1000,false,async()=>({events:[]}));await a.readStoredSource('uefa.champions/scoreboard?dates=20261120',1000,false,async()=>({events:[]}));});
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM matchanaliz_source_snapshots').get().n,2);
 await a.runWithSourceDatabase(db,()=>a.readStoredSource(path,1000,false,async()=>captured()));clock+=91*86400000;
 await a.runWithSourceDatabase(db,()=>assert.rejects(a.readStoredSource(path,1000,false,async()=>{throw Error('offline');})));sql.close();
});

test('completed-cache fallback does not rejuvenate the memory cache after network failure',async t=>{
 let clock=fixed;t.mock.method(Date,'now',()=>clock);const {sql,db}=database(),a=await load();
 t.mock.method(globalThis,'fetch',async()=>Response.json(captured()));
 await a.runWithSourceDatabase(db,()=>a.espnReadSession(true).read(path,1000,'summary'));clock+=1001;
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('offline');});
 for(let i=0;i<2;i++)await a.runWithSourceDatabase(db,async()=>{const session=a.espnReadSession();await session.read(path,1000,'summary');assert.equal(a.sourceStorageUsage().staleUses,1);assert.equal(session.observedAt(path),fixed);});
 assert.equal(calls,1);sql.close();
});


test('count and player API requests persist the same identity-checked match and reuse it after a Worker restart',async t=>{
 t.mock.method(Date,'now',()=>fixed);const {sql,db}=database(),a=await load(),b=await load(),data=captured();
 const past={id:data.header.id,date:data.header.competitions[0].date,competitions:structuredClone(data.header.competitions),league:{slug:'eng.1'}};
 const kickoff='2026-11-21T12:00:00Z',current={...structuredClone(past),id:'999999',date:kickoff};current.competitions[0].date=kickoff;current.competitions[0].status.type.name='STATUS_SCHEDULED';let historicalReads=0;
 t.mock.method(globalThis,'fetch',async input=>{
  const url=new URL(input);
  if(url.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
  if(url.pathname.endsWith('/schedule'))return Response.json({events:[past]});
  if(url.searchParams.get('event')===past.id){historicalReads++;return Response.json(data);}
  return Response.json({header:{id:current.id,competitions:current.competitions}});
 });
 const sides=current.competitions[0].competitors,home=sides.find(r=>r.homeAway==='home').team.displayName,away=sides.find(r=>r.homeAway==='away').team.displayName;
 const request=()=>new Request('https://test/api/details?'+new URLSearchParams({league:'ENG_1_premier-league',home,away,kickoff}));
 await a.runWithSourceDatabase(db,async()=>{const response=await a.countsAPI(request());assert.equal(response.status,200);const body=await response.json();assert.ok(body.sourceStorage.stored>0);});
 assert.equal(historicalReads,1);assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM matchanaliz_source_matches').get().n,1);
 await b.runWithSourceDatabase(db,async()=>{const response=await b.playersAPI(request());assert.equal(response.status,200);const body=await response.json();assert.ok(body.sourceStorage.persistentHits>0);assert.deepEqual(body.playerWindows.map(row=>row.available),[1,1]);assert.deepEqual(body.players,[[],[]]);});
 assert.equal(historicalReads,1,'the public historical summary is not downloaded twice');
 assert.equal(sql.prepare('SELECT player_count FROM matchanaliz_source_matches').get().player_count,28);sql.close();
});
