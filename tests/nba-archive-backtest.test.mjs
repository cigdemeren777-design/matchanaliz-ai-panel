import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const f=(name)=>JSON.parse(readFileSync(name,'utf8'));
test('50k NBA archive preserves exact period sample counts and separate holdout',()=>{
 const {report,eras,sources}=f('app/basketball/archive-backtest.json');
 const sum=(arr)=>arr.reduce((a,b)=>a+b,0);
 assert.equal(report.n,50000);
 assert.equal(sum(eras.map(x=>x.n)),report.n);
 assert.equal(sum(Object.values(sources)),report.n);
 assert.equal(sum(eras.map(x=>x.candidate.hits)),report.candidate.hits);
 assert.equal(sum(eras.map(x=>x.baseline.hits)),report.baseline.hits);
 assert.equal(report.candidate.hits,33865);
 assert.equal(report.baseline.hits,32879);
 assert.equal(eras.at(-1).n,2290);
 assert.equal(f('app/basketball/validated-form-model.json').validation.games,2294);
 assert.ok(Math.abs(report.candidate.total_mae-report.baseline.total_mae)<1e-12);
 for(const r of [report,...eras])for(const k of ['candidate','baseline'])assert.equal(r[k].accuracy,r[k].hits/r.n);
});

test('230.5 uses a separate fixed 35k sample and nested recent periods',()=>{
 const {all,recent,current}=f('app/basketball/totals-replay.json');
 assert.deepEqual([all.n,all.hits,all.before,all.under],[35000,30158,30038,29731]);
 assert.deepEqual([recent.n,recent.hits,recent.before],[4934,3074,2953]);
 assert.ok(all.start<recent.start&&recent.start<current.start);
 assert.ok(current.n<recent.n&&recent.n<all.n);
 for(const s of [all,recent,current]){
  assert.equal(s.end,'2026-12-21');
  assert.ok(s.hits<=s.n&&s.brier>=0&&s.brier<=1);
 }
});
