import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export {GET as counts} from './app/api/match-count-history/route';export {GET as players} from './app/api/match-insights/route';export {espnReadSession} from './lib/espn-soccer';export {detailSourceMessage} from './app/analysis/detail-source';`},bundle:true,platform:'node',format:'esm',write:false});
const {counts,players,espnReadSession,detailSourceMessage}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=Date.parse('2026-11-17T22:00:00Z'),kickoff='2026-11-18T02:30:00Z';
const teams=[{homeAway:'home',team:{id:'203',displayName:'Mexico'}},{homeAway:'away',team:{id:'1038',displayName:'Jamaica'}}];
const event=(id,date,status='STATUS_FULL_TIME')=>({id,date,league:{slug:'concacaf.nations.league'},competitions:[{date,competitors:teams,status:{type:{name:status}}}]});
const current=event('999999',kickoff,'STATUS_SCHEDULED'),past=event('100001','2026-11-15T12:00:00Z');
const request=()=>new Request('https://test/api/details?'+new URLSearchParams({league:'INTL_concacaf-nations',home:'Meksika',away:'Jamaika',kickoff,refresh:'1'}));

test('both detail APIs distinguish upstream fixture HTTP failure from an unmatched fixture',async t=>{
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',async()=>new Response('private provider body',{status:403}));
 for(const route of [counts,players]){
  const response=await route(request()),data=await response.json();
  assert.equal(response.status,503);assert.equal(data.status,'unavailable');
  assert.deepEqual(data.sourceIssues,[{stage:'fixture',reason:'http',status:403,requests:1}]);
  assert.ok(!JSON.stringify(data).includes('private provider body'));
 }
});

test('failed schedule queries stay visible instead of being presented as a successful empty history',async t=>{
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',async input=>{
  const u=new URL(input);
  if(u.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
  if(u.pathname.endsWith('/schedule'))return new Response('throttled',{status:429});
  return Response.json({header:{id:current.id,competitions:current.competitions}});
 });
 for(const route of [counts,players]){
  const data=await(await route(request())).json();
  const history=data.sourceIssues.find(issue=>issue.stage==='history');
  assert.ok(history);assert.equal(history.reason,'http');assert.equal(history.status,429);assert.ok(history.requests>0);
  assert.ok(detailSourceMessage(history).includes('429'));
  if(data.players)assert.deepEqual(data.players,[[],[]]);
  if(data.teams)assert.deepEqual(data.teams,[[],[]]);
 }
});

test('failed historical summaries preserve the chosen last-five window and report summary access failure',async t=>{
 t.mock.method(Date,'now',()=>now);
 t.mock.method(globalThis,'fetch',async input=>{
  const u=new URL(input);
  if(u.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
  if(u.pathname.endsWith('/schedule'))return Response.json({events:[past]});
  if(u.searchParams.get('event')===current.id)return Response.json({header:{id:current.id,competitions:current.competitions}});
  throw new TypeError('private network details');
 });
 for(const route of [counts,players]){
  const data=await(await route(request())).json();
  assert.ok(data.sourceIssues.some(issue=>issue.stage==='summary'&&issue.reason==='network'));
  assert.ok(!JSON.stringify(data).includes('private network details'));
  if(data.playerWindows)assert.deepEqual(data.playerWindows.map(row=>row.matches),[1,1]);
  if(data.recent)assert.equal(data.recent[0][0].stats,null);
 }
});

test('empty valid schedules are different from timeout or invalid JSON responses, and retries recover',async t=>{
 t.mock.method(Date,'now',()=>now);
 let failure='empty';
 t.mock.method(globalThis,'fetch',async input=>{
  const u=new URL(input);
  if(failure==='timeout')throw new DOMException('secret timeout details','TimeoutError');
  if(failure==='json')return new Response('<html>secret error</html>',{status:200});
  if(failure==='null')return Response.json(null);
  if(failure==='bad-calendar')return Response.json({events:'private invalid calendar'});
  if(failure==='body-timeout')return {ok:true,json:async()=>{throw new DOMException('private body details','AbortError');}};
  if(u.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
  if(u.pathname.endsWith('/schedule'))return Response.json({events:[]});
  return Response.json({header:{id:current.id,competitions:current.competitions}});
 });
 for(const route of [counts,players])assert.deepEqual((await(await route(request())).json()).sourceIssues,[]);
 failure='timeout';
 assert.equal((await(await players(request())).json()).sourceIssues[0].reason,'timeout');
 failure='json';
 assert.equal((await(await counts(request())).json()).sourceIssues[0].reason,'invalid-response');
 for(const bad of ['null','bad-calendar']){
  failure=bad;
  for(const route of [counts,players])assert.equal((await(await route(request())).json()).sourceIssues[0].reason,'invalid-response');
 }
 failure='body-timeout';
 assert.equal((await(await counts(request())).json()).sourceIssues[0].reason,'timeout');
 failure='empty';
 assert.deepEqual((await(await players(request())).json()).sourceIssues,[]);
 // Failed shared cache promises must be evicted so a normal retry can succeed.
 failure='timeout';const first=espnReadSession();await assert.rejects(first.read('eng.1/scoreboard?test=retry',1000,'fixture'));
 failure='empty';const retry=espnReadSession();await retry.read('eng.1/scoreboard?test=retry',1000,'fixture');assert.deepEqual(retry.issues,[]);
});
