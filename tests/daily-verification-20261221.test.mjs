import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
const j=path=>JSON.parse(readFileSync(path,'utf8'));
const {outputFiles}=await build({stdin:{contents:`export {dailyEvidence} from './app/analysis/daily-outcome';`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {dailyEvidence}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
test('daily additions apply only after verification, preserve old evidence, and never fabricate half-time counts',()=>{
 const locked=j('public/daily-series-20261116.json'), additions=j('app/data/daily-verification-20261221.json');
 const rounds=new Map(locked.matches.map(x=>[x.id,x]));
 const prior={...j('app/data/verified-extension-20261212.json').daily,...j('app/data/daily-verified-results.json')};
 assert.ok(Object.keys(additions).length>=28);
 for(const [id,r] of Object.entries(additions)){
  const checked=Date.parse(r.checkedAt), m=rounds.get(id);
  assert.ok(m&&Date.parse(locked.generatedAt)<Date.parse(m.kickoff));
  assert.ok(checked>=Date.parse(m.kickoff)+90*60_000);
  assert.ok(!Object.hasOwn(prior,id));
  assert.equal(dailyEvidence(id,checked-1),null);
  assert.deepEqual(dailyEvidence(id,checked).outcome.score,r.score.split('-').map(Number));
  assert.equal(dailyEvidence(id,checked).outcome.counts,undefined);
  assert.deepEqual(dailyEvidence(id,checked).outcome.halfScore,r.halfScore?r.halfScore.split('-').map(Number):r.score==='0-0'?[0,0]:undefined);
 }
 assert.deepEqual(dailyEvidence('DAILY-0001',Date.parse('2026-12-21')).outcome.score,[0,1]);
});
