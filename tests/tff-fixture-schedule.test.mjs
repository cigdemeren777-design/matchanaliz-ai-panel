import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {parseTffSchedule,mergeTffSchedule,readTffSchedule} from './lib/tff-fixture-schedule';
 export {readSearchLeague} from './lib/league-fixtures';export {applyOfficialScoreEvidence} from './lib/official-score-evidence';`},bundle:true,platform:'node',format:'esm',write:false});
const {parseTffSchedule,mergeTffSchedule,readTffSchedule,readSearchLeague,applyOfficialScoreEvidence}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league={id:'tr',slug:'TUR_1_super-lig',name:'Süper Lig'};
const season=2026, now=Date.parse('2026-12-09T06:10:00Z'), kickoff='2026-12-11T17:00:00.000Z';
const schedule='<h2>Trendyol Süper Lig 2026-2027 Sezonu Fikstürü</h2>';
const row=(d='11.12.2026',home='3199',away='3678',id='317915',mark='-')=>`<tr class="haftaninMaclariTr">
 <td class="haftaninMaclariTarih"><span>${d}</span><span>20:00</span></td>
 <td class="haftaninMaclariEv"><a href="Default.aspx?pageId=28&amp;kulupID=${home}">Potential new sponsored name</a></td>
 <td class="haftaninMaclariSkor"><a href="Default.aspx?pageId=29&macId=${id}">${mark}</a></td>
 <td class="haftaninMaclariDeplasman"><a href="Default.aspx?pageId=28&kulupID=${away}">Other team</a></td>
 </tr>`;
const tff=schedule+row();
test('TFF uses stable club IDs, Istanbul kickoff, and explicit scheduled rows only',()=>{
 const [r]=parseTffSchedule(tff,season,now);
 assert.deepEqual([r.id,r.home,r.away,r.kickoff,r.score],['tff-317915','Çorum','Amedspor',kickoff,null]);
 for(const bad of [schedule+row('31.02.2027'),schedule+row('09.12.2026','3199','999'),schedule+row('11.12.2026','3199','3678','317915','Ertelendi'),
  schedule+row('11.12.2026','3199','3678','317915','3 - 1'),schedule+row('29.12.2026'),schedule+row()+row(),tff.replace('2026-2027','2025-2026')])
   assert.deepEqual(parseTffSchedule(bad,season,now),[]);
});
test('TFF fills a missing match and corrects one upcoming duplicate without replacing stable IDs or settled or postponed rows',async()=>{
 const o=await readTffSchedule(league,season,async()=>new Response(tff),now);
 const f={league,season,fixtures:[],source:{name:'primary',url:'https://example.test/'},fetchedAt:new Date(now).toISOString()};
 const [row]=o.fixtures;
 assert.deepEqual(mergeTffSchedule(f,o,now).fixtures,[row]);
 const prior={...row,id:'original',kickoff:'2026-12-12T17:00:00Z'};
 const update=mergeTffSchedule({...f,fixtures:[prior]},o,now);
 assert.equal(update.fixtures.length,1);assert.equal(update.fixtures[0].id,'original');assert.equal(update.fixtures[0].kickoff,kickoff);
 for(const old of [{...prior,postponed:true},{...prior,score:[0,0]}]){
  assert.deepEqual(mergeTffSchedule({...f,fixtures:[old]},o,now).fixtures,[old]);
 }
});
test('official fixture survives primary outage and a stale alternate date from ESPN',async()=>{
 const result=await readSearchLeague(league,season,async url=>{
  if(String(url).includes('tff.org'))return new Response(tff);
  if(String(url).includes('espn.com'))return Response.json({events:[{
   id:'400419000',date:'2026-12-13T17:00:00Z',competitions:[{status:{type:{name:'STATUS_SCHEDULED'}},competitors:[
    {homeAway:'home',team:{displayName:'Çorum'}},{homeAway:'away',team:{displayName:'Amedspor'}}
   ]}]}]});
  return new Response('',{status:503});
 },now);
 assert.equal(result.partial,true);assert.equal(result.fixtures.length,1);assert.equal(result.fixtures[0].id,'tff-317915');
});
test('dated TFF snapshot supports a short outage without overwriting newer conflicting times',async()=>{
 const failed=async()=>new Response('',{status:503});
 const snapshot=JSON.parse(readFileSync('app/data/tff-weekly-fixtures.json','utf8'));
 const checkedAt=Date.parse(snapshot.checkedAt), shortlyAfter=checkedAt+60_000;
 const o=await readTffSchedule(league,season,failed,shortlyAfter);
 assert.equal(o.fixtures.length,9);
 assert.match(o.source.name,/son doğrulanan/);
 const conflict={...o.fixtures[0],kickoff:'2026-12-11T19:00:00Z',sourceUrl:undefined};
 const primary={...o,fixtures:[conflict],source:{name:'primary',url:'https://example.test/'}};
 assert.equal(mergeTffSchedule(primary,o,shortlyAfter).fixtures[0],conflict);
 assert.equal(await readTffSchedule(league,season,failed,checkedAt+25*60*60_000),null);
});

test('Austrian and Czech exact fixtures survive an outage with separately verified regular-time finals',async()=>{
 const failed=async()=>new Response('',{status:503});
 const at=Date.parse('2026-12-13T20:12:00Z');
 for(const [slug,id,kickoff,home,away,score] of [
  ['AUT_1_bundesliga','oefbl-56751','2026-12-13T16:00:00.000Z','LASK','Austria Vienna',[4,1]],
  ['CZE_1_chance-liga','slavia-6846','2026-12-13T17:00:00.000Z','Slavia Praha','Slovan Liberec',[1,2]],
 ]){
  const league={id:slug,slug,name:slug};
  const schedule=await readSearchLeague(league,2026,failed,at);
  const [row]=schedule.fixtures;
  assert.equal(schedule.partial,true);
  assert.deepEqual([row.id,row.kickoff,row.home,row.away,row.score],[id,kickoff,home,away,null]);
  const reverse={...row,id:'reverse',home:away,away:home};
  const nextDay={...row,id:'next-day',kickoff:new Date(Date.parse(kickoff)+86400000).toISOString()};
  const graded=applyOfficialScoreEvidence({...schedule,fixtures:[row,reverse,nextDay]},at).fixtures;
  assert.deepEqual(graded[0].score,score);
  assert.equal(graded[0].regularTimeVerified,true);
  assert.deepEqual(graded.slice(1),[reverse,nextDay]);
  await assert.rejects(readSearchLeague(league,2026,failed,Date.parse('2026-12-15T00:00:00Z')));
 }
});
