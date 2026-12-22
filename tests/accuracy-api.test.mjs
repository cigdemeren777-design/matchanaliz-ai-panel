import assert from 'node:assert/strict';import test from 'node:test';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {build} from 'esbuild';
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../drizzle/0002_flippant_stardust.sql',import.meta.url),'utf8'));
const context={user:'owner',feed:null};
const env={DB:{prepare(query){return {bind(...args){return {async raw(){const s=sql.prepare(query);s.setReturnArrays(true);return s.all(...args);},async run(){return {meta:sql.prepare(query).run(...args)};}};}};}}};
globalThis.accuracyAPITest={env,context,headers:async()=>new Headers(context.user?{'oai-authenticated-user-id':context.user,'oai-authenticated-user-email':'test@example.test'}:{})};
const {outputFiles}=await build({stdin:{resolveDir:new URL('..',import.meta.url).pathname,contents:`export {POST} from './app/api/prediction-accuracy/route';export {accuracyTotals} from './app/analysis/accuracy';export {accuracyModelGroups,archiveSelectionKey} from './lib/accuracy-scan';`},bundle:true,platform:'node',format:'esm',write:false,plugins:[{name:'runtime',setup(b){
 b.onResolve({filter:/^(cloudflare:workers|next\/headers|next\/navigation)$/},({path})=>({path,namespace:'runtime'}));
 b.onResolve({filter:/analysis\/feed-source$/},()=>({path:'feed',namespace:'runtime'}));
 b.onLoad({filter:/.*/,namespace:'runtime'},({path})=>({contents:{
 'cloudflare:workers':'export const env=globalThis.accuracyAPITest.env;',
 'next/headers':'export const headers=globalThis.accuracyAPITest.headers;',
 'next/navigation':'export function redirect(){}',
 feed:'const ctx=globalThis.accuracyAPITest.context;export async function readLeague(){if(!ctx.feed)throw Error("offline");return ctx.feed;}export function seasonStart(date){return date.getUTCFullYear()-Number(date.getUTCMonth()<6);}',
 }[path]}));
}}]});
const {POST,accuracyTotals,archiveSelectionKey,accuracyModelGroups}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));delete globalThis.accuracyAPITest;
const fixed=Date.parse('2026-11-20T12:00:00Z'),kickoff='2026-11-18T18:00:00Z';
const request=(body,origin='https://test')=>new Request('https://test/api/prediction-accuracy',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)});
function insert(id,owner,index,savedAt=fixed-4*86400000){const match={leagueId:'en',season:2026,fixtureId:'fixture-'+index,home:'Home '+index,away:'Away '+index,kickoff,markets:['home']};
 sql.prepare('INSERT INTO matchanaliz_tracked_coupons(id,owner,fingerprint,saved_at,model_version,probability,matches,hit,next_check_at) VALUES(?,?,?,?,?,?,?,?,?)').run(id,owner,id,savedAt,'original-locked-model',.6,JSON.stringify([match]),0,fixed-1);
 return {id:match.fixtureId,home:match.home,away:match.away,kickoff,score:[2,1]};}

test('scanner traverses every owner coupon beyond the existing fifty-row display limit without modifying frozen rows',async t=>{
 t.mock.method(Date,'now',()=>fixed);context.user='owner';const fixtures=[];
 for(let i=0;i<61;i++)fixtures.push(insert('c'+String(i).padStart(3,'0'),'owner',i));
 insert('other-person','someone-else',999);context.feed={fixtures};
 const before=sql.prepare('SELECT * FROM matchanaliz_tracked_coupons ORDER BY id').all();let next={phase:'coupons'},observations=[],scanned=0,pages=0;
 while(next.phase==='coupons'){
  const response=await POST(request({...next,asOf:fixed}));assert.equal(response.status,200);const data=await response.json();
  assert.equal(data.accountScope,'owner');assert.ok(!JSON.stringify(data).includes('Home 999'));
  scanned+=data.scanned;observations.push(...data.observations);next=data.next;pages++;
 }
 assert.equal(scanned,61);assert.equal(pages,7);const coupons=accuracyTotals(observations.filter(o=>o.origin==='coupon'));assert.equal(coupons.correct,61);assert.equal(coupons.rate,1); assert.ok(observations.filter(o=>o.origin==='model'&&o.group==='personal').length>=61,'personal coupon legs keep their own cohort over the real API');
 assert.deepEqual(sql.prepare('SELECT * FROM matchanaliz_tracked_coupons ORDER BY id').all(),before,'stored hit flags, markets, model and probabilities stay unchanged');
});

test('owner authentication, origin, cursor and scan snapshot boundaries are enforced',async t=>{
 t.mock.method(Date,'now',()=>fixed);context.user=undefined;
 assert.equal((await POST(request({phase:'coupons'}))).status,401);
 const global=await POST(request({phase:'model',cursor:'0'}));assert.equal(global.status,200);assert.equal((await global.json()).accountScope,'guest');
 context.user='someone-else';const own=await (await POST(request({phase:'coupons'}))).json();assert.equal(own.scanned,1);assert.equal(own.accountScope,'someone-else');
 assert.equal((await POST(request({phase:'coupons'},'https://other.test'))).status,403);
 assert.equal((await POST(request({phase:'model',owner:'owner'}))).status,400);
 assert.equal((await POST(request({phase:'model',cursor:'999'}))).status,400);
 assert.equal((await POST(request({phase:'coupons',cursor:'../../other'}))).status,400);
 assert.equal((await POST(request({phase:'model',asOf:fixed+1}))).status,400);
 assert.equal((await POST(request('x'.repeat(5000)))).status,413);
 context.user='new-owner';insert('late-coupon','new-owner',222,fixed+1);
 assert.equal((await (await POST(request({phase:'coupons',asOf:fixed}))).json()).scanned,0);
});

test('archived exclusions cannot be graded from a single feed after the exclusion is verified',async t=>{
 const asOf=Date.parse('2026-11-29T00:00:00Z');
 t.mock.method(Date,'now',()=>asOf);
 context.user=undefined;
 for(const id of ['TEST-0050','TEST-0051','TEST-0053','TEST-0055','TEST-0064','TEST-0068']){
  const index=accuracyModelGroups.findIndex(group=>group.some(row=>row.id===id));
  const row=accuracyModelGroups[index].find(row=>row.id===id);
  context.feed={fixtures:[{...row,kickoff:row.day+'T15:00:00Z',score:[0,2]}]};
  const result=await POST(request({phase:'model',cursor:String(index),asOf}));
  assert.equal(result.status,200);
  const {observations}=await result.json();
  for(const market of row.markets){
   const key=archiveSelectionKey(row,market);
   assert.equal(observations.find(item=>item.key===key)?.status,'unverified',id);
  }
 }
});

test('a conflicting half-time score invalidates only selections that depend on that period',async t=>{
 const asOf=Date.parse('2026-11-29T00:00:00Z');
 t.mock.method(Date,'now',()=>asOf);
 context.user=undefined;
 const index=accuracyModelGroups.findIndex(group=>group.some(row=>row.id==='DAILY-0004'));
 const row=accuracyModelGroups[index].find(row=>row.id==='DAILY-0004');
 context.feed={fixtures:[{...row,score:[2,1],halfScore:[0,1]}]};
 const result=await POST(request({phase:'model',cursor:String(index),asOf}));
 assert.equal(result.status,200);
 const {observations}=await result.json();
 const grade=market=>observations.find(item=>item.key===archiveSelectionKey(row,market))?.status;
 assert.equal(grade('iy-1x'),'conflict');
 assert.equal(grade('over-1.5'),'correct');
});
