import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({entryPoints:['app/analysis/cup-preview.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {verifiedCupPreview}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const fixture={home:'Man City',away:'Bradford City',kickoff:'2026-12-15T20:00:00.000Z'};
const candidate={fixture,feed:{season:2026,league:{slug:'ENG_CUP_efl-cup'}}};
test('City–Bradford preview has linked factual results, context, and separate shootout rules',()=>{
 const preview=verifiedCupPreview(candidate);
 assert.ok(preview);
 assert.equal(preview.observations.length,4);
 assert.ok(preview.observations.every(row=>row.url.startsWith('https://')));
 assert.match(preview.rule,/doğrudan seri penaltı/);
 assert.doesNotMatch(preview.headline,/%/);
});
test('the note cannot leak into another fixture, competition, date, or postponed match',()=>{
 for(const f of [{away:'Chelsea'},{home:'Bradford City',away:'Man City'},{kickoff:'2026-12-16T20:00:00Z'},{postponed:true},{dateOnly:true}]){
  assert.equal(verifiedCupPreview({...candidate,fixture:{...fixture,...f}}),null);
 }
 assert.equal(verifiedCupPreview({...candidate,feed:{...candidate.feed,league:{slug:'ENG_CUP_fa-cup'}}}),null);
});
test('Bologna–Palermo opens source-linked Coppa Italia analysis without numerical claims',()=>{
 const italian={fixture:{...fixture,home:"Bologna FC 1909",away:"Palermo FC"},feed:{season:2026,league:{slug:"ITA_CUP_coppa-italia"}}};
 const preview=verifiedCupPreview(italian);
 assert.match(preview.headline,/Bologna/);
 assert.match(preview.rule,/doğrudan seri penaltı/);
 assert.match(preview.ruleSource,/Coppa Italia/);
 assert.ok(preview.observations.some(row=>row.text.includes("Juan Miranda")&&row.url.includes("bolognafc.it")));
 assert.equal(verifiedCupPreview({...italian,fixture:{...italian.fixture,away:"Fiorentina"}}),null);
 assert.equal(verifiedCupPreview({...italian,fixture:{...italian.fixture,home:"Bologna Women"}}),null);
 assert.equal(verifiedCupPreview({...italian,feed:{...italian.feed,league:{slug:"ITA_1_serie-a"}}}),null);
});
