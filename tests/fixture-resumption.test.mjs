import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles}=await build({entryPoints:['app/analysis/fixture-resumption.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {officialResumptionNotices,resumptionLeague}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const at=Date.parse('2026-12-09T00:30:00+03:00');
test('verified interrupted fixtures are dated schedule notices, without predictive or score fields',()=>{
 const rows=officialResumptionNotices(at,'today',resumptionLeague,'','');
 assert.deepEqual(rows.map(row=>row.id),['upl-15975','upl-15940']);
 assert.ok(rows.every(row=>Date.parse(row.scheduledAt)===Date.parse('2026-12-09T14:00:00+03:00')));
 assert.ok(rows.every(row=>!('score' in row)&&!('kickoff' in row)&&!('forecast' in row)));
 assert.deepEqual(officialResumptionNotices(at,'today',null,'karpaty','').map(row=>row.id),['upl-15975']);
});
test('leave continuation notices out of unrelated dates, competitions and overnight fixtures',()=>{
 assert.equal(officialResumptionNotices(at,'today','SWE_1_allsvenskan','','').length,0);
 assert.equal(officialResumptionNotices(at,'tonight',null,'','').length,0);
 assert.equal(officialResumptionNotices(at,'today',null,'','2026-12-10').length,0);
 assert.equal(officialResumptionNotices(at+86400000,'today',null,'','').length,0);
 assert.equal(officialResumptionNotices(at+86400000,'yesterday',null,'','').length,2);
});

test("confirmed continuation scores appear only after verification and remain display-only",()=>{
 const checked=Date.parse("2026-12-09T13:11:00Z");
 assert.ok(officialResumptionNotices(checked-1,"today",null,"","").every(row=>row.final===undefined));
 const completed=officialResumptionNotices(checked,"today",null,"","");
 assert.deepEqual(completed.map(row=>row.final),[[1,2],[2,0]]);
 assert.ok(completed.every(row=>!("kickoff" in row)&&!("forecast" in row)));
});
