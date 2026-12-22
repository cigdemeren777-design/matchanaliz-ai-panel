import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
const j=name=>JSON.parse(readFileSync(`app/data/${name}.json`,'utf-8'));
const {outputFiles}=await build({stdin:{contents:`
 export {baseMatches,matchHit,resultSchema,statistics} from './app/data/records';
 export {verifiedForward} from './app/data/verified-forward';
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {baseMatches,matchHit,resultSchema,statistics,verifiedForward}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
test('new results are valid, unique, settled after match day and never overwrite a previous result',()=>{
 const added=j('forward-verification-20261221'),old={...j('verified-extension-20261212').forward,...j('forward-results')};
 const seeds=new Map(j('seed').pros.map(m=>[m.id,m]));
 assert.equal(Object.keys(added).length,136);
 for(const [id,result] of Object.entries(added)){
  const m=seeds.get(id);
  assert.ok(m?.locked&&m.predictedAt.slice(0,10)<m.date&&m.date<result.checkedAt.slice(0,10));
  assert.ok(!Object.hasOwn(old,id));
  assert.equal(result.status,'verified');
  assert.ok(resultSchema.safeParse(result).success,id);
  assert.match(result.source1,/https:\/\/www\.espn\.com\/soccer\/match\/_\/gameId\/\d+$/);
  assert.deepEqual(verifiedForward[id],result);
  const live=baseMatches.find(b=>b.id===id);
  for(const field of ['home','away','date','time','pick','prob','predictedAt','locked'])assert.deepEqual(live[field],m[field]);
 }
 for(const [id,r] of Object.entries(old))assert.deepEqual(verifiedForward[id],r);
 const fixtures=baseMatches.filter(m=>m.cohort==='forward'&&m.model==='Poisson'&&seeds.has(m.id));
 assert.equal(fixtures.length,500);
 assert.equal(statistics(fixtures).n,477);
 for(const [id,expected] of [['TEST-0350',true],['TEST-0357',false],['TEST-0490',true]])assert.equal(matchHit(fixtures.find(m=>m.id===id)),expected);
});
