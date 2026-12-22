import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';

const {outputFiles}=await build({entryPoints:[new URL('../lib/espn-soccer.ts',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
const {espnReadSession}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

test('a slower older request cannot overwrite a newer completed refresh',async t=>{
  const bodies=[];
  t.mock.method(globalThis,'fetch',async()=>{
    const body=deferred(),version=bodies.length;bodies.push(body);
    return {ok:true,json:async()=>{await body.promise;return {version};}};
  });
  const path='eng.1/summary?event=cache-race';
  const older=espnReadSession(true).read(path,1000,'summary');
  await tick();
  const newer=espnReadSession(true).read(path,1000,'summary');
  await tick();bodies[1].resolve();await newer;
  bodies[0].resolve();await older;
  const cached=await espnReadSession().read(path,1000,'summary');
  assert.equal(cached.version,1);assert.equal(bodies.length,2);
});

test('one source session runs at most four reads and starts timeouts only after queue admission',async t=>{
  const bodies=[],timeouts=[];
  let active=0,peak=0;
  t.mock.method(AbortSignal,'timeout',duration=>{timeouts.push(duration);return new AbortController().signal;});
  t.mock.method(globalThis,'fetch',async()=>{
    const body=deferred();bodies.push(body);
    active++;peak=Math.max(peak,active);
    return {ok:true,json:async()=>{await body.promise;active--;return {events:[]};}};
  });
  const source=espnReadSession(true);
  const reads=Array.from({length:10},(_,i)=>source.read('all/scoreboard?queue='+i,1000,'fixture'));
  await tick();
  assert.equal(bodies.length,4);
  assert.equal(timeouts.length,4);
  // Headers alone do not release a slot. JSON/body processing remains in it.
  await tick();assert.equal(bodies.length,4);
  bodies[0].resolve();await tick();
  assert.equal(bodies.length,5);
  assert.equal(timeouts.length,5);
  for(let start=1;start<10;){
    const end=bodies.length;
    for(let i=start;i<end;i++)bodies[i].resolve();
    start=end;await tick();
  }
  await Promise.all(reads);
  assert.equal(peak,4);
  assert.equal(active,0);
  assert.deepEqual(timeouts,new Array(10).fill(11_000));
  assert.deepEqual(source.issues,[]);
});

test('pending and queued refreshes deduplicate only within their owner and completed data is shared',async t=>{
  const bodies=[];
  t.mock.method(globalThis,'fetch',async()=>{
    const body=deferred();bodies.push(body);
    return {ok:true,json:async()=>{await body.promise;return {events:[]};}};
  });
  const source=espnReadSession(true);
  const blockers=Array.from({length:4},(_,i)=>source.read('all/scoreboard?dedup-block='+i,1000,'fixture'));
  const first=source.read('all/scoreboard?dedup-target=1',1000,'fixture');
  const same=source.read('all/scoreboard?dedup-target=1',1000,'fixture');
  await tick();assert.equal(bodies.length,4);
  const otherSession=espnReadSession();
  const independent=otherSession.read('all/scoreboard?dedup-target=1',1000,'fixture');
  // A second Worker invocation must own its own pending fetch and body.
  await tick();assert.equal(bodies.length,5);
  bodies[0].resolve();await tick();assert.equal(bodies.length,6);
  bodies.slice(1).forEach(body=>body.resolve());
  const [a,b,c]=await Promise.all([first,same,independent]);
  await Promise.all(blockers);
  assert.equal(a,b);assert.notEqual(a,c);assert.deepEqual(a,c);
  const cached=await espnReadSession().read('all/scoreboard?dedup-target=1',1000,'fixture');
  assert.ok(cached===a||cached===c);assert.equal(bodies.length,6);
  const fresh=espnReadSession(true).read('all/scoreboard?dedup-target=1',1000,'fixture');
  await tick();assert.equal(bodies.length,7);
  bodies[6].resolve();await fresh;
});

test('HTTP, JSON, network and body-timeout failures release slots and allow uncached recovery',async t=>{
  const holds=Array.from({length:4},deferred);
  let calls=0,healthy=false,cancelled=0;
  t.mock.method(globalThis,'fetch',async()=>{
    const index=calls++;
    if(healthy||index>=4)return Response.json({events:[]});
    if(index===0)return {ok:false,status:403,body:{cancel:async()=>{cancelled++;await holds[0].promise;}}};
    if(index===2){await holds[2].promise;throw new TypeError('private network details');}
    return {ok:true,json:async()=>{
      await holds[index].promise;
      if(index===1)throw new SyntaxError('private JSON body');
      throw new DOMException('private body details','AbortError');
    }};
  });
  const source=espnReadSession(true);
  const reads=Array.from({length:5},(_,i)=>source.read('all/scoreboard?failure-queue='+i,1000,'fixture').catch(()=>null));
  await tick();assert.equal(calls,4);assert.equal(cancelled,1);
  holds.forEach(hold=>hold.resolve());
  const results=await Promise.all(reads);
  assert.equal(calls,5);assert.deepEqual(results.slice(0,4),[null,null,null,null]);
  assert.deepEqual(results[4],{events:[]});
  assert.deepEqual(source.issues.map(issue=>issue.reason).sort(),['http','invalid-response','network','timeout']);
  assert.ok(!JSON.stringify(source.issues).includes('private'));
  healthy=true;
  const retry=espnReadSession();
  await Promise.all(Array.from({length:4},(_,i)=>retry.read('all/scoreboard?failure-queue='+i,1000,'fixture')));
  assert.equal(calls,9);assert.deepEqual(retry.issues,[]);
});
