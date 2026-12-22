import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{contents:`
 export * from './lib/tff-first-league';
 export {leagues} from './app/analysis/league-catalog';
 export {upcomingFixtures} from './app/analysis/upcoming-fixtures';
`,resolveDir:process.cwd()},bundle:true,platform:'node',format:'esm',write:false});
const {parseFirstLeagueFixturePage,firstLeagueFixturePage,parseFirstLeagueProgram,readFirstLeagueSchedule,leagues,firstLeagueSlug,firstLeagueProgram,upcomingFixtures}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league=leagues.find(x=>x.slug===firstLeagueSlug);
const now=Date.parse('2026-12-09T17:20Z');
const title=name=>'<span id="m_ctl00_lblMacOrgAdi">'+name+'</span>';
const row=(year='10.12.2026',time='15:30',id='375078',home='3661',away='3593',score='-')=>`
<div class="row haftaninMaclariMaclar">
 <div class="haftaninMaclariMaclarTarih"><center><asp:Label>${year}</asp:Label><asp:Label>Perşembe</asp:Label><div><span>${time}</span></div></center></div>
 <div class="haftaninMaclariMaclarEvSahibi"><a id="m_hypEvSahibi" href="Default.aspx?pageID=395&amp;kulupID=${home}">Sponsor display name</a></div>
 <div><a id="m_mac" href="Default.aspx?pageID=29&amp;macID=${id}">${score}</a><a id="m_macDetay" href="Default.aspx?pageID=29&amp;macID=${id}">Detaylar</a></div>
 <div class="haftaninMaclariMaclarMisafir"><a id="m_hypMisafir" href="Default.aspx?pageID=28&amp;kulupID=${away}">Other sponsor name</a></div>
</div>`;
const program=title('Trendyol Süper Lig')+row('10.12.2026','16:00','355577')+
 title('Trendyol 1.Lig')+row()+title('Trendyol 1. Lig')+row('13.12.2026','13:30','318263','130','72')+title('Nesine 2. Lig')+row('10.12.2026','16:30','355588');
test('accepts official resumption date and regular round only inside exact 1. Lig sections',()=>{
 const f=parseFirstLeagueProgram(program,2026,now);
 assert.deepEqual(f.map(x=>[x.id,x.home,x.away,x.kickoff,x.score]),[
  ['tff-375078','Ümraniyespor','Boluspor','2026-12-10T12:30:00.000Z',null],
  ['tff-318263','Bandırmaspor','Kayserispor','2026-12-13T10:30:00.000Z',null]]);
 assert.equal(f[0].resumeFrom,"56:30");
 assert.equal(f[1].resumeFrom,undefined);
 assert.ok(league.forecastUnsupported);
});
test('deduplicates identical occurrences, rejects conflicted dates and does not interpret blanks as finals',()=>{
 assert.equal(parseFirstLeagueProgram(title('Trendyol 1.Lig')+row()+row(),2026,now).length,1);
 assert.equal(parseFirstLeagueProgram(title('Trendyol 1.Lig')+row()+row('11.12.2026'),2026,now).length,0);
 assert.equal(parseFirstLeagueProgram(title('Trendyol 1.Lig')+row('31.11.2026')+row('10.12.2026','15:30','375078','3661','3593','İptal'),2026,now).length,0);
});
test('keeps the continuation and trusts only its aggregate first-league score after the play window',()=>{
 const name=title('Trendyol 1.Lig');
 const observed='10.12.2026', end=Date.parse('2026-12-10T14:11Z');
 const resumed=score=>row(observed,'15:30','375078','3661','3593',score);
 assert.equal(parseFirstLeagueProgram(name+resumed('3-2'),2026,now)[0].score,null);
 const final=parseFirstLeagueProgram(name+resumed('3-2')+resumed('-'),2026,end);
 assert.deepEqual(final[0].score,[3,2]);
 assert.equal(final[0].resumeFrom,'56:30');
 assert.deepEqual(parseFirstLeagueProgram(name+resumed('3-2')+resumed('2-3'),2026,end),[]);
 assert.deepEqual(parseFirstLeagueProgram(name+row(observed,'15:30','375078','3593','3661','3-2'),2026,end),[]);
});
test('live results and bounded last-confirmed fallback are distinguishable',async()=>{
 const fresh=await readFirstLeagueSchedule(league,2026,async url=>{
  assert.equal(url,firstLeagueProgram);return new Response(program);
 },now);
 assert.equal(fresh.fixtures.length,2);
 assert.equal(fresh.fetchedAt,new Date(now).toISOString());
 const offline=async()=>new Response('unavailable',{status:503});
 const checked=Date.parse(JSON.parse(readFileSync('app/data/tff-first-league-fixtures.json','utf8')).checkedAt);
 const backup=await readFirstLeagueSchedule(league,2026,offline,checked);
 assert.equal(backup.fixtures.length,11);
 assert.match(backup.source.name,/son doğrulanan/);
 assert.deepEqual(backup.fixtures.find(x=>x.id==='tff-375078').score,[3,2]);
 assert.ok(!backup.fixtures.some(x=>x.id!=='tff-375078'&&x.score));
 const stale=await readFirstLeagueSchedule(league,2026,async()=>new Response(program),checked);
 assert.deepEqual(stale.fixtures.find(x=>x.id==='tff-375078').score,[3,2]);
 const corrected=await readFirstLeagueSchedule(league,2026,async()=>new Response(title('Trendyol 1.Lig')+row('10.12.2026','15:30','375078','3661','3593','3-3')),checked);
 assert.deepEqual(corrected.fixtures.find(x=>x.id==='tff-375078').score,[3,3]);
 await assert.rejects(readFirstLeagueSchedule(league,2026,offline,checked+86400001));
});

test('a second fixture archive fills a TFF outage only for identical dated 1. Lig fixtures',async()=>{
 const csv='gw,date,time,home,away\n18,2026-12-12,11:30,Keciorengucu,Mardin 1969\n18,2026-12-12,12:30,Sivasspor,Karagumruk\n18,2026-12-12,17:00,Bodrumspor,Igdir FK\n18,2026-12-12,16:00,Bodrumspor,Igdir FK\n18,2026-12-12,15:00,Arsenal,Chelsea';
 const now=Date.parse('2026-12-12T04:00:00Z');
 const feed=await readFirstLeagueSchedule(league,2026,async url=>url===firstLeagueProgram?new Response('',{status:503}):new Response(csv),now);
 assert.deepEqual(feed.fixtures.filter(row=>row.kickoff.startsWith("2026-12-12")).map(row=>[row.id,row.home,row.away,row.kickoff,row.score]),[
  ['tff-318260','Ankara Keçiörengücü','Mardin 1969 Spor','2026-12-12T10:30:00.000Z',null],
 ]);
 assert.ok(feed.source.upstream?.url.endsWith('/TUR_2_1-lig/fixtures_2627.csv'));
});

test('keeps corroborated official schedule after kickoff without claiming any score',async()=>{
 const csv='gw,date,time,home,away\n18,2026-12-11,18:00,Antalyaspor,Manisa FK';
 const proxy=async url=>url===firstLeagueProgram?new Response('',{status:503}):new Response(csv);
 const now=Date.parse('2026-12-11T17:10:00Z');
 const feed=await readFirstLeagueSchedule(league,2026,proxy,now);
 assert.deepEqual(feed.fixtures.map(x=>[x.id,x.kickoff,x.score]),[
  ['tff-318262','2026-12-11T17:00:00.000Z',null],
 ]);
 assert.equal(feed.fixtures[0].live,undefined);
 assert.ok(feed.partial&&feed.source.upstream);
 const later=await readFirstLeagueSchedule(league,2026,proxy,now+86400000);
 assert.ok(!later.fixtures.some(x=>x.id==="tff-318262"));
 await assert.rejects(readFirstLeagueSchedule(league,2026,proxy,now+7*86400000));
});

test('regular TFF fixture stays visible when its score field changes; only the exact corroborated final is displayed',async()=>{
 const kickoff='2026-12-11T17:00:00.000Z', before=Date.parse('2026-12-11T17:50Z'), after=Date.parse('2026-12-12T00:13Z');
 const t=title('Trendyol 1. Lig');
 const regular=(score='-',id='318262',date='11.12.2026',home='52',away='2861')=>row(date,'20:00',id,home,away,score);
 assert.deepEqual(parseFirstLeagueProgram(t+regular('1-1'),2026,before).map(x=>[x.kickoff,x.score]),[[kickoff,null]]);
 const exact=await readFirstLeagueSchedule(league,2026,async()=>new Response(t+regular()),after);
 assert.deepEqual(exact.fixtures.map(x=>[x.id,x.kickoff,x.score,x.regularTimeVerified]),[['tff-318262',kickoff,[2,1],true]]);
 assert.match(exact.fixtures[0].sourceUrl,/antalyaspor\.com\.tr/);
 assert.ok(league.forecastUnsupported);
 for(const html of [t+regular('2-1','318261'),t+regular('1-2','318262','11.12.2026','2861','52'),t+regular('2-1','318262','12.12.2026')]){
  const result=await readFirstLeagueSchedule(league,2026,async()=>new Response(html),after);
  assert.ok(result.fixtures.every(x=>!x.score));
 }
 const csv='gw,date,time,home,away\n18,2026-12-11,18:00,Antalyaspor,Manisa FK';
 const fallback=await readFirstLeagueSchedule(league,2026,async u=>u===firstLeagueProgram?new Response('',{status:503}):new Response(csv),after);
 assert.deepEqual(fallback.fixtures[0].score,[2,1]);
});

test('an exact 1. Lig occurrence survives the shift from fixtures CSV to results CSV without importing the score',async()=>{
 const fixtures='gw,date,time,home,away\n18,2026-12-12,17:00,Bodrumspor,Igdir FK';
 const header='gw,date,time,home,away,ft_home,ft_away,ft_result,source';
 const results=header+'\n18,2026-12-12,11:30,Keciorengucu,Mardin 1969,1,0,H,soccerway\n18,2026-12-12,11:30,Sivasspor,Karagumruk,1,2,A,soccerway';
 const asOf=Date.parse('2026-12-12T16:12Z');
 const feed=await readFirstLeagueSchedule(league,2026,async url=>url===firstLeagueProgram?new Response('',{status:503}):new Response(url.endsWith('results_2627.csv')?results:fixtures),asOf);
 for(const id of ['318260','318268']){
  const f=feed.fixtures.find(x=>x.id==='tff-'+id);
  assert.equal(f?.kickoff,'2026-12-12T10:30:00.000Z');
  assert.equal(f?.score,null);
  assert.match(f.sourceUrl,/tff\.org/);
 }
 assert.match(feed.source.upstream.url,/results_2627\.csv$/);
 const visible=upcomingFixtures([feed],'today',asOf).rows.map(x=>x.candidate.fixture.id);
 assert.ok(['tff-318260','tff-318268'].every(id=>visible.includes(id)));
});

test('a timed result cannot override a conflicting scheduled time or reverse the teams',async()=>{
 const fixtures='gw,date,time,home,away\n18,2026-12-12,12:30,Keciorengucu,Mardin 1969\n18,2026-12-12,17:00,Bodrumspor,Igdir FK';
 const results='gw,date,time,home,away,ft_home,ft_away,ft_result,source\n18,2026-12-12,11:30,Keciorengucu,Mardin 1969,1,0,H,soccerway\n18,2026-12-12,11:30,Karagumruk,Sivasspor,2,1,H,soccerway';
 const feed=await readFirstLeagueSchedule(league,2026,async url=>url===firstLeagueProgram?new Response('',{status:503}):new Response(url.endsWith('results_2627.csv')?results:fixtures),Date.parse('2026-12-12T16:12Z'));
 assert.deepEqual(feed.fixtures.filter(x=>x.kickoff.startsWith('2026-12-12')).map(x=>x.id),['tff-318269']);
});

test('verified exact finals survive missing rows, without assuming an unverified result',async()=>{
 const asOf=Date.parse('2026-12-12T16:51:00Z');
 const offline=async()=>new Response('',{status:503});
 const feed=await readFirstLeagueSchedule(league,2026,offline,asOf);
 const rows=upcomingFixtures([feed],'today',asOf).rows;
 assert.deepEqual(rows.map(x=>[x.candidate.fixture.id,x.state,x.candidate.fixture.score]),[
  ['tff-318260','archive',[1,0]],['tff-318268','archive',[1,2]],['tff-318261','archive',[1,2]],
 ]);
 const conflicting=title('Trendyol 1. Lig')+row('12.12.2026','14:30','318261','3623','82');
 const fresh=await readFirstLeagueSchedule(league,2026,async()=>new Response(conflicting),asOf);
 assert.deepEqual(fresh.fixtures.filter(f=>f.id==='tff-318261').map(f=>[f.kickoff,f.score]),[['2026-12-12T11:30:00.000Z',null]]);
});


test('Bodrum–Iğdır official final is retained only after confirmation for its exact match',async()=>{
 const home='4824',away='9387', id='tff-318269';
 const current=title('Trendyol 1. Lig')+row('12.12.2026','19:00','318269',home,away);
 const time=Date.parse('2026-12-12T19:14Z');
 const found=feed=>feed.fixtures.find(f=>f.id===id);
 const feed=await readFirstLeagueSchedule(league,2026,async()=>new Response(current),time);
 assert.deepEqual(found(feed).score,[1,2]);
 assert.equal(found(feed).regularTimeVerified,true);
 assert.equal(found(await readFirstLeagueSchedule(league,2026,async()=>new Response(current),time-2*60_000)).score,null);
 const offline=await readFirstLeagueSchedule(league,2026,async()=>new Response('',{status:503}),time);
 assert.deepEqual(found(offline).score,[1,2]);
 const reversed=title('Trendyol 1. Lig')+row('12.12.2026','19:00','318269',away,home);
 assert.equal(found(await readFirstLeagueSchedule(league,2026,async()=>new Response(reversed),time)).score,null);
});

test('the official league page restores dated fixtures when the weekly widget is empty',async()=>{
 const heading='<div class="moduleTitle">Trendyol 1. Lig 2026-2027 Sezonu Fikstürü</div>';
 const match=(n,time,id,home,away,detail=id)=>{
  const p='m_dtlHaftaninMaclari_ctl'+n;
  return `<span id="${p}_lblTarih">20.12.2026</span><span id="${p}_lblSaat">${time}</span>
   <a href="Default.aspx?pageId=28&kulupID=${home}" id="${p}_A2">home</a>
   <a href="Default.aspx?pageId=29&macId=${id}" id="${p}_A3">1-0</a>
   <a href="Default.aspx?pageId=28&kulupID=${away}" id="${p}_A5">away</a>
   <a href="Default.aspx?pageId=29&macId=${detail}" id="${p}_A8">Detaylar</a>`;
 };
 const data=heading+match('06','13:30','318274','3617','74')+match('07','16:00','318270','9387','2020')+
  match('08','19:00','318279','82','6')+match('09','20:00','318273','52','130','318299');
 const now=Date.parse('2026-12-20T06:11Z');
 const feed=await readFirstLeagueSchedule(league,2026,async url=>new Response(url===firstLeagueFixturePage?data:''),now);
 assert.equal(feed.source.url,firstLeagueFixturePage);
 assert.deepEqual(feed.fixtures.map(({id,kickoff,score})=>[id,kickoff,score]),[
  ['tff-318274','2026-12-20T10:30:00.000Z',null],['tff-318270','2026-12-20T13:00:00.000Z',null],
  ['tff-318279','2026-12-20T16:00:00.000Z',null]]);
 assert.deepEqual(parseFirstLeagueFixturePage(data.replace('2026-2027 Sezonu','2025-2026 Sezonu'),2026,now),[]);
});

test('Sunday fallback stays available during an outage until superseded', async ()=>{
 const offline=async()=>new Response('',{status:503});
 const checked=Date.parse('2026-12-20T06:12:00Z');
 const feed=await readFirstLeagueSchedule(league,2026,offline,checked);
 assert.deepEqual(feed.fixtures.map(row=>row.id),['tff-318274','tff-318270','tff-318279']);
 assert.equal(feed.fetchedAt,new Date(checked).toISOString());
 assert.equal(feed.source.url,firstLeagueFixturePage);
 const newer=await readFirstLeagueSchedule(league,2026,offline,checked+86400001);
 assert.ok(Date.parse(newer.fetchedAt)>checked);
 assert.ok(newer.fixtures.some(row=>row.id==='tff-318276'));
});

test('official İstanbulspor–Sivasspor final is attached only once evidence has been checked',async()=>{
 const offline=async()=>new Response('',{status:503});
 const get=async time=>(await readFirstLeagueSchedule(league,2026,offline,Date.parse(time))).fixtures.find(row=>row.id==='tff-318274');
 assert.equal((await get('2026-12-20T14:10:59Z')).score,null);
 const final=await get('2026-12-20T14:11:00Z');
 assert.deepEqual(final.score,[3,0]);
 assert.equal(final.regularTimeVerified,true);
});

test('official Iğdır–Van final is applied to the exact fallback fixture',async()=>{
 const offline=async()=>new Response('',{status:503});
 const get=async time=>(await readFirstLeagueSchedule(league,2026,offline,Date.parse(time))).fixtures.find(row=>row.id==='tff-318270');
 assert.equal((await get('2026-12-20T15:20:00Z')).score,null);
 const final=await get('2026-12-20T17:00:00Z');
 assert.deepEqual(final.score,[2,0]);
 assert.equal(final.regularTimeVerified,true);
});

test('official Muğlaspor–Keçiörengücü final applies only after verification',async()=>{
 const offline=async()=>new Response('',{status:503});
 const get=async time=>(await readFirstLeagueSchedule(league,2026,offline,Date.parse(time))).fixtures.find(row=>row.id==='tff-318279');
 assert.equal((await get('2026-12-20T17:30:00Z')).score,null);
 const final=await get('2026-12-20T18:55:00Z');
 assert.deepEqual(final.score,[1,3]);
 assert.equal(final.regularTimeVerified,true);
});

test('TFF round 19 Monday fixtures remain visible during an outage after the Sunday snapshot expires',async()=>{
 const now=Date.parse('2026-12-21T07:11Z');
 const offline=async()=>new Response('',{status:503});
 const input=await readFirstLeagueSchedule(league,2026,offline,now);
 assert.match(input.source.name,/son doğrulanan/);
 assert.deepEqual(upcomingFixtures([input],'today',now).rows.map(({candidate:{fixture:{id,kickoff,score}}})=>[id,kickoff,score]),[
  ['tff-318278','2026-12-21T14:00:00.000Z',null],['tff-318276','2026-12-21T17:00:00.000Z',null],
 ]);
 assert.deepEqual(input.fixtures.find(f=>f.id==='tff-318279').score,[1,3]);
 await assert.rejects(readFirstLeagueSchedule(league,2026,offline,Date.parse('2026-12-22T02:11:47Z')));
});

test('official Mardin–Pendik final updates only its exact Monday fixture', async ()=>{
 const offline=async()=>new Response('',{status:503});
 const get=async time=>(await readFirstLeagueSchedule(league,2026,offline,Date.parse(time))).fixtures;
 const before=await get('2026-12-21T15:50:00Z');
 assert.equal(before.find(row=>row.id==='tff-318278').score,null);
 const after=await get('2026-12-21T16:20:00Z');
 const mardin=after.find(row=>row.id==='tff-318278');
 assert.deepEqual(mardin.score,[1,1]);
 assert.equal(mardin.regularTimeVerified,true);
 assert.equal(after.find(row=>row.id==='tff-318276').score,null);
});
