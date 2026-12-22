import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{contents:`
 export {readSearchLeague} from './lib/league-fixtures';
 export {leagues} from './app/analysis/league-catalog';
 export {parseTffCupRound,tffCupPage} from './lib/tff-cup';
 export {upcomingFixtures} from './app/analysis/upcoming-fixtures';
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {readSearchLeague,leagues,parseTffCupRound,tffCupPage,upcomingFixtures}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league=leagues.find(x=>x.id==='tr-kupa');
const mainRow=(date='22 Aralık 2026 14:30',home='3600',away='3661',score='5-4 (P)')=>`
<tr align="center">
 <span id="c_kupaMaclari_ctl01_lblTarih">${date}</span>
 <a id="c_kupaMaclari_ctl01_lblTakim1" href="Default.aspx?pageID=28&amp;kulupID=${home}">Takım</a>
 <a id="c_kupaMaclari_ctl01_lblSkor" href="Default.aspx?pageID=29&amp;macId=376877">${score}</a>
 <a id="c_kupaMaclari_ctl01_lblTakim2" href="Default.aspx?pageID=28&amp;kulupID=${away}">Diğer</a>
</tr>`;
test('verified fifth-round fallback lists all 16, including five on Tuesday, without forecasts',async()=>{
 const now=Date.parse('2026-12-22T08:00:00Z');
 const feed=await readSearchLeague(league,2026,async()=>new Response('',{status:503}),now);
 assert.equal(feed.fixtures.length,16);
 assert.equal(feed.partial,true);
 assert.ok(league.cup&&league.forecastUnsupported);
 const today=upcomingFixtures([feed],'today',now).rows.map(r=>r.candidate.fixture);
 assert.deepEqual(today.map(f=>f.id),['tff-376877','tff-376876','tff-376875','tff-376878','tff-376879']);
 assert.ok(today.every(f=>f.score===null&&f.sourceUrl.startsWith('https://www.tff.org/')));
 const expired=await readSearchLeague(league,2026,async()=>new Response('',{status:503}),Date.parse('2026-12-27T12:00:00Z'));
 assert.deepEqual(expired.fixtures.map(f=>f.id),['tff-376877','tff-376876','tff-376875','tff-376878','tff-376879']);
 assert.ok(expired.fixtures.every(f=>f.regularTimeVerified===true));
});
test('official times update on exact home/away identity, not on reversed teams or conflicting dates',async()=>{
 const now=Date.parse('2026-12-22T08:00:00Z');
 assert.equal(parseTffCupRound(mainRow('31 Aralık 2025 14:30')).length,0);
 assert.equal(parseTffCupRound(mainRow('22 Aralık 2026 14:30','3661','3600')).length,0);
 assert.equal(parseTffCupRound(mainRow()+mainRow('22 Aralık 2026 15:00')).length,0);
 const feed=await readSearchLeague(league,2026,async url=>{
   assert.equal(url,tffCupPage);return new Response(mainRow('22 Aralık 2026 15:00'));
 },now);
 const updated=feed.fixtures.find(f=>f.id==='tff-376877');
 assert.equal(updated.kickoff,'2026-12-22T12:00:00.000Z');
 assert.equal(updated.score,null);
 assert.equal(feed.fixtures.length,16);
});
test('independently confirmed December 22 cup finals restore exact regular-time scores only',async()=>{
 const now=Date.parse('2026-12-22T20:13:00Z');
 for(const request of [async()=>new Response('',{status:503}),async()=>new Response(mainRow('22 Aralık 2026 14:30','3600','3661','2-1'))]){
  const feed=await readSearchLeague(league,2026,request,now);
  for(const [id,score] of [['tff-376877',[2,1]],['tff-376876',[5,3]],['tff-376875',[1,3]],['tff-376878',[2,0]],['tff-376879',[6,1]]]){
   const f=feed.fixtures.find(x=>x.id===id);assert.deepEqual(f.score,score);assert.equal(f.regularTimeVerified,true);
  }
  assert.equal(feed.fixtures.find(x=>x.id==='tff-376881').score,null);
 }
 const shifted=await readSearchLeague(league,2026,async()=>new Response(mainRow('22 Aralık 2026 15:00')),now);
 assert.equal(shifted.fixtures.find(f=>f.id==='tff-376877').score,null);
});
