import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {recoverHnlFixtures} from './lib/hnl-score';
 export {applyOfficialScoreEvidence} from './lib/official-score-evidence';
 export {enrichRecentScores,reconcileEspnScores} from './lib/fixture-live';
 export {applyOfficialKickoffRevision} from "./lib/official-kickoff-revision";
 export {reconcileEkstraklasaScores} from './lib/ekstraklasa-score';
 export {reconcileJLeagueFinals} from './lib/jleague-score';
 export {fixtureStatus} from './app/analysis/fixtures';
 export {calculateForecast} from './app/analysis/model';
 export {upcomingFixtures} from './app/analysis/upcoming-fixtures';`},bundle:true,platform:'node',format:'esm',write:false});
const {recoverHnlFixtures,applyOfficialScoreEvidence,enrichRecentScores,reconcileEspnScores,applyOfficialKickoffRevision,reconcileEkstraklasaScores,reconcileJLeagueFinals,fixtureStatus,upcomingFixtures,calculateForecast}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const kickoff='2026-12-04T17:00:00.000Z';
const liveAt=Date.parse('2026-12-04T17:27:00Z'), finalAt=Date.parse('2026-12-04T19:12:00Z');
const fixture={id:'stable-fixture',home:'Galatasaray',away:'Çaykur Rizespor',score:null,kickoff};
const league={id:'tr',slug:'TUR_1_super-lig',name:'Süper Lig'};
const feed=(fixtures=[fixture])=>({league,season:2026,fixtures,source:{name:'fixture',url:'https://example.test/'},fetchedAt:kickoff});
function event(name='STATUS_FULL_TIME',state='post',completed=true,period=2,score=['3','2']){
 const status={clock:period===2?5400:1560,displayClock:period===2?"90'+6'":"26'",period,type:{name,state,completed,shortDetail:'FT'}};
 return {id:'401888231',date:kickoff,competitions:[{status,competitors:[
   {homeAway:'away',team:{id:'2',displayName:'Caykur Rizespor'},score:score[1]},
   {homeAway:'home',team:{id:'1',displayName:'Galatasaray'},score:score[0]},
 ]}]};
}
test('fresh ESPN fills the final score without changing fixture id or side ordering',async()=>{
 let url;
 const scored=await enrichRecentScores(feed(),async input=>{url=String(input);return Response.json({events:[event()]});},finalAt);
 assert.match(url,/tur\.1\/scoreboard\?dates=20261204&limit=250$/);
 const match=scored.fixtures[0];
 assert.equal(match.id,fixture.id);
 assert.deepEqual(match.score,[3,2]);
 assert.equal(match.sourceUrl,'https://www.espn.com/soccer/match/_/gameId/401888231');
 assert.equal(match.regularTimeVerified,true);
 assert.equal(upcomingFixtures([scored],'today',finalAt).rows[0].state,'archive');
});
test('real live clock and score appear only during valid normal time',()=>{
 const early=event('STATUS_IN_PROGRESS','in',false,1,['1','0']);
 const row=reconcileEspnScores([fixture],{events:[early]},liveAt)[0];
 assert.equal(row.score,null);assert.equal(row.live.minute,26);
 assert.deepEqual(row.live.score,[1,0]);assert.equal(row.live.displayClock,"26'");
 assert.equal(fixtureStatus(row,liveAt),'live');
 assert.equal(fixtureStatus(row,liveAt+121_000),'live-pending');
 const stoppage=event('STATUS_IN_PROGRESS','in',false,2,['2','1']);
 const pending=reconcileEspnScores([fixture],{events:[stoppage]},Date.parse('2026-12-04T18:52:00Z'))[0];
 assert.equal(pending.score,null);assert.equal(pending.live.minute,90);
});
test('future, switched sides, extra time, shootouts, ambiguity and bogus scores never settle',()=>{
 const swapped=event();for(const side of swapped.competitions[0].competitors)side.homeAway=side.homeAway==='home'?'away':'home';
 const wrongTime=event();wrongTime.date='2026-12-04T17:20:00Z';
 const options=[[swapped],[wrongTime],[event('STATUS_FINAL','post',true,4)],[event('STATUS_FINAL_PEN','post',true,2)],[event(),event()],[event('STATUS_FULL_TIME','post',true,2,['','2'])]];
 for(const events of options)assert.equal(reconcileEspnScores([fixture],{events},finalAt)[0],fixture);
 assert.equal(reconcileEspnScores([fixture],{events:[event()]},Date.parse(kickoff)-1)[0],fixture);
 const archive={...fixture,score:[3,1]};
 assert.equal(reconcileEspnScores([archive],{events:[event()]},finalAt)[0],archive);
});
test('malformed scoreboard rows cannot settle a fixture or suppress a valid result',()=>{
 const malformed={...event(),id:'invalid-source-id'};
 assert.equal(reconcileEspnScores([fixture],{events:[malformed]},finalAt)[0],fixture);
 assert.deepEqual(reconcileEspnScores([fixture],{events:[null,malformed,event()]},finalAt)[0].score,[3,2]);
});
const polish={...fixture,home:'Wieczysta Krakow',away:'Korona Kielce'};
const result={matchId:'131e25e0-003b-49fa-892e-0b2d2f467ba3',matchDatetime:'2026-12-04T18:00:00+01:00',
 stage:'Regular Season',status:'played',postponed:false,showsScore:true,homeScore:2,awayScore:3,
 homeTeam:{name:'Wieczysta Kraków',clubSlug:'wieczysta-krakow'},awayTeam:{name:'Korona Kielce',clubSlug:'korona-kielce'}};
const html=(rows)=>'<script>self.__next_f.push([1,'+JSON.stringify('2:{"enrichedMatches":'+JSON.stringify(rows)+'}\n')+'])</script>';
test('official Ekstraklasa data closes a matching played game but ignores postponements and conflicts',()=>{
 const final=reconcileEkstraklasaScores([polish],html([result]),finalAt)[0];
 assert.deepEqual(final.score,[2,3]);assert.equal(final.id,polish.id);
 assert.equal(final.sourceUrl,'https://ekstraklasa.org/mecz/131e25e0-003b-49fa-892e-0b2d2f467ba3/wieczysta-krakow-korona-kielce/przeglad/');
 for(const rows of [[{...result,status:'postponed'}],[{...result,postponed:true}],[{...result,showsScore:false}],[result,{...result,homeScore:1}],[{...result,awayTeam:result.homeTeam,homeTeam:result.awayTeam}]]){
  assert.equal(reconcileEkstraklasaScores([polish],html(rows),finalAt)[0],polish);
 }
});
test('a source outage leaves the original fixture and score state intact',async()=>{
 const start=feed();
 assert.equal(await enrichRecentScores(start,async()=>{throw Error('offline');},finalAt),start);
 assert.equal(await enrichRecentScores(start,async()=>{assert.fail('no request before kickoff');},Date.parse(kickoff)-1),start);
});

const jKick='2026-12-05T04:00:00Z';
const chiba={...fixture,id:'chiba',home:'JEF United Ichihara-Chiba',away:'Kashima Antlers',kickoff:jKick};
const jpRow={id:'2026120502',state:'game-over',detailHref:'/match/j1/2026/120502',time:'13:03',
 homeTeam:{fullName:'JEF United Chiba',score:3},awayTeam:{fullName:'Kashima Antlers',score:2}};
const jHtml=(matches,kind=2)=>'<script>self.__next_f.push([1,'+JSON.stringify('2:'+JSON.stringify({
 id:'2026-12-05-2',gameKindId:kind,tournamentLogoUrl:'/images/media/j1@2x.webp',leagueName:'j1',leagueDisplayName:'MEIJI YASUDA J1 League',
 matchDate:'$D2026-12-05T00:00:00.000Z',seasonText:'Season Total Matchweek 18',matches
 })+'\n')+'])</script>';
test('J.League fills a verified regular-time final with exact teams and Tokyo date',()=>{
 const now=Date.parse('2026-12-05T06:24:00Z');
 const actual=reconcileJLeagueFinals([chiba],jHtml([jpRow]),now)[0];
 assert.equal(actual.id,chiba.id);
 assert.deepEqual(actual.score,[3,2]);
 assert.equal(actual.sourceUrl,'https://www.jleague.jp/en/match/j1/2026/120502/');
 const wrong=[jHtml([{...jpRow,state:'live'}]),jHtml([jpRow],3),jHtml([jpRow,{...jpRow,awayTeam:{...jpRow.awayTeam,score:6}}]),
  jHtml([{...jpRow,time:'13:12'}]),jHtml([{...jpRow,homeTeam:jpRow.awayTeam,awayTeam:jpRow.homeTeam}]),jHtml([{...jpRow,id:'2026120602'}])];
 for(const raw of wrong)assert.equal(reconcileJLeagueFinals([chiba],raw,now)[0],chiba);
 assert.equal(reconcileJLeagueFinals([chiba],jHtml([jpRow]),Date.parse('2026-12-05T05:31:00Z'))[0],chiba);
});
test('J.League organizer final works when the broadcaster returns no event',async()=>{
 const prior={...chiba,id:"prior",kickoff:"2026-12-04T09:34:00Z"};
 const start={...feed([chiba,prior]),league:{id:'jp',slug:'JPN_1_j1-league',name:'J1 League'}};
 const seen=[];
 const out=await enrichRecentScores(start,async u=>{
  seen.push(String(u));
  return String(u).includes('jleague.jp')?new Response(jHtml([jpRow])):Response.json({events:[]});
 },Date.parse('2026-12-05T06:24:00Z'));
 assert.ok(seen.some(u=>u.includes('/jpn.1/scoreboard?dates=20261204&')));
 assert.deepEqual(out.fixtures[0].score,[3,2]);
});

test('Kaiserslautern provider short name matches only the correct first team and side',()=>{
 const kickoff='2026-12-05T12:00:00Z', now=Date.parse('2026-12-05T12:17:00Z');
 const german={...fixture,home:'1. FC Kaiserslautern',away:'SpVgg Greuther Fürth',kickoff};
 const match=event('STATUS_FIRST_HALF','in',false,1,['0','0']);
 match.date=kickoff;
 Object.assign(match.competitions[0].status,{displayClock:"16'",clock:960});
 match.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName='Kaiserslautern';
 match.competitions[0].competitors.find(t=>t.homeAway==='away').team.displayName='SpVgg Greuther Fürth';
 const row=reconcileEspnScores([german],{events:[match]},now)[0];
 assert.deepEqual(row.live?.score,[0,0]);
 assert.equal(row.live?.minute,16);
 const reserve={...german,home:'1. FC Kaiserslautern II'};
 assert.equal(reconcileEspnScores([reserve],{events:[match]},now)[0],reserve);
});

test('Russian league reads one UTC scoreboard per fixture date and preserves recent finals',async()=>{
 const kickoff='2026-12-05T10:00:00Z';
 const russian={...fixture,home:'Akron Togliatti',away:'Orenburg',kickoff};
 const afterMidnight={...russian,id:'next',kickoff:'2026-12-06T00:01:00Z'};
 const start={...feed([russian,afterMidnight]),league:{id:'ru',slug:'RUS_1_premier-liga',name:'Russian Premier Liga'}};
 const match=event('STATUS_FULL_TIME','post',true,2,['1','1']);
 match.date=kickoff; match.id='401879786';
 match.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName='Akron Tolyatti';
 match.competitions[0].competitors.find(t=>t.homeAway==='away').team.shortDisplayName='Orenburg';
 const seen=[];
 const out=await enrichRecentScores(start,async u=>{
  seen.push(String(u));
  return Response.json({events:[match]}); // Some feeds repeat adjacent-date records.
 },Date.parse('2026-12-06T00:30:00Z'));
 assert.deepEqual(seen.sort().map(u=>u.slice(u.indexOf('rus.1/'))),[
  'rus.1/scoreboard?dates=20261205&limit=250','rus.1/scoreboard?dates=20261206&limit=250']);
 assert.deepEqual(out.fixtures[0].score,[1,1]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],afterMidnight);
});

test('Amedspor live scores match the Amed SFK broadcaster name without swapping sides',()=>{
 const kickoff='2026-12-05T13:00:00Z', now=Date.parse('2026-12-05T13:29:00Z');
 const turkish={...fixture,home:'Amedspor',away:'Alanyaspor',kickoff};
 const match=event('STATUS_FIRST_HALF','in',false,1,['0','1']);
 match.date=kickoff;
 match.id='401888365';
 Object.assign(match.competitions[0].status,{displayClock:"29'",clock:1740});
 match.competitions[0].competitors.find(t=>t.homeAway==='home').team={id:'1',displayName:'Amed SFK'};
 match.competitions[0].competitors.find(t=>t.homeAway==='away').team={id:'2',displayName:'Alanyaspor'};
 const row=reconcileEspnScores([turkish],{events:[match]},now)[0];
 assert.deepEqual(row.live?.score,[0,1]);
 assert.equal(row.live?.minute,29);
 const reversed={...turkish,home:turkish.away,away:turkish.home};
 assert.equal(reconcileEspnScores([reversed],{events:[match]},now)[0],reversed);
});

test('confirmed United–Coventry delay updates the listed kickoff and uses it for the live clock',async()=>{
 const old='2026-12-05T15:00:00Z', revised='2026-12-05T16:35:00Z';
 const teamFixture={...fixture,home:'Man Utd',away:'Coventry',kickoff:old};
 const start={...feed([teamFixture]),league:{id:'eng',slug:'ENG_1_premier-league',name:'Premier League'}};
 const match=event('STATUS_SCHEDULED','pre',false,0,['0','0']);
 match.date=revised; match.id='401879210';
 match.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName='Manchester United';
 match.competitions[0].competitors.find(t=>t.homeAway==='away').team.displayName='Coventry City';
 const read=async (...events)=>enrichRecentScores(start,async()=>Response.json({events}),Date.parse('2026-12-05T16:28:00Z'));
 const scheduled=(await read(match)).fixtures[0];
 assert.equal(Date.parse(scheduled.kickoff),Date.parse(revised));
 assert.equal(scheduled.id,teamFixture.id);
 assert.equal(scheduled.score,null);
 assert.equal(await read({...match,id:'401879999'}),start);
 assert.equal(await read(match,match),start);
 const status=match.competitions[0].status;
 status.type={name:'STATUS_SECOND_HALF',state:'in',completed:false};
 status.period=2; status.clock=3000; status.displayClock="50'";
 const playing=await enrichRecentScores(start,async()=>Response.json({events:[match]}),Date.parse('2026-12-05T17:44:00Z'));
 assert.equal(Date.parse(playing.fixtures[0].kickoff),Date.parse(revised));
 assert.equal(playing.fixtures[0].live?.minute,50);
});

test('Spanish and Austrian broadcaster aliases fill only the matching full-time scores',()=>{
 const rows=[
  ['2026-12-05T13:00:00Z','401882780','R. Racing Club','RC Deportivo','Racing Santander','Deportivo',['1','2']],
  ['2026-12-05T15:15:00Z','401882779','Rayo Vallecano','Levante UD','Rayo Vallecano','Levante',['2','1']],
  ['2026-12-05T16:00:00Z','401881735','Hartberg','Grazer AK','TSV Hartberg','Grazer AK',['1','2']],
 ];
 for(const [kickoff,id,home,away,h,a,score] of rows){
   const fixture={id,home,away,kickoff,score:null};
   const match=event('STATUS_FULL_TIME','post',true,2,score);
   match.date=kickoff;match.id=id;
   match.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName=h;
   match.competitions[0].competitors.find(t=>t.homeAway==='away').team.displayName=a;
   const now=Date.parse('2026-12-05T18:10:00Z');
   const f=reconcileEspnScores([fixture],{events:[match]},now)[0];
   assert.deepEqual(f.score,score.map(Number),home+' – '+away);
   assert.equal(f.regularTimeVerified,true);
   const reserve={...fixture,home:home+' II'};
   assert.equal(reconcileEspnScores([reserve],{events:[match]},now)[0],reserve);
   const women={...fixture,away:away+' (Kadın)'};
   assert.equal(reconcileEspnScores([women],{events:[match]},now)[0],women);
 }
});

test('Barcelona–Celta accepts the broadcaster names and rejects reserve teams',()=>{
 const kickoff='2026-12-05T20:00:00Z';
 const now=Date.parse('2026-12-05T20:30:00Z');
 const f={...fixture,home:'FC Barcelona',away:'Celta',kickoff};
 const m=event('STATUS_FIRST_HALF','in',false,1,['0','0']);
 m.date=kickoff;m.id='401882783';
 m.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName='Barcelona';
 m.competitions[0].competitors.find(t=>t.homeAway==='away').team.displayName='Celta Vigo';
 const check=x=>reconcileEspnScores([x],{events:[m]},now)[0];
 assert.equal(check(f).live?.minute,26);
 for(const x of [{...f,home:'FC Barcelona B'},{...f,away:'Celta Fortuna'},{...f,home:'FC Barcelona Femení'}])assert.equal(check(x),x);
});

test('MLS uses single US Eastern dates for overnight and same-day matches, then keeps strict score states',async()=>{
 const easternDay='2026-12-06T00:30:00.000Z';
 const f={id:'mls-original',home:'New England Revolution',away:'Columbus Crew',kickoff:easternDay,score:null};
 const other={id:'mls-evening',home:'Charlotte FC',away:'FC Cincinnati',kickoff:'2026-12-06T17:00:00.000Z',score:null};
 const base={...feed([f,other]),league:{id:'mls',slug:'USA_1_mls',name:'Major League Soccer'}};
 function match(f,id,name,state,completed,period,score){
  const row=event(name,state,completed,period,score);
  row.id=id;row.date=f.kickoff;
  row.competitions[0].competitors[0].team.displayName=f.away;
  row.competitions[0].competitors[1].team.displayName=f.home;
  return row;
 }
 const dates=[];
 const load=async (now,phase)=>enrichRecentScores(base,async input=>{
  const u=new URL(String(input)),d=u.searchParams.get('dates');dates.push(d);
  assert.match(u.pathname,/usa\.1\/scoreboard$/);
  if(d==='20261205')return Response.json({events:[match(f,'401937601',...phase)]});
  if(d==='20261206')return Response.json({events:[match(other,'401937455','STATUS_FULL_TIME','post',true,2,['1','1'])]});
  return new Response('',{status:400});
 },Date.parse(now));
 const live=await load('2026-12-06T01:00:00Z',['STATUS_FIRST_HALF','in',false,1,['1','0']]);
 assert.deepEqual(live.fixtures[0].live?.score,[1,0]);assert.deepEqual(dates,['20261205']);
 const finished=await load('2026-12-06T19:00:00Z',['STATUS_FULL_TIME','post',true,2,['2','1']]);
 assert.deepEqual(finished.fixtures.map(x=>x.score),[[2,1],[1,1]]);
 assert.deepEqual(dates,['20261205','20261205','20261206']);
 const extra=await load('2026-12-06T19:00:00Z',['STATUS_FULL_TIME','post',true,4,['2','1']]);
 assert.equal(extra.fixtures[0].score,null);
});

test('Erzurumspor matches Erzurum BB for a broadcaster-confirmed halftime without settling the match',async()=>{
 const k='2026-12-06T10:30:00.000Z', observed=Date.parse('2026-12-06T11:23:00Z');
 const match={id:'erzurum-kocaeli',home:'Erzurumspor',away:'Kocaelispor',kickoff:k,score:null};
 const row=event('STATUS_HALFTIME','in',false,1,['0','0']);
 row.date=k;
 row.competitions[0].competitors[0].team.displayName='Kocaelispor';
 row.competitions[0].competitors[1].team.displayName='Erzurum BB';
 const wrong={...match,id:'unrelated',home:'Erzurumspor U19'};
 const result=await enrichRecentScores(feed([match,wrong]),async()=>Response.json({events:[row]}),observed);
 assert.equal(result.fixtures[0].score,null);
 assert.deepEqual(result.fixtures[0].live?.score,[0,0]);
 assert.equal(result.fixtures[0].live?.minute,45);
 assert.equal(result.fixtures[1].live,undefined);
});

test('Bundesliga 2 uses individual UTC days and matches the exact ESPN Braunschweig identity',async()=>{
 const kickoff='2026-12-06T12:30:00Z', now=Date.parse('2026-12-06T14:38:00Z');
 const main={id:'darmstadt-main',home:'SV Darmstadt 98',away:'Eintracht Braunschweig',score:null,kickoff};
 const prior={...main,id:'previous-day',kickoff:'2026-12-05T12:30:00Z'};
 const reserves={...main,id:'reserves',away:'Eintracht Braunschweig II'};
 const shifted={...main,id:'shifted',kickoff:'2026-12-06T12:45:00Z'};
 const reversed={...main,id:'reversed',home:main.away,away:main.home};
 const sample={...event('STATUS_FULL_TIME','post',true,2,['1','0']),id:'401885035',date:kickoff};
 sample.competitions[0].competitors[0].team={id:'6423',displayName:'TSV Eintracht Braunschweig',shortDisplayName:'E Braunschweig'};
 sample.competitions[0].competitors[1].team={id:'3811',displayName:'SV Darmstadt 98',shortDisplayName:'Darmstadt'};
 const seen=[];
 const out=await enrichRecentScores({...feed([main,prior,reserves,shifted,reversed]),league:{id:'de2',slug:'GER_2_2-bundesliga',name:'2. Bundesliga'}},async u=>{
  const date=new URL(u).searchParams.get('dates'); seen.push(date);
  return date.includes('-')?new Response(null,{status:400}):Response.json({events:[sample]});
 },now);
 assert.deepEqual(seen.sort(),['20261205','20261206']);
 assert.deepEqual(out.fixtures[0].score,[1,0]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.deepEqual(out.fixtures.slice(1),[prior,reserves,shifted,reversed]);
});

test('Premier League and Serie A recover finals when ESPN rejects multi-day scoreboards',async()=>{
 const kickoff='2026-12-06T14:00:00Z',now=Date.parse('2026-12-06T16:08:00Z');
 for(const [slug,code,home,away,id,score] of [
  ['ENG_1_premier-league','eng.1','Everton','Fulham','401879212',['2','2']],
  ['ENG_1_premier-league','eng.1','Newcastle United','Sunderland','401878748',['0','1']],
  ['ITA_1_serie-a','ita.1','Lazio','Atalanta','401875029',['2','2']],
 ]){
  const main={id:'test-'+id,home,away,score:null,kickoff};
  const prior={...main,id:'prior-'+id,kickoff:'2026-12-05T14:00:00Z'};
  const sample={...event('STATUS_FULL_TIME','post',true,2,score),id,date:kickoff};
  sample.competitions[0].competitors[0].team={id:'2',displayName:away};
  sample.competitions[0].competitors[1].team={id:'1',displayName:home};
  const seen=[];
  const out=await enrichRecentScores({...feed([prior,main]),league:{id:code,slug,name:code}},async u=>{
   const url=new URL(u),date=url.searchParams.get('dates');seen.push(date);
   assert.ok(url.pathname.endsWith('/'+code+'/scoreboard'));
   return date.includes('-')?new Response(null,{status:400}):Response.json({events:date==='20261206'?[sample]:[]});
  },now);
  assert.deepEqual(seen.sort(),['20261205','20261206']);
  assert.equal(out.fixtures[0],prior);
  assert.deepEqual(out.fixtures[1].score,score.map(Number));
  assert.equal(out.fixtures[1].regularTimeVerified,true);
 }
});

test('FA Cup displays normal-time results but never treats extra time or penalties as 90 minutes',async()=>{
 const kickoff='2026-12-06T12:15:00Z', now=Date.parse('2026-12-06T16:36:00Z');
 const main={id:'salisbury-blackpool',home:'Salisbury',away:'Blackpool',score:null,kickoff};
 const prior={...main,id:'previous-day',kickoff:'2026-12-05T12:15:00Z'};
 const start={...feed([main,prior]),league:{id:'fa',slug:'ENG_CUP_fa-cup',name:'FA Cup'}};
 for(const [name,period,expected] of [['STATUS_FULL_TIME',2,[0,3]],['STATUS_FINAL',4,null],['STATUS_FINAL_AET',4,null],['STATUS_FINAL_PEN',5,null]]){
  const sample={...event(name,'post',true,period,['0','3']),id:'401933795',date:kickoff};
  sample.competitions[0].competitors[0].team={id:'2',displayName:'Blackpool'};
  sample.competitions[0].competitors[1].team={id:'1',displayName:'Salisbury FC',shortDisplayName:'Salisbury'};
  const seen=[];
  const out=await enrichRecentScores(start,async u=>{
   const url=new URL(u), date=url.searchParams.get('dates');seen.push(date);
   assert.match(url.pathname,/\/eng\.fa\/scoreboard$/);
   return date.includes('-')?new Response(null,{status:400}):Response.json({events:date==='20261206'?[sample]:[]});
  },now);
  assert.deepEqual(seen.sort(),['20261205','20261206']);
  assert.equal(out.fixtures[1],prior);
  assert.deepEqual(out.fixtures[0].score,expected);
  assert.equal(out.fixtures[0].regularTimeVerified,expected?true:undefined);
 }
});

test('daily Spanish scoreboards recover the verified Getafe live score across a UTC day boundary',async()=>{
 const k='2026-12-06T17:30:00Z',now=Date.parse('2026-12-06T17:45:00Z');
 const main={id:'getafe-valencia',home:'Getafe',away:'Valencia',score:null,kickoff:k};
 const old={...main,id:'old',kickoff:'2026-12-05T17:30:00Z'};
 const e={...event('STATUS_FIRST_HALF','in',false,1,['0','0']),id:'401882782',date:k};
 const c=e.competitions[0];c.status.displayClock="11'";
 c.competitors[0].team={id:'1',displayName:'Valencia'};c.competitors[1].team={id:'2',displayName:'Getafe'};
 const seen=[];
 const out=await enrichRecentScores({...feed([old,main]),league:{id:'es',slug:'ESP_1_la-liga',name:'La Liga'}},async u=>{
  const d=new URL(u).searchParams.get('dates');seen.push(d);
  return Response.json({events:d==='20261206'?[e]:[]});
 },now);
 assert.deepEqual(seen.sort(),['20261205','20261206']);
 assert.equal(out.fixtures[0],old);
 assert.deepEqual(out.fixtures[1].live.score,[0,0]);
 assert.equal(out.fixtures[1].live.minute,11);
});
test('confirmed ADO–Excelsior postponement is shown without a score or forecast',async()=>{
 const k='2026-12-06T15:45:00Z',now=Date.parse('2026-12-06T17:45:00Z');
 const main={id:'ado-excelsior',home:'ADO Den Haag',away:'Excelsior Rotterdam',score:null,kickoff:k};
 const old={...main,id:'old',kickoff:'2026-12-05T17:30:00Z'};
 const late={...main,id:'late',kickoff:'2026-12-06T16:15:00Z'};
 const reverse={...main,id:'reversed',home:main.away,away:main.home};
 const future={...main,id:'future',kickoff:'2026-12-07T15:45:00Z'};
 const e={id:'401875529',date:k,competitions:[{status:{clock:0,displayClock:"0'",type:{name:'STATUS_POSTPONED',state:'post',completed:false}},competitors:[
  {homeAway:'home',team:{id:'3',displayName:'ADO Den Haag'},score:'0'},
  {homeAway:'away',team:{id:'4',displayName:'Excelsior'},score:'0'},
 ]}]};
 const seen=[];
 const out=await enrichRecentScores({...feed([main,old,late,reverse,future]),league:{id:'nl',slug:'NED_1_eredivisie',name:'Eredivisie'}},async u=>{
  const d=new URL(u).searchParams.get('dates');seen.push(d);
  return Response.json({events:d==='20261206'?[e]:[]});
 },now);
 assert.deepEqual(seen.sort(),['20261205','20261206']);
 const expected=out.fixtures[0];
 assert.equal(expected.postponed,true);
 assert.equal(expected.score,null);assert.equal(expected.regularTimeVerified,undefined);
 assert.deepEqual(out.fixtures.slice(1),[old,late,reverse,future]);
 assert.equal(fixtureStatus(expected,now),'postponed');
 assert.equal(upcomingFixtures([out],'today',now).rows.find(r=>r.candidate.fixture.id===main.id).state,'postponed');
 const analysis=calculateForecast({fixture:expected,feed:out},now);
 assert.equal(analysis.forecast,null);assert.match(analysis.reason,/ertelendi/i);
 const resumed=structuredClone(e);
 resumed.competitions[0].status={period:2,type:{name:'STATUS_FULL_TIME',state:'post',completed:true}};
 const final=reconcileEspnScores([expected],{events:[resumed]},now)[0];
 assert.equal(final.postponed,undefined);assert.deepEqual(final.score,[0,0]);
});

test('Ekstraklasa finals reconcile verified organizer names with abbreviated fixture names',()=>{
 const piast={...fixture,id:'piast',home:'Piast Gliwice',away:'Jagiellonia',kickoff:'2026-12-06T16:30:00Z'};
 const radomiak={...fixture,id:'radomiak',home:'Radomiak Radom',away:'Rakow',kickoff:'2026-12-06T11:15:00Z'};
 const official=[
  {...result,matchDatetime:'2026-12-06T17:30:00+01:00',homeScore:0,awayScore:1,homeTeam:{name:'Piast Gliwice'},awayTeam:{name:'Jagiellonia Białystok'}},
  {...result,matchId:'ac07f16b-e3f9-4dee-aaa6-01ef4cbb6f80',matchDatetime:'2026-12-06T12:15:00+01:00',homeScore:0,awayScore:5,homeTeam:{name:'Radomiak Radom'},awayTeam:{name:'Raków Częstochowa'}}
 ];
 const t=Date.parse('2026-12-06T20:05:00Z');
 assert.deepEqual(reconcileEkstraklasaScores([piast,radomiak],html(official),t).map(f=>f.score),[[0,1],[0,5]]);
 const under19={...piast,away:'Jagiellonia Białystok U19'};
 assert.equal(reconcileEkstraklasaScores([under19],html(official),t)[0],under19);
});

test('Liga Profesional fetches one Buenos Aires match day for both sides of UTC midnight',async()=>{
 const river={id:'river',home:'River Plate',away:'Independiente',kickoff:'2026-12-06T22:00:00.000Z',score:null};
 const rosario={id:'rosario',home:'Rosario Central',away:'Boca Juniors',kickoff:'2026-12-07T01:00:00.000Z',score:null};
 const match=(fixture,id,score)=>{
  const row=event('STATUS_FULL_TIME','post',true,2,score);
  row.id=id; row.date=fixture.kickoff;
  row.competitions[0].competitors[0].team.displayName=fixture.away;
  row.competitions[0].competitors[1].team.displayName=fixture.home;
  return row;
 };
 const seen=[];
 const base={...feed([river,rosario]),league:{id:'arg',slug:'ARG_1_liga-profesional',name:'Liga Profesional'}};
 const result=await enrichRecentScores(base,async input=>{
  const u=new URL(String(input)); seen.push(u.searchParams.get('dates'));
  if(!u.pathname.endsWith('/arg.1/scoreboard')||u.searchParams.get('dates')!=='20261206')return new Response('',{status:400});
  return Response.json({events:[match(river,'401937610',['6','1']),match(rosario,'401937611',['2','0'])]});
 },Date.parse('2026-12-07T04:47:00Z'));
 assert.deepEqual(seen,['20261206']);
 assert.deepEqual(result.fixtures.map(f=>[f.score,f.regularTimeVerified]),[[[6,1],true],[[2,0],true]]);
});

test('UPL only publishes organizer-confirmed normal-time finals with the same date, kickoff, and ordered teams',async()=>{
 const uKickoff='2026-12-08T11:00:00.000Z';
 const z={id:'z',home:'FK Zorya Luhansk',away:'Kudrivka',score:null,kickoff:uKickoff};
 const v={...z,id:'v',home:'Veres-Rivne',away:'Livyi Bereg'};
 const k={...z,id:'k',home:'Karpaty Lviv',away:'Kryvbas'};
 const e={...z,id:'e',home:'Obolon',away:'Epitsentr'};
 const row=(h,a,id,score)=>`<div class="tour-match"><div class="team first-team"><div class="logo"><img src="/logo"></div>${h}</div><div class="resualt"><a href="/en/report/view/${id}" data-pjax="0">${score}</a></div><div class="team second-team"><div class="logo"><img src="/logo"></div>${a}</div></div>`;
 const cal='<div class="tour-date">08.12.2026</div>'+row('Zorya','Kudrivka',15999,'3 : 0')+row('Veres','Livyi Bereh',16000,'3 : 2')+row('Karpaty','Kryvbas',16003,'2 : 2')+row('Obolon','Epicentr',16009,'3 : 1');
 const page=(id,h,a,score,review=true,clock='13:00',league='Ukrainian Premier League')=>
  `<div class="report report-view">${review?`<a href="/en/report/view/${id}/review">Review</a>`:''}<div class="match-header">${league}. 15th round Match #119 <a href="/en/report/export-pdf/${id}">PDF</a></div><div class="match-main-info"><div class="time">08.12.2026. Tuesday, ${clock}</div><div class="center-part"><div class="team"><div class="logo"><a href="/clubs/view/1" class="name-team"><img src="/logo"></div> ${h}</a></div><div class="resualt">${score}</div><div class="team"><div class="logo"><a href="/clubs/view/2" class="name-team"><img src="/logo"></div> ${a}</a></div></div><div class="right-part"></div></div>`;
 const f={...feed([z,v,{...v,id:'bad',home:'Veres II'},{...z,id:'swapped',home:z.away,away:z.home},k,e]),league:{id:'ukr',slug:'UKR_1_premier-league',name:'UPL'}};
 const now=Date.parse('2026-12-08T14:00:00Z');
 const r=async (vp,at=now,calendar=cal)=>enrichRecentScores(f,async url=>{
  assert.match(String(url),/^https:\/\/upl\.ua\/en\//);
  return new Response(String(url).endsWith('/calendar')?calendar:String(url).endsWith('/15999')?page(15999,'Zorya','Kudrivka','3 : 0'):String(url).endsWith('/16003')?page(16003,'Karpaty','Kryvbas','2 : 2'):String(url).endsWith('/16009')?page(16009,'Obolon','Epicentr','3 : 1'):vp);
 },at);
 const ok=page(16000,'Veres','Livyi Bereh','3 : 2');
 const successful=await r(ok);
 assert.deepEqual(successful.fixtures.map(x=>x.score),[[3,0],[3,2],null,null,[2,2],[3,1]]);
 assert.equal(successful.fixtures[1].regularTimeVerified,true);
 for(const nope of [page(16000,'Veres','Livyi Bereh','3 : 2',false),page(16000,'Veres','Livyi Bereh','3 : 0'),page(16000,'Veres','Livyi Bereh','3 : 2',true,'14:00'),page(16000,'Veres','Livyi Bereh','3 : 2',true,'13:00','UPL 2'),page(16000,'Livyi Bereh','Veres','3 : 2')])assert.equal((await r(nope)).fixtures[1],v);
 assert.equal((await r(ok,now,cal+row('Veres','Livyi Bereh',16000,'3 : 2'))).fixtures[1],v);
 assert.equal((await r(ok,Date.parse('2026-12-08T12:00:00Z'))),f);
});

test('UPL keeps the two confirmed Dec 7 results when the provider network is unavailable',async()=>{
 const kickoff='2026-12-07T11:00:00Z';
 const z={id:'z',home:'FK Zorya Luhansk',away:'Kudrivka',kickoff,score:null};
 const v={...z,id:'v',home:'Veres-Rivne',away:'Livyi Bereg'};
 const dec7={...feed([z,v,{...v,id:'youth',home:'Veres-Rivne II'},{...z,id:'wrong-date',kickoff:'2026-12-06T11:00:00Z'}]),league:{slug:'UKR_1_premier-league'}};
 const notReachable=async()=>{throw new Error('provider offline');};
 const before=await enrichRecentScores(dec7,notReachable,Date.parse('2026-12-07T13:14:00Z'));
 assert.equal(before,dec7);
 const after=await enrichRecentScores(dec7,notReachable,Date.parse('2026-12-07T14:00:00Z'));
 assert.deepEqual(after.fixtures.map(x=>x.score),[[3,0],[3,2],null,null]);
 assert.equal(after.fixtures[0].sourceUrl,'https://upl.ua/ua/news/view/12369');
});

const rouKickoff='2026-12-07T15:00:00.000Z';
const rouFixture={...fixture,kickoff:rouKickoff,home:'Sepsi Sf. Gheorghe',away:'Corvinul'};
const rouFeed=fixtures=>({...feed(fixtures),league:{id:'rou',slug:'ROU_1_liga-1',name:'Liga I'}});
const rouMatch={_id:'6a438bc37f64c5329d060a86',date:rouKickoff,homeTeam:{name:'Sepsi OSK'},awayTeam:{name:'FC Corvinul Hunedoara'},
 permalink:'superliga-26-27-regular-osk-cor',status:'post-match',
 matchStatsData:[{minute:null,score:{homeTeam:0,awayTeam:2}}]};
const rouPage=props=>'<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:props}})+'</script>';
const rouFinalAt=Date.parse('2026-12-07T17:01:00Z');
test('Romanian organizer settles only explicit regular-season finals matched to the exact fixture',async()=>{
 const calls=[];
 const scored=await enrichRecentScores(rouFeed([rouFixture]),async input=>{calls.push(String(input));return new Response(rouPage({matchesData:{isRegularSeason:true,regular:[rouMatch]}}));},rouFinalAt);
 assert.deepEqual(calls,['https://www.superliga.ro/meciuri']);
 assert.deepEqual(scored.fixtures[0].score,[0,2]);assert.equal(scored.fixtures[0].regularTimeVerified,true);
 for(const rows of [[{...rouMatch,status:'live'}],[{...rouMatch,date:'2026-12-07T16:00:00Z'}],[{...rouMatch,homeTeam:rouMatch.awayTeam,awayTeam:rouMatch.homeTeam}],[rouMatch,rouMatch],[{...rouMatch,permalink:'superliga-26-27-playoff-osk-cor'}],[{...rouMatch,matchStatsData:[{minute:80,score:{homeTeam:0,awayTeam:2}}]}]]){
  const fallback=await enrichRecentScores(rouFeed([rouFixture]),async()=>new Response(rouPage({matchesData:{isRegularSeason:true,regular:rows}})),rouFinalAt);
  assert.equal(fallback.fixtures[0],rouFixture);
 }
});
test('Romanian derby score matches scoped short names without collapsing the two Cluj clubs',async()=>{
 const kickoff='2026-12-11T18:00:00.000Z';
 const derby={...fixture,kickoff,home:'U. Cluj',away:'CFR Cluj'};
 const row={...rouMatch,date:kickoff,homeTeam:{name:'FC Universitatea Cluj'},awayTeam:{name:'FC CFR 1907 Cluj'},
  permalink:'superliga-26-27-regular-ucj-cfr',matchStatsData:[{minute:null,score:{homeTeam:2,awayTeam:0}}]};
 const check=(fixtures,rows)=>enrichRecentScores(rouFeed(fixtures),async()=>new Response(rouPage({matchesData:{isRegularSeason:true,regular:rows}})),Date.parse('2026-12-11T20:12Z'));
 assert.deepEqual((await check([derby],[row])).fixtures[0].score,[2,0]);
 for(const invalid of [{...row,homeTeam:row.awayTeam,awayTeam:row.homeTeam},{...row,homeTeam:{name:'CFR Cluj'}},{...row,homeTeam:{name:'FC Universitatea Cluj II'}},{...row,date:'2026-12-11T19:00:00Z'}])
  assert.equal((await check([derby],[invalid])).fixtures[0],derby);
 assert.equal((await check([derby],[row,row])).fixtures[0],derby);
});
test('Romanian live data is time checked and never settles a match as final',async()=>{
 const now=Date.parse('2026-12-07T16:12:00Z'), row={...rouMatch,status:'live',matchStatsData:[{minute:53,score:{homeTeam:0,awayTeam:1}}]};
 const detail={...row,stage:'regular',isResultRegistered:false,matchStats:{minute:54,score:{homeTeam:0,awayTeam:1},updatedAt:'2026-12-07T16:11:30Z'}};
 const lookup=async (data)=>enrichRecentScores(rouFeed([rouFixture]),async input=>new Response(rouPage(String(input).endsWith('/meciuri')?{matchesData:{isRegularSeason:true,regular:[row]}}:{match:data})),now);
 const out=(await lookup(detail)).fixtures[0];
 assert.equal(out.score,null);assert.deepEqual(out.live.score,[0,1]);assert.equal(out.live.minute,54);
 assert.equal(out.live.source,'SuperLiga România');assert.equal(fixtureStatus(out,now),'live');
 assert.equal((await lookup({...detail,matchStats:{...detail.matchStats,updatedAt:'2026-12-07T16:06:59Z'}})).fixtures[0],rouFixture);
});

test('Greece loads individual ESPN scoreboards and preserves confirmed home-away orientation',async()=>{
 const start='2026-12-07T17:00:00Z', now=Date.parse('2026-12-07T17:52:00Z');
 const greek={...fixture,kickoff:start,home:'Panetolikos',away:'Atromitos'};
 const board=event('STATUS_HALFTIME','in',false,1,['2','1']);
 board.date=start;board.competitions[0].competitors[0].team.displayName='Atromitos';
 board.competitions[0].competitors[1].team.displayName='Panetolikos';
 const feeds={...feed([greek,{...greek,home:greek.away,away:greek.home}]),league:{id:'gr',slug:'GRE_1_super-league',name:'Super League Greece'}};
 let requested;
 const out=await enrichRecentScores(feeds,async u=>{requested=String(u);return Response.json({events:[board]});},now);
 assert.match(requested,/gre\.1\/scoreboard\?dates=20261207&limit=250$/);
 assert.deepEqual(out.fixtures[0].live.score,[2,1]);assert.equal(out.fixtures[0].live.displayClock,'Devre arası');
 assert.equal(out.fixtures[0].score,null);assert.equal(out.fixtures[1],feeds.fixtures[1]);
});

test('HNL uses only matching published full-time match reports, never provisional scores',async()=>{
 const row={...fixture,home:'HNK Rijeka',away:'Lok. Zagreb',kickoff:'2026-12-07T17:00:00.000Z'};
 const input={...feed([row]),league:{id:'hr',slug:'CRO_1_hnl',name:'HNL'}};
 const now=Date.parse('2026-12-07T19:30:00Z');
 const report='/matches/114147906/rijeka-lokomotiva-2-2/';
 const result=(path=report,stamp='07.12.2026. 18:00',name='SuperSport HNL')=>'<tr><td>'+stamp+'<div class="natjecanje">'+name+'</div><div class="mjesto">HNK Rijeka, Rijeka</div></td><td>Rijeka</td><td>2</td><td> : </td><td>2</td><td>Lokomotiva</td><td>'+(path?'<a href="'+path+'"><img src="/static/images/common/arrowRightGrey.png" alt="" /></a>':'')+'</td><td class="onlymobile">'+stamp+', HNK Rijeka, Rijeka</td></tr>';
 const details=(score='2:2',date='07.12.2026.')=>'<div id="news1title"><h4>Statistika</h4><h2><b> Rijeka - Lokomotiva '+score+'</b></h2></div><table class="table1 match"><th class="info" colspan="4">'+date+', HNK Rijeka, Rijeka.<br />Suci: Example</th></table>';
 const run=(list,detail=details())=>enrichRecentScores(input,async url=>String(url)==='https://hnl.hr/statistika/rezultati/'?new Response(list):String(url)==='https://hnl.hr'+report?new Response(detail):new Response('',{status:404}),now);
 for(const [list,detail] of [[result('')],[result('//elsewhere.test/x')],[result(report,'07.12.2026. 19:00')],[result(report,undefined,'Hrvatski kup')],[result()+result()],[result(),details('2:1')],[result(),details('2:2','08.12.2026.')]])assert.equal((await run(list,detail)).fixtures[0],row);
 const match=(await run(result())).fixtures[0];
 assert.deepEqual(match.score,[2,2]);assert.equal(match.id,row.id);assert.equal(match.regularTimeVerified,true);assert.equal(match.sourceUrl,'https://hnl.hr'+report);assert.equal(match.live,undefined);
});

test('yesterday view includes precisely the previous Istanbul calendar date after midnight',()=>{
 const now=Date.parse('2026-12-07T21:20:00Z');
 const r=(id,kickoff,score=null)=>({...fixture,id,kickoff,score});
 const matches=[
  r('early','2026-12-06T20:59:00Z',[2,0]),
  r('first','2026-12-06T21:00:00Z',[2,2]),
  r('missing-final','2026-12-07T17:00:00Z'),
  r('last','2026-12-07T20:59:00Z'),
  r('today','2026-12-07T21:00:00Z'),
 ];
 assert.deepEqual(upcomingFixtures([feed(matches)],'yesterday',now).rows.map(x=>x.candidate.fixture.id),['first','missing-final','last']);
 assert.deepEqual(upcomingFixtures([feed(matches)],'today',now).rows.map(x=>x.candidate.fixture.id),['today']);
});

test('Cyprus finals use only the matching local date, team order and federation report',async()=>{
 const f={...fixture,home:'Omonia Aradippou',away:'Aris',kickoff:'2026-12-07T17:00:00.000Z'};
 const input={...feed([f]),league:{id:'cy',slug:'CYP_1_first-division',name:'Cyprus League'}};
 const src='/Gr/game_details/68153713/68153896';
 const row=(path=src,score='0-2')=>`<tr class="fixures-game-table"><td> ΟΜΟΝΟΙΑ ΑΡΑΔΙΠΠΟΥ </td><td>logo</td><td>${score}</td><td>logo</td><td>ΑΡΗΣ ΛΕΜΕΣΟΥ</td><td>venue</td><td><a href="${path}">Περισσότερα</a></td></tr>`;
 const day=(rows=dateRow,date='07-Δεκεμβρίου-2026')=>`<h5 class="fixures-game-date">${date}</h5>${rows}`;
 const dateRow=row(), report='<h2 class="fpHeader1"><span> ΟΜΟΝΟΙΑ ΑΡΑΔΙΠΠΟΥ - ΑΡΗΣ ΛΕΜΕΣΟΥ </span></h2><div style="font-size:30px;">0&nbsp;</div><div style="font-size:30px;">&nbsp;2</div><div>Αρχικές Ενδεκάδες</div>';
 const run=(cal,detail=report)=>enrichRecentScores(input,async url=>String(url)==='https://www.cfa.com.cy/Gr/fixtures/68153713'?new Response(cal):String(url)==='https://www.cfa.com.cy'+src?new Response(detail):new Response('',{status:404}),Date.parse('2026-12-07T21:20:00Z'));
 for(const [cal,detail] of [[day(undefined,'06-Δεκεμβρίου-2026')],[day(row(src,'19:00'))],[day(row('/Gr/game_details/90000000/68153896'))],[day(row()+row())],[day(),report.replace('&nbsp;2','&nbsp;3')]])assert.equal((await run(cal,detail)).fixtures[0],f);
 const match=(await run(day())).fixtures[0];
 assert.deepEqual(match.score,[0,2]);assert.equal(match.regularTimeVerified,true);assert.equal(match.sourceUrl,'https://www.cfa.com.cy'+src);
});

test('Danish Superliga enriches only ordered matches with the same kickoff',async()=>{
 const start='2026-12-07T18:00:00Z', now=Date.parse('2026-12-08T02:10:00Z');
 const row={...fixture,kickoff:start,home:'Viborg',away:'Sonderjyske'};
 const reversed={...row,id:'reverse',home:row.away,away:row.home};
 const different={...row,id:'wrong-time',kickoff:'2026-12-07T18:30:00Z'};
 const board=event('STATUS_FULL_TIME','post',true,2,['2','0']);
 board.date=start;
 Object.assign(board.competitions[0].competitors[0].team,{displayName:'Sønderjyske Fodbold',shortDisplayName:'Sønderjyske'});
 Object.assign(board.competitions[0].competitors[1].team,{displayName:'Viborg FF',shortDisplayName:'Viborg'});
 const input={...feed([row,reversed,different]),league:{id:'dk',slug:'DEN_1_superliga',name:'Danish Superliga'}};
 const urls=[];
 const out=await enrichRecentScores(input,async u=>{urls.push(String(u));return Response.json({events:[board]});},now);
 assert.deepEqual(urls,['https://site.api.espn.com/apis/site/v2/sports/soccer/den.1/scoreboard?dates=20261207&limit=250']);
 assert.deepEqual(out.fixtures[0].score,[2,0]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],different);
});

test('Ekstraklasa exact score match accepts the Polish barred L without broad matching',()=>{
 const start='2026-12-07T18:00:00Z', now=Date.parse('2026-12-07T22:30:00Z');
 const match={...fixture,kickoff:start,home:'Wisla Plock',away:'Slask Wroclaw'};
 const reverse={...match,home:match.away,away:match.home};
 const other={...match,home:'Wisla Krakow'};
 const row={...result,matchId:'5af69180-574a-4e4a-987c-63ae73c8e2fc',matchDatetime:'2026-12-07T19:00:00+01:00',
  homeScore:1,awayScore:0,homeTeam:{name:'Wisła Płock',clubSlug:'wisla-plock'},awayTeam:{name:'Śląsk Wrocław',clubSlug:'slask-wroclaw'}};
 const out=reconcileEkstraklasaScores([match,reverse,other],html([row]),now);
 assert.deepEqual(out[0].score,[1,0]);assert.equal(out[0].regularTimeVerified,true);
 assert.equal(out[1],reverse);assert.equal(out[2],other);
});

test('Ligue 2 uses a single UTC match date and accepts the confirmed Rodez score',async()=>{
 const kickoff='2026-12-07T19:45:00Z', now=Date.parse('2026-12-08T00:30:00Z');
 const row={...fixture,kickoff,home:'Rodez',away:'Reims'};
 const reversed={...row,id:'reverse',home:'Reims',away:'Rodez'};
 const youth={...row,id:'youth',home:'Rodez II'};
 const board=event('STATUS_FULL_TIME','post',true,2,['0','1']);
 board.date=kickoff;board.id='401876675';
 Object.assign(board.competitions[0].competitors[0].team,{displayName:'Stade de Reims',shortDisplayName:'Reims'});
 Object.assign(board.competitions[0].competitors[1].team,{displayName:'Rodez Aveyron',shortDisplayName:'Rodez Aveyron'});
 const input={...feed([row,reversed,youth]),league:{id:'fra-2',slug:'FRA_2_ligue-2',name:'Ligue 2'}};
 const expected='https://site.api.espn.com/apis/site/v2/sports/soccer/fra.2/scoreboard?dates=20261207&limit=250';
 const urls=[];
 const out=await enrichRecentScores(input,async u=>{
  urls.push(String(u));return String(u)===expected?Response.json({events:[board]}):new Response(null,{status:400});
 },now);
 assert.deepEqual(urls,[expected]);
 assert.deepEqual(out.fixtures[0].score,[0,1]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],youth);
});

test('I Liga fallback matches Warsaw dates and ordered teams only; preserves real zero scores',async()=>{
 const at=Date.parse('2026-12-08T02:25Z');
 const known={...fixture,home:'Polonia Bytom',away:'Termalica B-B.',kickoff:'2026-12-07T16:30:00Z'};
 const st={...fixture,id:'stal',home:'Stal Rzeszow',away:'Warta Poznan',kickoff:'2026-12-06T16:00:00Z'};
 const pod={...fixture,id:'podbeskidzie',home:'Podbeskidzie',away:'Legnica',kickoff:'2026-12-07T17:00:00Z'};
 const row=(date,home,away,h,a,status='Zakończony',id=178866)=>{
  const side=(name,n)=>'<div class="game__team"><span class="game__team-data"><span class="game__team-name">'+name+'</span></span> <span> '+n+' </span></div>';
  return '<a href="/pilka-nozna/relacja-na-zywo/'+id+'/legit-match" class="game__link"><div class="game__date">'+date+'</div><div class="game__status">'+status+'<!----></div>'+side(home,h)+side(away,a)+'</a>';
 };
 const term='Bruk-Bet Termalica Nieciecza';
 const valid=row('07.12.2026','Polonia Bytom',term,0,0);
 const stal=row('06.12.2026','Stal Rzeszów','Warta Poznań',2,1,'Zakończony',178865);
 const polFeed=(fixtures)=>({...feed(fixtures),league:{slug:'POL_2_division-1',name:'I Liga'}});
 const podFinal=row('07.12.2026','Podbeskidzie Bielsko-Biała','Miedź Legnica',1,1,'Zakończony',178876);
 const start=polFeed([known,st,pod]);
 const settled=await enrichRecentScores(start,async url=>{
  assert.equal(String(url),'https://sportowefakty.wp.pl/pilka-nozna/betclic-i-liga/terminarz');
  return new Response(valid+stal+podFinal);
 },at);
 assert.deepEqual(settled.fixtures.map(x=>x.score),[[0,0],[2,1],[1,1]]);
 assert.equal(settled.fixtures[0].regularTimeVerified,true);
 assert.equal(settled.fixtures[0].sourceUrl,'https://sportowefakty.wp.pl/pilka-nozna/relacja-na-zywo/178866/legit-match');
 for(const bad of [row('07.12.2026','Podbeskidzie II','Miedź Legnica',1,1),row('07.12.2026','Podbeskidzie Bielsko-Biała','Miedź Legnica II',1,1),row('07.12.2026','Miedź Legnica','Podbeskidzie Bielsko-Biała',1,1),row('07.12.2026',term,'Polonia Bytom',0,0),row('06.12.2026','Polonia Bytom',term,0,0),row('07.12.2026','Polonia Bytom',term,0,0,'W trakcie'),row('07.12.2026','Polonia Bytom',term,0,''),valid+row('07.12.2026','Polonia Bytom',term,1,0),'<script>'+valid+'</script>']){
  assert.equal(await enrichRecentScores(start,async()=>new Response(bad),at),start);
 }
 for(const f of [{...known,postponed:true},{...known,dateOnly:true},{...known,promotionPlayoff:true},{...known,score:[1,2]},{...known,kickoff:'2026-12-08T05:59Z'}]){
  const untouched=polFeed([f]);let called=false;
  assert.equal(await enrichRecentScores(untouched,async()=>{called=true;return new Response(valid)},at),untouched);
  assert.equal(called,false);
 }
});

test('Tuesday European and domestic finals stay visible after UTC midnight',async()=>{
 const now=Date.parse('2026-12-09T00:20:00Z');
 const fixtures=[
  ['UEFA_1_champions-league','uefa.champions','Barcelona','Manchester City','20:00',[2,1]],
  ['UEFA_1_europa-league','uefa.europa','AZ Alkmaar','Sturm Graz','17:45',[2,1]],
  ['UEFA_1_conference-league','uefa.europa.conf','Trabzonspor','Jablonec','17:45',[1,0]],
  ['ENG_2_championship','eng.2','Blackburn Rovers','Norwich City','19:45',[2,2]],
  ['ITA_2_serie-b','ita.2','Benevento','Padova','11:30',[1,0]],
  ['NED_2_eerste-divisie','ned.2','VVV-Venlo','RKC Waalwijk','17:45',[1,2]],
 ];
 for(const [slug,code,home,away,stamp,score] of fixtures){
  const row={...fixture,home,away,kickoff:`2026-12-08T${stamp}:00.000Z`};
  // A prior-day fixture forces multi-day pending data. The scoreboard must
  // request each distinct fixture day, not guess a range using today's date.
  const prior={...row,id:'prior-day',kickoff:'2026-12-07T19:00:00.000Z'};
  const unrelated={...row,id:'other',home:away,away:home};
  const board=event('STATUS_FULL_TIME','post',true,2,score.map(String));
  board.date=row.kickoff;
  board.competitions[0].competitors[0].team.displayName=away;
  board.competitions[0].competitors[1].team.displayName=home;
  const calls=[];
  const out=await enrichRecentScores({...feed([row,prior,unrelated]),league:{id:code,slug,name:slug}},async raw=>{
   const u=new URL(String(raw)); assert.equal(u.pathname.split('/').at(-2),code);
   const date=u.searchParams.get('dates');calls.push(date);
   if(!/^\d{8}$/.test(date))return new Response(null,{status:400});
   return Response.json({events:[board]}); // Prior day must discard another date's response.
  },now);
  assert.deepEqual(calls.sort(),['20261207','20261208']);
  assert.deepEqual(out.fixtures[0].score,score);assert.equal(out.fixtures[0].regularTimeVerified,true);
  assert.equal(out.fixtures[1],prior);assert.equal(out.fixtures[2],unrelated);
 }
});

test('a new range-refusing scoreboard gets bounded per-match-day recovery, not outage retries',async()=>{
 const row={...fixture,home:'Dundee',away:'Celtic',kickoff:'2026-12-08T20:00:00.000Z'};
 const input={...feed([row]),league:{id:'scot',slug:'SCO_1_premiership',name:'Scottish Premiership'}};
 const match=event();
 match.date=row.kickoff;
 match.competitions[0].competitors[0].team.displayName=row.away;
 match.competitions[0].competitors[1].team.displayName=row.home;
 const now=Date.parse('2026-12-09T00:30:00Z');
 for(const status of [400,429,503]){
  const calls=[];
  const out=await enrichRecentScores(input,async raw=>{
   const date=new URL(String(raw)).searchParams.get('dates');calls.push(date);
   return date.includes('-')?new Response(null,{status}):Response.json({events:[match]});
  },now);
  assert.deepEqual(calls,status===400?['20261208-20261209','20261208']:['20261208-20261209']);
  assert.deepEqual(out.fixtures[0].score,status===400?[3,2]:null);
 }
});

test('National League checks its own scoreboard without settling North or South fixtures',async()=>{
 const now=Date.parse('2026-12-09T02:10:00Z');
 const row={...fixture,home:'Boreham Wood',away:'Sutton United',kickoff:'2026-12-08T19:00:00.000Z'};
 const input={...feed([row]),league:{id:'eng_5_national-league',slug:'ENG_5_national-league',name:'National League'}};
 const board=event('STATUS_FULL_TIME','post',true,2,['2','2']);
 board.id='401889150';board.date=row.kickoff;
 board.competitions[0].competitors[0].team.displayName=row.away;
 board.competitions[0].competitors[1].team.displayName=row.home;
 const out=await enrichRecentScores(input,async u=>{
  assert.match(String(u),/\/eng\.5\/scoreboard\?dates=20261208&limit=250$/);
  return Response.json({events:[board]});
 },now);
 assert.deepEqual(out.fixtures[0].score,[2,2]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 for(const direction of ['north','south']){
  const scoped={...input,league:{...input.league,slug:'ENG_6_national-league-'+direction}};
  assert.equal(await enrichRecentScores(scoped,async()=>assert.fail('wrong league'),now),scoped);
 }
});

test('official Northern Premier match page verifies normal-time final for exact fixture only',async()=>{
 const home='Hyde',away='Workington';
 const scheduled={...fixture,home,away,kickoff:'2026-12-08T19:45:00.000Z'};
 const now=Date.parse('2026-12-09T03:00:00Z');
 const page='/match/6a590655ce9ef452b61f3561';
 const catalog='<script>ignored</script><h4 class="fixture-match-list-by-competition__date-title">Tuesday 8 December 2026</h4><h4 class="fixture-match-list-by-competition__competition-title"><span class="text-2xs">Premier Division</span></h4><li class="fixture-match-list__item"><span class="fixture-match__team-name">Hyde United</span><a class="fixture-match__score-link" href="'+page+'">3-1</a><span class="fixture-match__team-name">Workington</span></li>';
 const detail='<div class="match-details__strap text-3xs">Premier Division</div><div class="match-details__meta text-3xs"><span>Match 19</span><span>Tue 8 Dec 2026</span><span>19:45</span></div><div class="match-details__main"><a class="match-details__team-name text-s">Hyde United</a><div class="match-details__score text-2xl">3 - 1</div><div class="match-details__pill text-3xs">FT</div><a class="match-details__team-name text-s">Workington</a></div><div class="match-details__tabs">';
 const input={...feed([scheduled]),league:{...league,slug:'ENG_7_northern-premier-league'}};
 const run=(f=input,list=catalog,html=detail)=>enrichRecentScores(f,async url=>{
   const path=new URL(url).pathname;
   assert.equal(new URL(url).hostname,'www.thenpl.co.uk');
   if(path==='/results')return new Response(list);
   assert.equal(path,page);
   return new Response(html);
 },now);
 const {fixtures:[match]}=await run();
 assert.equal(match.id,scheduled.id);
 assert.equal(match.sourceUrl,'https://www.thenpl.co.uk'+page);
 assert.equal(match.regularTimeVerified,true);
 assert.deepEqual(match.score,[3,1]);
 for(const html of [detail.replace('>FT<','>HT<'),detail.replace('>FT<','>AET<'),detail.replace('19:45','19:30'),detail.replace('Tue 8 Dec','Mon 7 Dec'),detail.replace('class="match-details__team-name text-s">Workington','class="match-details__team-name text-s">Worthing')]){
   assert.equal(await run(input,catalog,html),input);
 }
 assert.equal(await run(input,catalog.replace('Premier Division','West Division')),input);
 for(const n of [{...scheduled,home:away,away:home},{...scheduled,score:[9,9]},{...scheduled,dateOnly:true},{...scheduled,kickoff:'2026-12-08T21:45:00Z'}]){
   const f={...input,fixtures:[n]};assert.equal(await run(f),f);
 }
});

test('verified Hyde result survives source outage without settling another date',async()=>{
 const scheduled={...fixture,home:'Hyde',away:'Workington',kickoff:'2026-12-08T19:45:00Z'};
 const other={...scheduled,kickoff:'2026-12-08T19:46:00Z'};
 const input={...feed([scheduled,other]),league:{...league,slug:'ENG_7_northern-premier-league'}};
 const result=await enrichRecentScores(input,async()=>new Response('',{status:503}),Date.parse('2026-12-09T03:14:00Z'));
 assert.deepEqual(result.fixtures[0].score,[3,1]);
 assert.equal(result.fixtures[1],other);
});

test('verified archive evidence fills only unique, exact, ordered fixtures across outage and after overnight window',async()=>{
 const scheduled={...fixture,home:'Dag & Red',away:'Dorking',kickoff:'2026-12-08T19:45:00.000Z'};
 const input={...feed([scheduled]),league:{...league,slug:'ENG_6_national-league-south'}};
 const now=Date.parse('2026-12-12T10:00:00Z');
 const result=await enrichRecentScores(input,async()=>{assert.fail('no network required for archived official evidence');},now);
 assert.deepEqual(result.fixtures[0].score,[0,3]);
 assert.equal(result.fixtures[0].id,scheduled.id);
 assert.equal(result.fixtures[0].scoreObservedAt,'2026-12-09T04:12:00Z');
 const check=f=>assert.equal(applyOfficialScoreEvidence(f,now),f);
 check({...input,league:{...input.league,slug:'ENG_6_national-league-north'}});
 check({...input,fixtures:[scheduled,{...scheduled,id:'duplicate'}]});
 for(const change of [{score:[5,0]},{dateOnly:true},{postponed:true},{home:'Dorking',away:'Dag & Red'},{kickoff:'2026-12-09T19:45:00Z'},{away:'Dorking Women'}])
   check({...input,fixtures:[{...scheduled,...change}]});
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-08T21:00:00Z')),input);
 const evidence={...scheduled,league:input.league.slug,checkedAt:'2026-12-09T04:12:00Z',url:'https://source.example/report',score:[0,3]};
 assert.equal(applyOfficialScoreEvidence(input,now,[evidence,{...evidence,score:[2,1]}]),input);
});

test('FAW Holywell–Llandudno final persists on the exact Cymru fixture only',()=>{
 const scheduled={...fixture,home:'Holywell',away:'Llandudno',kickoff:'2026-12-09T19:45:00.000Z'};
 const prior={...scheduled,id:'original-date',kickoff:'2026-11-28T17:15:00Z'};
 const wrongAway={...scheduled,id:'different-away',away:'Llandudno Junction'};
 const input={...feed([scheduled,prior,wrongAway]),league:{...league,slug:'WAL_1_cymru-premier'}};
 const now=Date.parse('2026-12-10T00:00:00Z');
 const output=applyOfficialScoreEvidence(input,now);
 assert.deepEqual(output.fixtures[0].score,[1,1]);
 assert.equal(output.fixtures[0].regularTimeVerified,true);
 assert.match(output.fixtures[0].sourceUrl,/^https:\/\/faw\.cymru\//);
 assert.equal(output.fixtures[1],prior);
 assert.equal(output.fixtures[2],wrongAway);
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-09T23:15:41Z')),input);
});

test('official archival kickoff correction keeps exact game ID and final score',async()=>{
 const now=Date.parse('2026-12-10T00:13:00Z');
 for(const [slug,home,away,old,correct,score,source] of [
   ['TUR_1_super-lig','Galatasaray','Çaykur Rizespor','2026-12-04T16:00:00Z','2026-12-04T17:00:00.000Z',[3,2],/tff\.org/],
   ['ITA_1_serie-a','Fiorentina','Cagliari','2026-12-07T18:45:00Z','2026-12-07T19:45:00.000Z',[3,1],/legaseriea\.it/],
 ]){
  const bad={...fixture,home,away,kickoff:old,score};
  const ready=f=>({...feed(f),league:{...league,slug}});
  const off=async()=>assert.fail('no network needed for already finalized matches');
  const corrected=(await enrichRecentScores(ready([bad]),off,now)).fixtures[0];
  assert.equal(corrected.kickoff,correct);assert.equal(corrected.id,bad.id);
  assert.equal(corrected.score,bad.score);assert.match(corrected.sourceUrl,source);
  const unchanged=async f=>assert.equal(await enrichRecentScores(f,off,now),f);
  await unchanged(ready([bad,{...bad,id:'duplicate',kickoff:correct}]));
  await unchanged(ready([{...bad,score:[9,0]}]));
  await unchanged(ready([{...bad,home:away,away:home}]));
  await unchanged(ready([{...bad,dateOnly:true}]));
  await unchanged(ready([{...bad,kickoff:correct}]));
 }
});

const verifiedUefaScoreRows=[
 ['UEFA_1_europa-league','Celje','Olympiacos','NK Celje','Olympiacos',[1,1],2050159],
 ['UEFA_1_europa-league','H. Beer-Sheva','Juventus',"Hapoel Be'er",'Juventus',[1,5],2050162],
 ['UEFA_1_europa-league','Rennes','GNK Dinamo','Stade Rennais','Dinamo Zagreb',[2,1],2050155],
 ['UEFA_1_conference-league','Copenhagen','Lugano','F.C. København','FC Lugano',[1,1],2050382],
 ['UEFA_1_conference-league','Getafe','Inter Escaldes','Getafe',"Inter D'Escaldes",[4,1],2050384],
 ['UEFA_1_conference-league','Iberia Tbilisi','Crvena Zvezda','Iberia 1999','Red Star Belgrade',[0,1],2050397],
 ['UEFA_1_europa-league','Levski Sofia','Lillestrøm','Levski Sofia','Lillestrom',[3,3],2050163,'20:00'],
 ['UEFA_1_europa-league','Salzburg','Sparta Praha','RB Salzburg','Sparta Prague',[1,0],2050154,'20:00'],
 ['UEFA_1_conference-league','Thun','Gent','FC Thun','KAA Gent',[2,3],2050395,'20:00'],
];

test('UEFA scoreboards reconcile verified senior-club provider spellings only in their competitions',async()=>{
 const now=Date.parse('2026-12-17T23:00:00Z');
 for(const [slug,home,away,pHome,pAway,score,,t='17:45'] of verifiedUefaScoreRows){
  const k='2026-12-17T'+t+':00Z';
  const row={...fixture,home,away,kickoff:k};
  const candidates=[row,{...row,home:home+' Women'},{...row,away:away+' U19'},
   {...row,home:away,away:home},{...row,kickoff:'2026-12-17T18:45:00Z'}];
  const input={...feed(candidates),league:{...league,slug}};
  const sample=event('STATUS_FULL_TIME','post',true,2,score.map(String));
  sample.date=k;
  sample.competitions[0].competitors[0].team.displayName=pAway;
  sample.competitions[0].competitors[1].team.displayName=pHome;
  const request=async()=>Response.json({events:[sample]});
  const result=await enrichRecentScores(input,request,now);
  assert.deepEqual(result.fixtures[0].score,score,home+' – '+away);
  for(let i=1;i<candidates.length;i++)assert.equal(result.fixtures[i],candidates[i]);
  const duplicate=await enrichRecentScores(input,async()=>Response.json({events:[sample,{...sample,id:'40404'}]}),now);
  assert.equal(duplicate,input);
  const other={...input,league:{...league,slug:slug==='UEFA_1_europa-league'?'UEFA_1_conference-league':'UEFA_1_europa-league'}};
  assert.equal(await enrichRecentScores(other,request,now),other);
 }
});

test('organizer-confirmed UEFA finals persist in the exact archived fixture during an outage',async()=>{
 const now=Date.parse('2026-12-13T20:00:00Z');
 for(const [slug,home,away,,,score,id,t='17:45'] of verifiedUefaScoreRows){
  const k='2026-12-10T'+t+':00Z';
  const row={...fixture,home,away,kickoff:k};
  const other={...row,kickoff:'2026-12-09T17:45:00Z'};
  const input={...feed([row,other]),league:{...league,slug}};
  const result=await enrichRecentScores(input,async()=>assert.fail('verified final should not depend on ESPN'),now);
  assert.deepEqual(result.fixtures[0].score,score);
  assert.equal(result.fixtures[0].sourceUrl,'https://www.uefa.com/api/v1/linkrules/match/'+id+'/');
  assert.equal(result.fixtures[1],other);
 }
});

test('independently verified II Liga makeup final settles the new date, never the postponed original',async()=>{
 const row={...fixture,home:'Zawisza',away:'Tychy',kickoff:'2026-12-10T17:00:00Z'};
 const old={...row,kickoff:'2026-11-08T16:15:00Z',postponed:true};
 const u19={...row,away:'Tychy U19'};
 const input={...feed([row,old,u19]),league:{...league,slug:'POL_3_division-2'}};
 const now=Date.parse('2026-12-11T08:00:00Z');
 const r=await enrichRecentScores(input,async()=>new Response('',{status:503}),now);
 assert.deepEqual(r.fixtures[0].score,[0,2]);
 assert.equal(r.fixtures[0].id,row.id);
 assert.equal(r.fixtures[0].regularTimeVerified,true);
 assert.equal(r.fixtures[1],old);
 assert.equal(r.fixtures[2],u19);
 assert.equal(applyOfficialScoreEvidence({...input,league:{...league,slug:'POL_2_i-liga'}},now).fixtures[0],row);
});

test('Liga MX late kickoffs fetch the previous Mexico day without changing fixture timing',async()=>{
 const kickoff='2026-12-11T02:00:00.000Z';
 const now=Date.parse('2026-12-11T03:09:00Z');
 const fixture={id:'mx-first-leg',home:'Cruz Azul',away:'Guadalajara',kickoff,score:null};
 const mex={...feed([fixture]),league:{id:'mex_1_liga-mx',slug:'MEX_1_liga-mx',name:'Liga MX'}};
 const live={...event('STATUS_HALFTIME','in',false,1,['0','1']),date:kickoff};
 live.competitions[0].competitors[0].team.displayName='Guadalajara';
 live.competitions[0].competitors[1].team.displayName='Cruz Azul';
 live.competitions[0].status.shortDetail='HT';
 const calls=[];
 const result=await enrichRecentScores(mex,async input=>{
  calls.push(String(input));
  return Response.json({events:[live]});
 },now);
 assert.equal(calls.length,1);
 assert.match(calls[0],/mex\.1\/scoreboard\?dates=20261210&limit=250$/);
 assert.equal(result.fixtures[0].kickoff,kickoff);
 assert.equal(result.fixtures[0].score,null);
 assert.deepEqual(result.fixtures[0].live?.score,[0,1]);
 const final={...live,competitions:[{...live.competitions[0],status:{period:2,type:{name:'STATUS_FULL_TIME',state:'post',completed:true,shortDetail:'FT'}}}]};
 const after=await enrichRecentScores(mex,async()=>Response.json({events:[final]}),Date.parse('2026-12-11T04:08:00Z'));
 assert.deepEqual(after.fixtures[0].score,[0,1]);
 assert.equal(after.fixtures[0].regularTimeVerified,true);
});

test('Ligue 2 scoreboard matches Laval and Dunkerque long club names without accepting reserve, reversed or late kickoffs',async()=>{
 const kickoff='2026-12-11T19:00:00Z', now=Date.parse('2026-12-11T21:10:00Z');
 const row={...fixture,kickoff,home:'Stade Lavallois MFC',away:'USL Dunkerque'};
 const reversed={...row,id:'reverse',home:row.away,away:row.home};
 const youth={...row,id:'youth',home:'Stade Lavallois MFC II'};
 const late={...row,id:'late',kickoff:'2026-12-11T17:00:00Z'};
 const board=event('STATUS_FULL_TIME','post',true,2,['2','4']);
 board.date=kickoff;board.id='401876671';
 Object.assign(board.competitions[0].competitors[0].team,{displayName:'Dunkerque',shortDisplayName:'Dunkerque'});
 Object.assign(board.competitions[0].competitors[1].team,{displayName:'Stade Laval',shortDisplayName:'Stade Laval'});
 const input={...feed([row,reversed,youth,late]),league:{id:'fra-2',slug:'FRA_2_ligue-2',name:'Ligue 2'}};
 const out=await enrichRecentScores(input,async()=>Response.json({events:[board]}),now);
 assert.deepEqual(out.fixtures[0].score,[2,4]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],youth);assert.equal(out.fixtures[3],late);
});

test('the DFB verified 3. Liga final is retained only for the exact fixture',async()=>{
 const kickoff='2026-12-11T18:00:00Z', now=Date.parse('2026-12-11T21:15:00Z');
 const row={...fixture,kickoff,home:'Viktoria Köln',away:'Fortuna Düsseldorf'};
 const reversed={...row,id:'reverse',home:row.away,away:row.home};
 const other={...row,id:'other',away:'Fortuna Düsseldorf II'};
 const input={...feed([row,reversed,other]),league:{id:'de-3',slug:'GER_3_3-liga',name:'3. Liga'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures[0].score,[1,0]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],other);
});

test('Scottish Championship reconciles the single-day ESPN match without changing schedule or accepting reversed sides',async()=>{
 const kickoff='2026-12-11T19:30:00Z',now=Date.parse('2026-12-11T22:10:00Z');
 const row={...fixture,kickoff,home:'Arbroath',away:'Partick Thistle'};
 const reversed={...row,id:'reverse',home:row.away,away:row.home};
 const future={...row,id:'future',kickoff:'2026-12-12T19:30:00Z'};
 const board=event('STATUS_FULL_TIME','post',true,2,['1','4']);
 board.date=kickoff;board.id='401878511';
 Object.assign(board.competitions[0].competitors[0].team,{displayName:'Partick Thistle',shortDisplayName:'Partick'});
 Object.assign(board.competitions[0].competitors[1].team,{displayName:'Arbroath',shortDisplayName:'Arbroath'});
 const input={...feed([row,reversed,future]),league:{id:'sco-2',slug:'SCO_2_championship',name:'Scottish Championship'}};
 const urls=[];
 const out=await enrichRecentScores(input,async u=>{urls.push(String(u));return Response.json({events:[board]});},now);
 assert.deepEqual(urls,['https://site.api.espn.com/apis/site/v2/sports/soccer/sco.2/scoreboard?dates=20261211&limit=250']);
 assert.deepEqual(out.fixtures[0].score,[1,4]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[0].id,row.id);assert.equal(out.fixtures[0].kickoff,kickoff);
 assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],future);
});

test('NPL organizer match-centre final for Curzon survives a stale results calendar',async()=>{
 const kickoff='2026-12-11T19:45:00Z',now=Date.parse('2026-12-11T22:10:00Z');
 const row={...fixture,kickoff,home:'Curzon Ashton',away:'Cleethorpes'};
 const reversed={...row,id:'reverse',home:row.away,away:row.home};
 const later={...row,id:'later',kickoff:'2026-12-12T19:45:00Z'};
 const input={...feed([row,reversed,later]),league:{id:'npl',slug:'ENG_7_northern-premier-league',name:'Northern Premier League'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures[0].score,[0,2]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],later);
});

test('Ekstraklasa resolves Legia short name and retains the exact organizer final without the rolling calendar',async()=>{
 const kickoff='2026-12-11T19:30:00Z',now=Date.parse('2026-12-11T22:10:00Z');
 const row={...fixture,kickoff,home:'Legia',away:'Pogon Szczecin'};
 const reversed={...row,id:'reverse',home:row.away,away:row.home};
 const youth={...row,id:'youth',home:'Legia II'};
 const record={...result,matchId:'fb0948ec-e4ed-4a7e-bb04-6c2907772541',matchDatetime:'2026-12-11T20:30:00+01:00',
   homeScore:1,awayScore:1,homeTeam:{name:'Legia Warszawa',clubSlug:'legia-warszawa'},awayTeam:{name:'Pogoń Szczecin',clubSlug:'pogon-szczecin'}};
 const fixtures=[row,reversed,youth];
 const direct=reconcileEkstraklasaScores(fixtures,html([record]),now);
 assert.deepEqual(direct[0].score,[1,1]);assert.equal(direct[1],reversed);assert.equal(direct[2],youth);
 const input={...feed(fixtures),league:{id:'pol-1',slug:'POL_1_ekstraklasa',name:'Ekstraklasa'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures[0].score,[1,1]);assert.equal(out.fixtures[1],reversed);assert.equal(out.fixtures[2],youth);
});

test('A-League uses ESPN Eastern calendar across 04:00Z and 06:00Z kickoffs',async()=>{
 const early={id:'auckland-sydney',home:'Auckland FC',away:'Sydney FC',kickoff:'2026-12-12T04:00:00Z',score:null};
 const later={id:'mariners-brisbane',home:'Central Coast Mariners FC',away:'Brisbane Roar FC',kickoff:'2026-12-12T06:00:00Z',score:null};
 const base={...feed([early,later]),league:{id:'a-leagues',slug:'AUS_1_a-league',name:'A-Leagues'}};
 function row(f,id,phase,score){
  const live=phase==='live';
  const r=event(live?'STATUS_FIRST_HALF':'STATUS_FULL_TIME',live?'in':'post',!live,live?1:2,score);
  r.id=id;r.date=f.kickoff;
  r.competitions[0].competitors[0].team.displayName=f.away;
  r.competitions[0].competitors[1].team.displayName=f.home;
  return r;
 }
 const dates=[];
 const load=(t,phase)=>enrichRecentScores(base,async(input)=>{
  const url=new URL(String(input));const date=url.searchParams.get('dates');
  assert.match(url.pathname,/\/aus\.1\/scoreboard$/);
  dates.push(date);
  if(date==='20261211')return Response.json({events:[row(early,'401892126',phase,['1','0'])]});
  if(date==='20261212')return Response.json({events:[row(later,'401892125','final',['2','1'])]});
  throw new Error('Wrong scoreboard day');
 },Date.parse(t));
 const live=await load('2026-12-12T04:24:00Z','live');
 assert.deepEqual(live.fixtures[0].live?.score,[1,0]);
 assert.equal(live.fixtures[0].score,null);
 assert.deepEqual(dates,['20261211']);
 const final=await load('2026-12-12T08:00:00Z','final');
 assert.deepEqual(final.fixtures.map(f=>f.score),[[1,0],[2,1]]);
 assert.deepEqual(dates,['20261211','20261211','20261212']);
});

test('official HNL calendar supplies a missing exact fixture without adopting a provisional score',async()=>{
 const entry=(stamp='12.12.2026. 15:00',comp='SuperSport HNL')=>`<tr><td>${stamp}<div class="natjecanje">${comp}</div><div class="mjesto">Velika Gorica</div></td><td>Gorica</td><td>2</td><td> : </td><td>0</td><td>Istra 1961</td><td></td><td></td></tr>`;
 const run=(body,primary=[],asOf='2026-12-12T17:10Z')=>recoverHnlFixtures(primary,async url=>{
  assert.equal(url,'https://hnl.hr/statistika/rezultati/');
  return new Response(body);
 },Date.parse(asOf),2026);
 const [f]=await run(entry());
 assert.deepEqual([f.home,f.away,f.kickoff,f.score],['Gorica','Istra 1961','2026-12-12T14:00:00.000Z',null]);
 assert.equal(f.sourceUrl,'https://hnl.hr/statistika/rezultati/');
 assert.equal(upcomingFixtures([feed([f])],'today',Date.parse('2026-12-12T17:10Z')).rows.length,1);
 assert.deepEqual(await run(entry()+entry('13.12.2026. 15:00')),[]);
 assert.deepEqual(await run(entry(undefined,'Hrvatski kup')),[]);
 assert.deepEqual(await run(entry(),[f]),[f]);
 assert.deepEqual(await run(entry(),[],'2026-12-13T15:00Z'),[]);
 assert.equal((await run(entry('01.08.2026. 15:00'),[],'2026-08-01T15:00Z'))[0].kickoff,'2026-08-01T13:00:00.000Z');
});


test('four DFB 3. Liga results only fill the exact past fixtures',async()=>{
 const kickoff='2026-12-12T13:00:00Z', now=Date.parse('2026-12-12T20:17:00Z');
 const pairs=[['Rot-Weiss Essen','MSV Duisburg',[2,1]],['SV Wehen Wiesbaden','VfB Stuttgart II',[3,1]],['SV Waldhof Mannheim','Jahn Regensburg',[1,0]],['TSV Havelse','TSG 1899 Hoffenheim II',[1,0]]];
 const matches=pairs.map(([home,away],n)=>({...fixture,id:'verified-'+n,kickoff,home,away}));
 const [row]=matches;
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const wrongDate={...row,id:'wrongDate',kickoff:'2026-12-13T13:00:00Z'};
 const input={...feed([...matches,reverse,wrongDate]),league:{id:'de-3',slug:'GER_3_3-liga',name:'3. Liga'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures.slice(0,4).map(f=>f.score),pairs.map(p=>p[2]));
 assert.ok(out.fixtures.slice(0,4).every(f=>f.regularTimeVerified));
 assert.equal(out.fixtures[4],reverse);
 assert.equal(out.fixtures[5],wrongDate);
 assert.equal(applyOfficialScoreEvidence(input,now-2*60_000),input);
});


test('DFB plus independent broadcaster correct only the known unverified Saarbrücken score',()=>{
 const now=Date.parse('2026-12-12T20:23:00Z');
 const row={...fixture,kickoff:'2026-12-12T13:00:00Z',home:'1. FC Saarbrücken',away:'Würzburger Kickers',score:[2,1]};
 const munster={...fixture,id:'munster',kickoff:'2026-12-12T15:30:00Z',home:'Preußen Münster',away:'SV Meppen',score:null};
 const b=fixtures=>({...feed(fixtures),league:{id:'de-3',slug:'GER_3_3-liga',name:'3. Liga'}});
 assert.deepEqual(applyOfficialScoreEvidence(b([row,munster]),now).fixtures.map(x=>x.score),[[3,1],[2,1]]);
 for(const x of [{...row,regularTimeVerified:true},{...row,score:[4,1]},{...row,postponed:true},{...row,home:row.away,away:row.home}]){
  assert.equal(applyOfficialScoreEvidence(b([x]),now).fixtures[0],x);
 }
 const evidence={league:'GER_3_3-liga',home:row.home,away:row.away,kickoff:row.kickoff,score:[3,1],replaces:[2,1],checkedAt:'2026-12-12T20:22:00Z',url:'https://official.example/match'};
 for(const e of [evidence,{...evidence,corroborationUrl:'https://official.example/duplicate'}]){
  assert.equal(applyOfficialScoreEvidence(b([row]),now,[e]).fixtures[0],row);
 }
});


test('Ligue 2 reconciles Red Star FC 93 and Grenoble Foot 38 without accepting the Belgrade club',async()=>{
 const kickoff='2026-12-12T13:00:00Z',now=Date.parse('2026-12-12T21:10:00Z');
 const row={...fixture,kickoff,home:'Red Star FC',away:'Grenoble Foot 38'};
 const wrong={...row,id:'wrong',home:'Red Star Belgrade'};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const board=event('STATUS_FULL_TIME','post',true,2,['1','0']);
 board.date=kickoff;board.id='401876666';
 Object.assign(board.competitions[0].competitors.find(c=>c.homeAway==='home').team,{displayName:'Red Star FC 93',shortDisplayName:'Red Star FC '});
 Object.assign(board.competitions[0].competitors.find(c=>c.homeAway==='away').team,{displayName:'Grenoble',shortDisplayName:'Grenoble'});
 const input={...feed([row,wrong,reverse]),league:{id:'fra-2',slug:'FRA_2_ligue-2',name:'Ligue 2'}};
 const out=await enrichRecentScores(input,async()=>Response.json({events:[board]}),now);
 assert.deepEqual(out.fixtures[0].score,[1,0]);assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],wrong);assert.equal(out.fixtures[2],reverse);
});

test('eight official NPL finals survive organizer outages and only match the exact fixtures',async()=>{
 const now=Date.parse('2026-12-13T00:15:00Z'),kickoff='2026-12-12T15:00:00Z';
 const pairs=[['Emley','Warrington',[1,1]],['FC United','Redcar Athletic',[2,0]],['Hyde','Bamber Bridge',[1,0]],['Ilkeston','Bury',[0,3]],['Lancaster','Guiseley',[1,1]],['Leek','Workington',[3,3]],['Warrington Rylands','Alfreton',[7,2]],['Whitby','Quorn',[2,4]]];
 const fixtures=pairs.map(([home,away],i)=>({...fixture,id:'npl-final-'+i,kickoff,home,away,score:null}));
 const [r]=fixtures;
 const skip=[{...r,id:'rev',home:r.away,away:r.home},{...r,id:'other-time',kickoff:'2026-12-12T16:00:00Z'}];
 const input={...feed([...fixtures,...skip]),league:{id:'npl',slug:'ENG_7_northern-premier-league',name:'Northern Premier League'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:403}),now);
 assert.deepEqual(out.fixtures.slice(0,8).map(f=>f.score),pairs.map(p=>p[2]));
 assert.ok(out.fixtures.slice(0,8).every(f=>f.regularTimeVerified&&f.sourceUrl==='https://www.thenpl.co.uk/results'));
 assert.equal(out.fixtures[8],skip[0]);assert.equal(out.fixtures[9],skip[1]);
 const locked={...r,score:[3,0],regularTimeVerified:true};
 assert.equal(applyOfficialScoreEvidence({...input,fixtures:[locked]},now).fixtures[0],locked);
});

test('Clausura final uses the separately verified 90-minute score, never the shootout',async()=>{
 const kickoff='2026-12-12T22:00:00Z',now=Date.parse('2026-12-13T04:13:00Z');
 const row={...fixture,kickoff,home:'Rosario Central',away:'River Plate',score:null,knockoutStage:true};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const wrongDay={...row,id:'other',kickoff:'2026-12-13T22:00:00Z'};
 const input={...feed([row,reverse,wrongDay]),league:{id:'arg',slug:'ARG_1_liga-profesional',name:'Liga Profesional'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures[0].score,[0,0]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[0].knockoutStage,true);
 assert.equal(out.fixtures[1],reverse);
 assert.equal(out.fixtures[2],wrongDay);
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-13T04:11:59Z')),input);
});

test('eight SPFL finals fill the exact missing League One and Two scores during an outage',async()=>{
 const kickoff='2026-12-12T15:00:00Z',now=Date.parse('2026-12-13T05:13:00Z');
 const leagues=[
  ['SCO_3_league-one',[['Alloa','Ross County',[2,4]],['Cove Rangers','Queen of South',[1,1]],['Montrose','Airdrieonians',[0,1]],['Peterhead','Hamilton',[0,0]]]],
  ['SCO_4_league-two',[['Annan','Edinburgh City',[1,2]],['Clyde','Elgin City',[2,2]],['Dumbarton','Kelty Hearts',[2,2]],['Spartans','Stirling',[4,1]]]],
 ];
 for(const [slug,pairs] of leagues){
  const fixtures=pairs.map(([home,away],i)=>({...fixture,id:'spfl-'+i,kickoff,home,away,score:null}));
  const [row]=fixtures;
  const other=[{...row,id:'later',kickoff:'2026-12-12T15:30:00Z'},{...row,id:'reverse',home:row.away,away:row.home}];
  const input={...feed([...fixtures,...other]),league:{id:slug,slug,name:'SPFL'}};
  const output=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
  assert.deepEqual(output.fixtures.slice(0,4).map(f=>f.score),pairs.map(p=>p[2]));
  assert.ok(output.fixtures.slice(0,4).every(f=>f.regularTimeVerified&&f.sourceUrl.startsWith('https://spfl.co.uk/')));
  assert.deepEqual(output.fixtures.slice(4),other);
 }
});

test('four Niké liga organizer finals recover exact Dec 12 matches without changing protected scores',async()=>{
 const now=Date.parse('2026-12-13T06:13:00Z');
 const matches=[['14:30','Skalica','Komarno',[3,1]],['14:30','Trencin','Michalovce',[1,0]],['14:30','Trnava','Ruzomberok',[3,2]],['17:00','Podbrezova','Zilina',[0,2]]];
 const rows=matches.map(([time,home,away],i)=>({...fixture,id:'nike-'+i,kickoff:'2026-12-12T'+time+':00Z',home,away,score:null}));
 const [r]=rows;
 const extras=[{...r,id:'late',kickoff:'2026-12-12T15:30:00Z'},{...r,id:'reversed',home:r.away,away:r.home}];
 const input={...feed([...rows,...extras]),league:{id:'svk',slug:'SVK_1_nike-liga',name:'Nike Liga'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures.slice(0,4).map(x=>x.score),matches.map(x=>x[3]));
 assert.ok(out.fixtures.slice(0,4).every(x=>x.regularTimeVerified&&x.sourceUrl.startsWith('https://www.nikeliga.sk/zapas/')));
 assert.deepEqual(out.fixtures.slice(4),extras);
 const verified={...r,score:[1,1],regularTimeVerified:true};
 assert.equal(applyOfficialScoreEvidence({...input,fixtures:[verified]},now).fixtures[0],verified);
});

test('six verified Dec 12 club results resolve exact matches, including goalless draws and rescheduled dates',()=>{
 const now=Date.parse('2026-12-13T07:14:00Z');
 for(const [slug,t,rows] of [
  ['ENG_6_national-league-north','15:00',[['Chester','Chorley',[2,2]],['Hereford','Harborough',[1,0]],['Macclesfield','Worksop',[0,0]]]],
  ['ENG_6_national-league-south','15:00',[['Folkestone','Dorking',[1,2]],['Hemel Hempstead','Braintree',[0,0]]]],
  ['POL_2_division-1','14:30',[['Grodzisk M.','Lechia Gdansk',[3,1]]]]
 ]){
  const fixtures=rows.map(([home,away],i)=>({...fixture,id:'club-final-'+i,kickoff:'2026-12-12T'+t+':00Z',home,away,score:null}));
  const [row]=fixtures;
  const original={...row,id:'original',kickoff:'2026-11-24T19:45:00Z',postponed:true};
  const reverse={...row,id:'reverse',home:row.away,away:row.home};
  const input={...feed([...fixtures,original,reverse]),league:{id:slug,slug,name:'League'}};
  const out=applyOfficialScoreEvidence(input,now);
  assert.deepEqual(out.fixtures.slice(0,rows.length).map(f=>f.score),rows.map(x=>x[2]));
  assert.ok(out.fixtures.slice(0,rows.length).every(f=>f.regularTimeVerified));
  assert.equal(out.fixtures.at(-2),original);assert.equal(out.fixtures.at(-1),reverse);
 }
});

test('five Dec 12 official results recover only exact fixtures and preserve verified finals',()=>{
 const now=Date.parse('2026-12-13T08:14:00Z');
 const matches=[
  ['AUT_1_bundesliga','16:00','Tirol','Altach',[0,3]],
  ['SUI_1_super-league','17:00','St. Gallen','Vaduz',[1,2]],
  ['SUI_1_super-league','17:00','Zurich','Grasshoppers',[2,2]],
  ['CZE_1_chance-liga','17:00','Hradec Kralove','Zbrojovka Brno',[1,2]],
  ['ENG_6_national-league-south','15:00','Farnborough','Maidstone',[2,2]],
 ];
 for(const [slug,time,home,away,score] of matches){
  const row={...fixture,kickoff:'2026-12-12T'+time+':00Z',home,away,score:null};
  const wrongDate={...row,id:'wrong',kickoff:'2026-12-09T'+time+':00Z'};
  const reversed={...row,id:'reversed',home:away,away:home};
  const verified={...row,score:[7,7],regularTimeVerified:true};
  const league={id:slug,slug,name:'League'};
  const result=applyOfficialScoreEvidence({...feed([row,wrongDate,reversed]),league},now).fixtures;
  assert.deepEqual(result[0].score,score);
  assert.equal(result[0].regularTimeVerified,true);
  assert.deepEqual(result.slice(1),[wrongDate,reversed]);
  assert.equal(applyOfficialScoreEvidence({...feed([verified]),league},now).fixtures[0],verified);
 }
});

test('late Dec 12 organizer and broadcaster finals keep exact competition and kickoff identity',()=>{
 const now=Date.parse('2026-12-13T09:14:00Z');
 const rows=[
  ['SCO_3_league-one','17:30','East Kilbride','East Fife',[3,0]],
  ['POR_1_primeira-liga','18:00','Marítimo M.','Rio Ave FC',[1,2]],
  ['AUT_1_bundesliga','18:30','SK Rapid','Ried',[4,0]],
  ['SUI_1_super-league','19:30','Young Boys','Lausanne',[5,1]],
  ['FRA_1_ligue-1','19:45','Angers SCO','RC Strasbourg Alsace',[1,0]],
 ];
 for(const [slug,time,home,away,score] of rows){
  const row={...fixture,kickoff:'2026-12-12T'+time+':00Z',home,away,score:null};
  const anotherDay={...row,id:'another-day',kickoff:'2026-12-13T'+time+':00Z'};
  const reverse={...row,id:'reverse',home:away,away:home};
  const league={id:slug,slug,name:'League'};
  const input={...feed([row,anotherDay,reverse]),league};
  const out=applyOfficialScoreEvidence(input,now).fixtures;
  assert.deepEqual(out[0].score,score);
  assert.equal(out[0].regularTimeVerified,true);
  assert.deepEqual(out.slice(1),[anotherDay,reverse]);
  assert.deepEqual(applyOfficialScoreEvidence({...input,league:{...league,slug:'other'}},now).fixtures,input.fixtures);
 }
});

test('TFF Dec 13 exact 1. Lig verified results fill the two missing 13:30 matches',()=>{
 const league={id:'TUR_2_first-league',slug:'TUR_2_first-league',name:'Trendyol 1. Lig'};
 const kickoff='2026-12-13T10:30:00Z',now=Date.parse('2026-12-13T13:14:00Z');
 const known=[
  ['tff-318263','Bandırmaspor','Kayserispor',[2,4]],
  ['tff-318266','Boluspor','İstanbulspor',[1,2]],
 ];
 const victims=known.map(([id,home,away])=>({...fixture,id,kickoff,home,away,score:null}));
 const moved={...victims[0],id:'different-fixture',kickoff:'2026-12-14T10:30:00Z'};
 const input={...feed([...victims,moved]),league};
 const result=applyOfficialScoreEvidence(input,now).fixtures;
 assert.deepEqual(result.slice(0,2).map(x=>x.score),known.map(x=>x[3]));
 assert.ok(result.slice(0,2).every(x=>x.regularTimeVerified&&x.sourceUrl.startsWith('https://www.tff.org/')));
 assert.equal(result[2],moved);
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-13T13:12:59Z')),input);
});

test('official Farnham away result fills AFC Totton on the rearranged date in home-away order',()=>{
 const league={id:'ENG_6_national-league-south',slug:'ENG_6_national-league-south',name:'National League South'};
 const now=Date.parse('2026-12-13T14:14:00Z');
 const row={...fixture,id:'totton-farnham',kickoff:'2026-12-12T15:00:00Z',home:'AFC Totton',away:'Farnham',score:null};
 const original={...row,id:'original',kickoff:'2026-12-08T19:45:00Z',postponed:true};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const output=applyOfficialScoreEvidence({...feed([row,original,reverse]),league},now).fixtures;
 assert.deepEqual(output[0].score,[3,2]);
 assert.equal(output[0].regularTimeVerified,true);
 assert.deepEqual(output.slice(1),[original,reverse]);
});

test('TFF confirms 2–0 in the exact Ümraniyespor–Batman fixture without contaminating schedule rows',()=>{
 const league={id:'TUR_2_first-league',slug:'TUR_2_first-league',name:'Trendyol 1. Lig'};
 const now=Date.parse('2026-12-13T15:13:00Z');
 const row={...fixture,id:'tff-318265',kickoff:'2026-12-13T13:00:00Z',home:'Ümraniyespor',away:'Batman Petrolspor',score:null};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const delayed={...row,kickoff:'2026-12-13T14:00:00Z'};
 const result=applyOfficialScoreEvidence({...feed([row,reverse,delayed]),league},now).fixtures;
 assert.deepEqual(result[0].score,[2,0]);
 assert.equal(result[0].regularTimeVerified,true);
 assert.deepEqual(result.slice(1),[reverse,delayed]);
});

test('SWR confirmed Großaspach–Aachen final restores the exact 3. Liga match only',()=>{
 const league={id:'GER_3_3-liga',slug:'GER_3_3-liga',name:'3. Liga'};
 const now=Date.parse('2026-12-13T15:14:00Z');
 const row={...fixture,kickoff:'2026-12-13T12:30:00Z',home:'SG Sonnenhof Großaspach',away:'Alemannia Aachen',score:null};
 const other={...row,id:'other',kickoff:'2026-12-14T12:30:00Z'};
 const result=applyOfficialScoreEvidence({...feed([row,other]),league},now).fixtures;
 assert.deepEqual(result[0].score,[0,1]);
 assert.equal(result[0].regularTimeVerified,true);
 assert.equal(result[1],other);
});

test('December 13 Luzern verified score requires exact league, teams and kickoff',()=>{
 const now=Date.parse('2026-12-13T16:13:00Z');
 for(const [slug,hour,home,away,score] of [
  ['SUI_1_super-league','13','Luzern','Servette',[4,2]],
 ]){
  const league={id:slug,slug,name:slug};
  const row={...fixture,kickoff:'2026-12-13T'+hour+':00:00Z',home,away,score:null};
  const reverse={...row,id:'reverse',home:away,away:home};
  const later={...row,id:'later',kickoff:'2026-12-13T21:00:00Z'};
  const input={...feed([row,reverse,later]),league};
  const result=applyOfficialScoreEvidence(input,now).fixtures;
  assert.deepEqual(result[0].score,score);
  assert.equal(result[0].regularTimeVerified,true);
  assert.deepEqual(result.slice(1),[reverse,later]);
  assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-13T16:11:59Z')),input);
 }
});

test('two December 13 federation finals do not leak to reversed fixtures or different kickoff times',()=>{
 const now=Date.parse('2026-12-13T17:13:00Z');
 for(const [slug,time,home,away,score] of [
  ['CYP_1_first-division','14:00','Anorthosis','AEL Limassol',[1,0]],
  ['SVK_1_nike-liga','14:30','Banska Bystrica','Kosice',[1,3]]
 ]){
  const league={id:slug,slug,name:slug};
  const row={...fixture,kickoff:'2026-12-13T'+time+':00Z',home,away,score:null};
  const reverse={...row,id:'reverse',home:away,away:home};
  const later={...row,id:'later',kickoff:'2026-12-14T16:00:00Z'};
  const input={...feed([row,reverse,later]),league};
  const result=applyOfficialScoreEvidence(input,now).fixtures;
  assert.deepEqual(result[0].score,score);
  assert.equal(result[0].regularTimeVerified,true);
  assert.deepEqual(result.slice(1),[reverse,later]);
  assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-13T17:11:59Z')),input);
 }
});

test("verified December 13 results close the exact six previously missing score rows",()=>{
 const now=Date.parse('2026-12-13T19:13:00Z');
 for(const [slug,time,id,home,away,score] of [
  ['NOR_1_eliteserien','16:00','nff-99120001233','Bodø/Glimt','Sarpsborg 08',[1,0]],
  ['NOR_1_eliteserien','16:00','nff-99120001236','Lillestrøm','Tromsø',[0,3]],
  ['NOR_1_eliteserien','16:00','nff-99120001239','Start','Kristiansund',[1,3]],
  ['NOR_1_eliteserien','16:00','nff-99120001240','Viking','HamKam',[3,0]],
  ['NED_1_eredivisie','15:45','az-today','AZ','N.E.C. Nijmegen',[0,1]],
  ['TUR_2_first-league','16:00','tff-318264','Sarıyer','Bursaspor',[0,2]],
 ]){
  const row={...fixture,id,kickoff:'2026-12-13T'+time+':00Z',home,away,score:null};
  const reverse={...row,id:'reverse',home:away,away:home};
  const input={...feed([row,reverse]),league:{id:slug,slug,name:slug}};
  assert.equal(applyOfficialScoreEvidence(input,now-2*60_000),input);
  const result=applyOfficialScoreEvidence(input,now).fixtures;
  assert.deepEqual(result[0].score,score);
  assert.equal(result[0].regularTimeVerified,true);
  assert.equal(result[1],reverse);
 }
});


test('Hajduk official match report corrects the stale fallback only for the exact match',()=>{
 const now=Date.parse('2026-12-13T19:15:00Z');
 const row={...fixture,kickoff:'2026-12-13T14:00:00Z',home:'Hajduk Split',away:'Rijeka',score:[0,1]};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const other={...row,id:'other',kickoff:'2026-12-14T14:00:00Z'};
 const base={...feed([row,reverse,other]),league:{id:'hr',slug:'CRO_1_hnl',name:'HNL'}};
 assert.equal(applyOfficialScoreEvidence(base,now-2*60_000),base);
 const result=applyOfficialScoreEvidence(base,now).fixtures;
 assert.deepEqual(result[0].score,[0,2]);
 assert.equal(result[0].regularTimeVerified,true);
 assert.deepEqual(result.slice(1),[reverse,other]);
});

test('HNS final settles the exact Osijek home fixture without affecting the opposite leg',()=>{
 const row={...fixture,kickoff:'2026-12-13T17:00:00Z',home:'Osijek',away:'Varaždin',score:null};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const base={...feed([row,reverse]),league:{id:'hr',slug:'CRO_1_hnl',name:'HNL'}};
 const now=Date.parse('2026-12-13T20:14:00Z');
 assert.equal(applyOfficialScoreEvidence(base,now-1),base);
 const result=applyOfficialScoreEvidence(base,now).fixtures;
 assert.deepEqual(result[0].score,[2,1]);
 assert.equal(result[0].regularTimeVerified,true);
 assert.equal(result[1],reverse);
});

test('Rostock and Verl settle at 1–1 only for the completed Sunday fixture',()=>{
 const row={...fixture,kickoff:'2026-12-13T18:30:00Z',home:'Hansa Rostock',away:'SC Verl',score:null};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const base={...feed([row,reverse]),league:{id:'ger3',slug:'GER_3_3-liga',name:'3. Liga'}};
 const checked=Date.parse('2026-12-13T21:12:00Z');
 assert.equal(applyOfficialScoreEvidence(base,checked-1),base);
 const [final,other]=applyOfficialScoreEvidence(base,checked).fixtures;
 assert.deepEqual(final.score,[1,1]);
 assert.equal(final.regularTimeVerified,true);
 assert.equal(other,reverse);
});

test('Liga Portugal Porto final applies only to the exact completed home match',()=>{
 const row={...fixture,kickoff:'2026-12-13T20:30:00Z',home:'FC Porto',away:'Estrela Amadora',score:null};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const otherDay={...row,id:'otherDay',kickoff:'2026-12-12T20:30:00Z'};
 const base={...feed([row,reverse,otherDay]),league:{id:'pt',slug:'POR_1_primeira-liga',name:'Portekiz Ligi'}};
 const checked=Date.parse('2026-12-13T23:12:00Z');
 assert.equal(applyOfficialScoreEvidence(base,checked-1),base);
 const [final,...untouched]=applyOfficialScoreEvidence(base,checked).fixtures;
 assert.deepEqual(final.score,[3,2]);
 assert.equal(final.regularTimeVerified,true);
 assert.deepEqual(untouched,[reverse,otherDay]);
});

test('Colón and Deportivo Madryn settle at 1–1 only for the completed first leg',()=>{
 const row={...fixture,kickoff:'2026-12-13T23:00:00Z',home:'Colón (Santa Fe)',away:'Deportivo Madryn',score:null};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const otherDay={...row,id:'otherDay',kickoff:'2026-12-14T23:00:00Z'};
 const base={...feed([row,reverse,otherDay]),league:{id:'arg2',slug:'ARG_2_primera-nacional',name:'Primera Nacional'}};
 const checked=Date.parse('2026-12-14T02:11:00Z');
 assert.equal(applyOfficialScoreEvidence(base,checked-1),base);
 const [final,...untouched]=applyOfficialScoreEvidence(base,checked).fixtures;
 assert.deepEqual(final.score,[1,1]);
 assert.equal(final.regularTimeVerified,true);
 assert.deepEqual(untouched,[reverse,otherDay]);
});

test('Liga MX Apertura final shows the verified 90-minute score, not extra time or aggregate',()=>{
 const row={...fixture,id:'apertura-return',kickoff:'2026-12-14T02:07:00Z',home:'Guadalajara',away:'Cruz Azul',score:null,knockoutStage:true};
 const other={...row,id:'other',kickoff:'2026-12-11T02:00:00Z',home:row.away,away:row.home};
 const prior={...row,id:'prior',kickoff:'2026-11-14T02:07:00Z'};
 const base={...feed([row,other,prior]),league:{id:'mex_1_liga-mx',slug:'MEX_1_liga-mx',name:'Liga MX'}};
 const checked=Date.parse('2026-12-14T05:11:00Z');
 assert.equal(applyOfficialScoreEvidence(base,checked-1),base);
 const [final,...untouched]=applyOfficialScoreEvidence(base,checked).fixtures;
 assert.deepEqual(final.score,[1,0]);
 assert.equal(final.regularTimeVerified,true);
 assert.deepEqual(untouched,[other,prior]);
});

test('Obolon–Epitsentr uses the corroborated 3–1 final for the exact UPL fixture only',()=>{
 const row={...fixture,id:'upl-obolon-epitsentr',kickoff:'2026-12-14T11:00:00Z',home:'Obolon',away:'Epitsentr',score:null};
 const prior={...row,id:'prior',kickoff:'2026-11-14T11:00:00Z'};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const base={...feed([row,prior,reverse]),league:{id:'ukr',slug:'UKR_1_premier-league',name:'Ukrainian Premier League'}};
 const now=Date.parse('2026-12-14T14:00:00Z');
 assert.equal(applyOfficialScoreEvidence(base,now-1),base);
 const [final,...untouched]=applyOfficialScoreEvidence(base,now).fixtures;
 assert.deepEqual(final.score,[3,1]);
 assert.equal(final.regularTimeVerified,true);
 assert.deepEqual(untouched,[prior,reverse]);
});

test('Karpaty–Kryvbas keeps its corroborated 2–2 final during a provider gap',()=>{
 const row={...fixture,id:'upl-karpaty-kryvbas',kickoff:'2026-12-14T16:00:00Z',home:'Karpaty Lviv',away:'Kryvbas',score:null};
 const prior={...row,id:'prior',kickoff:'2026-11-14T16:00:00Z'};
 const reverse={...row,id:'reverse',home:row.away,away:row.home};
 const base={...feed([row,prior,reverse]),league:{id:'ukr',slug:'UKR_1_premier-league',name:'Ukrainian Premier League'}};
 const now=Date.parse('2026-12-14T19:11:00Z');
 assert.equal(applyOfficialScoreEvidence(base,now-1),base);
 const [final,...untouched]=applyOfficialScoreEvidence(base,now).fixtures;
 assert.deepEqual(final.score,[2,2]);
 assert.equal(final.regularTimeVerified,true);
 assert.deepEqual(untouched,[prior,reverse]);
});

test('December 14 confirmed finals fill only missing scores for matching ordered sides and kickoff',()=>{
 const checked=Date.parse('2026-12-14T22:11:00Z');
 for(const [slug,time,home,away,score,id] of [["TUR_2_first-league", "17:00", "Van Spor FK", "Esenler Erokspor", [0, 2], "tff-318267"], ["POL_2_division-1", "17:00", "Chrobry Glogow", "S. Rzeszow", [0, 0], null], ["CRO_1_hnl", "17:00", "Lok. Zagreb", "Din. Zagreb", [0, 4], null], ["ROU_1_liga-1", "17:30", "Otelul", "Petrolul", [1, 0], null], ["POL_1_ekstraklasa", "18:00", "Piast Gliwice", "Zaglebie", [3, 1], null], ["CZE_1_chance-liga", "18:00", "Teplice", "Sparta Prague", [3, 1], null], ["FRA_2_ligue-2", "19:45", "FC Sochaux-Montbéliard", "Montpellier Hérault SC", [0, 0], null]]){
  const row={...fixture,id:id??'exact',kickoff:'2026-12-14T'+time+':00Z',home,away,score:null};
  const prior={...row,id:'prior',kickoff:'2026-12-13T'+time+':00Z'};
  const swapped={...row,id:'swapped',home:away,away:home};
  const base={...feed([row,prior,swapped]),league:{id:slug.toLowerCase(),slug,name:slug}};
  assert.equal(applyOfficialScoreEvidence(base,Date.parse('2026-12-14T20:11:59Z')),base);
  const [final,...untouched]=applyOfficialScoreEvidence(base,checked).fixtures;
  assert.deepEqual(final.score,score);
  assert.equal(final.regularTimeVerified,true);
  assert.deepEqual(untouched,[prior,swapped]);
 }
});

test('SPL kickoff revision updates only the exact Al Ahli home fixture before live matching',async()=>{
 const old={...fixture,id:'spl-144',home:'Al Ahli',away:'Al Ettifaq',kickoff:'2026-12-15T17:30:00Z'};
 const reverse={...old,id:'reverse',home:old.away,away:old.home};
 const otherDate={...old,id:'another-date',kickoff:'2026-12-16T17:30:00Z'};
 const input={...feed([old,reverse,otherDate]),league:{...league,slug:'SAU_1_pro-league'}};
 const now=Date.parse('2026-12-15T17:10:00Z');
 assert.equal(applyOfficialKickoffRevision(input,Date.parse('2026-12-15T10:57:59Z')),input);
 const result=await enrichRecentScores(input,async()=>{throw new Error('offline')},now);
 const [fixed,...untouched]=result.fixtures;
 assert.equal(fixed.kickoff,'2026-12-15T17:00:00.000Z');
 assert.equal(fixed.id,old.id);
 assert.deepEqual(untouched,[reverse,otherDate]);
 assert.equal(applyOfficialKickoffRevision(result,now),result);
 const duplicate={...input,fixtures:[old,fixed]};
 assert.equal(applyOfficialKickoffRevision(duplicate,now),duplicate);
 const postponed={...input,fixtures:[{...old,postponed:true}]};
 assert.equal(applyOfficialKickoffRevision(postponed,now),postponed);
});


test("Copa del Rey fetches UTC dates and shows normal-time finals, not extra-time or shootout totals",async()=>{
 const times=["2026-12-15T18:00:00.000Z","2026-12-15T20:00:00.000Z"];
 const cases=[
  ["401938086","CE Europa","Málaga",times[0],"STATUS_FULL_TIME",2,["1","0"]],
  ["401938071","Zamora CF","Real Betis",times[0],"STATUS_FULL_TIME",2,["0","3"]],
  ["401938087","Antequera CF","Villarreal",times[1],"STATUS_FINAL_AET",4,["1","3"]],
  ["401938072","FC Cartagena","Sevilla",times[1],"STATUS_FINAL_PEN",5,["1","1"]],
  ["401938080","Real Zaragoza","Barcelona",times[1],"STATUS_FULL_TIME",2,["0","3"]],
 ];
 const fixtures=cases.map(([id,home,away,kickoff])=>({id,home,away,kickoff,score:null}));
 const events=cases.map(([id,home,away,date,name,period,score])=>({id,date,competitions:[{
   status:{period,type:{name,state:"post",completed:true}},
   competitors:[{homeAway:"home",team:{id:id+"1",displayName:home},score:score[0]},
     {homeAway:"away",team:{id:id+"2",displayName:away},score:score[1]}],
 }]}));
 const league={id:"esp_cup_copa-del-rey",slug:"ESP_CUP_copa-del-rey",name:"Copa del Rey",cup:true};
 const checked=Date.parse("2026-12-16T00:05Z"), urls=[];
 const next=await enrichRecentScores({...feed(fixtures),league},async url=>{urls.push(String(url));return Response.json({events});},checked);
 assert.equal(urls.length,1);
 assert.match(urls[0],/esp\.copa_del_rey\/scoreboard\?dates=20261215&limit=250$/);
 assert.deepEqual(next.fixtures.map(r=>r.score),[[1,0],[0,3],null,null,[0,3]]);
 assert.deepEqual(next.fixtures.map(r=>r.regularTimeVerified??false),[true,true,false,false,true]);
});


test('NPL organizer short names recover the precise fixture and known Tuesday finals survive stale feeds',async()=>{
 const make=(home,away,kickoff)=>({...fixture,id:home+'-'+kickoff,home,away,kickoff});
 const league={id:'npl',slug:'ENG_7_northern-premier-league',name:'Northern Premier League'};
 const locked=Date.parse('2026-12-15T23:13:00Z'),kickoff='2026-12-15T19:45:00Z';
 const rows=[make('Ashton Utd','Bury',kickoff),make('Gainsborough','Alfreton',kickoff),make('Guiseley','Bamber Bridge',kickoff)];
 const changed=await enrichRecentScores({...feed(rows),league},async()=>new Response('',{status:503}),locked);
 assert.deepEqual(changed.fixtures.map(f=>f.score),[[0,2],[2,0],[3,0]]);
 assert.ok(changed.fixtures.every(f=>f.regularTimeVerified));
 const moved=make('Gainsborough','Alfreton','2026-12-29T19:45:00Z'),url='/match/6a59065ece9ef452b61f3612';
 const list='<h4 class="fixture-match-list-by-competition__date-title">Tuesday 29 December 2026</h4><h4 class="fixture-match-list-by-competition__competition-title"><span>Premier Division</span></h4><li class="fixture-match-list__item"><span class="fixture-match__team-name">Gainsborough Trinity</span><a class="fixture-match__score-link" href="'+url+'">2-0</a><span class="fixture-match__team-name">Alfreton Town</span></li>';
 const detail='<div class="match-details__strap text-3xs">Premier Division</div><div class="match-details__meta text-3xs"><span>Match 19</span><span>Tue 29 Dec 2026</span><span>19:45</span></div><div class="match-details__main"><a class="match-details__team-name text-s">Gainsborough Trinity</a><div class="match-details__score text-2xl">2 - 0</div><div class="match-details__pill text-3xs">FT</div><a class="match-details__team-name text-s">Alfreton Town</a></div><div class="match-details__tabs">';
 const run=()=>enrichRecentScores({...feed([moved]),league},async input=>new Response(String(input).endsWith(url)?detail:list),Date.parse('2026-12-29T22:30:00Z'));
 assert.deepEqual((await run()).fixtures[0].score,[2,0]);
});

test('Dec 15 SPFL finals fill only the exact League One and Two fixtures',async()=>{
 const kickoff='2026-12-15T19:45:00Z', now=Date.parse('2026-12-16T00:13:00Z');
 for(const [slug,home,away,score] of [
  ['SCO_3_league-one','Cove Rangers','East Kilbride',[1,2]],
  ['SCO_4_league-two','Spartans','Dumbarton',[3,2]],
 ]){
  const match={...fixture,id:slug,kickoff,home,away,score:null};
  const reversed={...match,id:'reversed',home:away,away:home};
  const rematch={...match,id:'other-date',kickoff:'2026-12-14T19:45:00Z'};
  const input={...feed([match,reversed,rematch]),league:{id:slug,slug,name:'SPFL'}};
  const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
  assert.deepEqual(out.fixtures[0].score,score);
  assert.equal(out.fixtures[0].regularTimeVerified,true);
  assert.match(out.fixtures[0].sourceUrl,/^https:\/\/spfl\.co\.uk\//);
  assert.deepEqual(out.fixtures.slice(1),[reversed,rematch]);
 }
});

test('club finals fill the Dec 15 National League South matches but not the abandoned October occurrence',async()=>{
 const kickoff='2026-12-15T19:45:00Z', now=Date.parse('2026-12-16T01:13:00Z');
 const torquay={...fixture,id:'tor',kickoff,home:'Torquay',away:'Dover',score:null};
 const weston={...fixture,id:'wsm',kickoff,home:'Weston-super-Mare',away:'Billericay',score:null};
 const abandoned={...weston,id:'oct',kickoff:'2026-10-24T14:00:00Z'};
 const reversed={...torquay,id:'reverse',home:torquay.away,away:torquay.home};
 const slug='ENG_6_national-league-south';
 const input={...feed([torquay,weston,abandoned,reversed]),league:{id:slug,slug,name:'National League South'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
 assert.deepEqual(out.fixtures.slice(0,2).map(row=>row.score),[[2,3],[0,0]]);
 assert.ok(out.fixtures.slice(0,2).every(row=>row.regularTimeVerified));
 assert.deepEqual(out.fixtures.slice(2),[abandoned,reversed]);
});

test('official December cup score evidence uses the 90-minute draws, not shootout tallies',async()=>{
 const kickoff='2026-12-15T20:00:00Z', now=Date.parse('2026-12-16T02:12:00Z');
 const groups=[
  ['ESP_CUP_copa-del-rey',[['Antequera CF','Villarreal'],['FC Cartagena','Sevilla']]],
  ['ITA_CUP_coppa-italia',[['Bologna','Palermo']]],
 ];
 for(const [slug,teams] of groups){
  const rows=teams.map(([home,away],i)=>({...fixture,id:'cup90-'+i,kickoff,home,away,score:null}));
  const wrong={...rows[0],id:'different-time',kickoff:'2026-12-15T20:30:00Z'};
  const input={...feed([...rows,wrong]),league:{id:slug,slug,name:slug,cup:true}};
  const output=await enrichRecentScores(input,async()=>new Response(null,{status:503}),now);
  assert.deepEqual(output.fixtures.slice(0,rows.length).map(row=>row.score),teams.map(()=>[1,1]));
  assert.ok(output.fixtures.slice(0,rows.length).every(row=>row.regularTimeVerified));
  assert.equal(output.fixtures.at(-1),wrong);
 }
});

test('Vianense–Mafra uses 0–0 at 90 minutes rather than the shootout score',async()=>{
 const slug='POR_CUP_taca-de-portugal';
 const row={...fixture,id:'por_cup_taca-de-portugal-2026-1-sc vianense-mafra',kickoff:'2026-12-16T14:00:00.000Z',home:'SC Vianense',away:'Mafra',score:null};
 const rematch={...row,id:'rematch',kickoff:'2026-12-17T14:00:00Z'};
 const input={...feed([row,rematch]),league:{id:slug,slug,name:'Taça de Portugal',cup:true}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),Date.parse('2026-12-16T19:00:00Z'));
 assert.deepEqual(out.fixtures[0].score,[0,0]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.match(out.fixtures[0].sourceUrl,/^https:\/\/www\.abola\.pt\//);
 assert.deepEqual(out.fixtures[1],rematch);
});

test('GVVV–Feyenoord club final is scoped to the exact verified cup fixture',async()=>{
 const slug='NED_CUP_knvb-beker';
 const row={...fixture,id:'ned_cup_knvb-beker-2026-1-gvvv-feyenoord rotterdam',kickoff:'2026-12-16T17:45:00Z',home:'GVVV',away:'Feyenoord Rotterdam',score:null};
 const rematch={...row,id:'other',kickoff:'2026-12-17T17:45:00Z'};
 const input={...feed([row,rematch]),league:{id:slug,slug,name:'KNVB Beker',cup:true}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),Date.parse('2026-12-16T22:20:00Z'));
 assert.deepEqual(out.fixtures[0].score,[0,3]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],rematch);
});

test('Ekstraklasa final applies to the rescheduled December match, not the original or reversed fixture',async()=>{
 const slug='POL_1_ekstraklasa';
 const row={...fixture,id:'pol_1_ekstraklasa-2026-4-jagiellonia-pogon szczecin',kickoff:'2026-12-16T19:00:00Z',home:'Jagiellonia',away:'Pogon Szczecin',score:null};
 const before={...row,kickoff:'2026-08-16T15:30:00Z'};
 const reversed={...row,home:row.away,away:row.home};
 const input={...feed([row,before,reversed]),league:{id:slug,slug,name:'Ekstraklasa'}};
 const out=await enrichRecentScores(input,async()=>new Response(null,{status:503}),Date.parse('2026-12-16T23:20:00Z'));
 assert.deepEqual(out.fixtures[0].score,[1,0]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.deepEqual(out.fixtures.slice(1),[before,reversed]);
});

test('NFF final clears pending status for the exact Kongsvinger–HamKam playoff only',()=>{
 const kickoff='2026-12-17T17:00:00Z';
 const row={id:'nor_1_eliteserien-2026-16-kongsvinger-hamkam',kickoff,home:'Kongsvinger',away:'HamKam',score:null,promotionPlayoff:true};
 const other={...row,id:'separate-leg',kickoff:'2026-12-20T17:00:00Z'};
 const input={...feed([row,other]),league:{id:'no',slug:'NOR_1_eliteserien',name:'Eliteserien'}};
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-17T19:10:00Z')),input);
 const after=applyOfficialScoreEvidence(input,Date.parse('2026-12-17T19:12:00Z'));
 assert.deepEqual(after.fixtures[0].score,[1,1]);
 assert.equal(after.fixtures[0].regularTimeVerified,true);
 assert.equal(after.fixtures[0].promotionPlayoff,true);
 assert.equal(after.fixtures[1],other);
 assert.equal(applyOfficialScoreEvidence({...input,fixtures:[{...row,id:'wrong-id'}]},Date.parse('2026-12-17T19:12:00Z')).fixtures[0].score,null);
});

test('Excelsior–NEC normal-time final clears pending only for the verified cup fixture',()=>{
 const slug='NED_CUP_knvb-beker';
 const row={...fixture,id:'ned_cup_knvb-beker-2026-1-excelsior 31-nec nijmegen',kickoff:'2026-12-17T17:45:00.000Z',home:"Excelsior '31",away:'NEC Nijmegen',score:null};
 const wrong={...row,id:'other',kickoff:'2026-12-18T17:45:00.000Z'};
 const input={...feed([row,wrong]),league:{id:slug,slug,name:'KNVB Beker',cup:true}};
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-17T20:11:52Z')),input);
 const out=applyOfficialScoreEvidence(input,Date.parse('2026-12-17T20:12:00Z'));
 assert.deepEqual(out.fixtures[0].score,[3,4]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.match(out.fixtures[0].sourceUrl,/event=401932627$/);
 assert.equal(out.fixtures[1],wrong);
 assert.equal(applyOfficialScoreEvidence({...input,fixtures:[{...row,id:'other'}]},Date.parse('2026-12-17T20:12:00Z')).fixtures[0].score,null);
});

test('December 17 cup evidence preserves regulation draws separately from extra time and penalties',()=>{
 const records=[
  ['ESP_CUP_copa-del-rey','cadiz-sporting gijon','18','Cádiz','Sporting Gijón',[1,1]],
  ['ESP_CUP_copa-del-rey','fc andorra-tenerife','18','FC Andorra','Tenerife',[1,1]],
  ['POR_CUP_taca-de-portugal','leiria-fc porto','19','Leiria','FC Porto',[0,2]],
 ];
 for(const [slug,teams,hour,home,away,score] of records){
  const row={...fixture,id:slug.toLowerCase()+'-2026-1-'+teams,kickoff:'2026-12-17T'+hour+':00:00.000Z',home,away,score:null};
  const rematch={...row,kickoff:'2026-12-18T'+hour+':00:00.000Z'};
  const input={...feed([row,rematch]),league:{id:slug,slug,name:slug,cup:true}};
  assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-17T21:11:14Z')),input);
  const out=applyOfficialScoreEvidence(input,Date.parse('2026-12-17T21:11:16Z'));
  assert.deepEqual(out.fixtures[0].score,score);
  assert.equal(out.fixtures[0].regularTimeVerified,true);
  assert.equal(out.fixtures[1],rematch);
 }
});

test('Wisla–Lech 90-minute draw applies only to the rescheduled December fixture',()=>{
 const slug='POL_1_ekstraklasa';
 const row={...fixture,id:'pol_1_ekstraklasa-2026-4-wisla plock-lech poznan',kickoff:'2026-12-17T19:00:00.000Z',home:'Wisla Plock',away:'Lech Poznan',score:null};
 const original={...row,kickoff:'2026-08-16T18:15:00Z'};
 const input={...feed([row,original]),league:{id:slug,slug,name:'Ekstraklasa'}};
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-17T20:30:00Z')),input);
 const out=applyOfficialScoreEvidence(input,Date.parse('2026-12-17T22:59:00Z'));
 assert.deepEqual(out.fixtures[0].score,[1,1]);
 assert.equal(out.fixtures[0].regularTimeVerified,true);
 assert.equal(out.fixtures[1],original);
});

test('official HNL final settles Istra–Osijek without changing another pairing or time',()=>{
 const match={...fixture,kickoff:'2026-12-18T17:00:00Z',home:'Istra 1961',away:'Osijek',score:null};
 const reverse={...match,id:'reverse',home:match.away,away:match.home};
 const later={...match,id:'later',kickoff:'2026-12-19T17:00:00Z'};
 const base={...feed([match,reverse,later]),league:{id:'hr',slug:'CRO_1_hnl',name:'HNL'}};
 const checked=Date.parse('2026-12-18T20:12:20Z');
 assert.equal(applyOfficialScoreEvidence(base,checked-1),base);
 const result=applyOfficialScoreEvidence(base,checked).fixtures;
 assert.deepEqual(result[0].score,[1,3]);
 assert.equal(result[0].regularTimeVerified,true);
 assert.deepEqual(result.slice(1),[reverse,later]);
});

test('French Cup results verified before shootouts remain separate from penalty tallies',()=>{
 const slug='FRA_CUP_coupe-de-france';
 const nimes={...fixture,id:'fra_cup_coupe-de-france-2026-1-nimes-cannes',kickoff:'2026-12-18T17:00:00Z',home:'Nimes',away:'Cannes',score:null};
 const reims={...nimes,id:'fra_cup_coupe-de-france-2026-1-reims-rouen',home:'Reims',away:'Rouen'};
 const wrongId={...reims,id:'other-provider-id'};
 const base={...feed([nimes,reims]),league:{id:slug.toLowerCase(),slug,name:'Fransa Kupası',cup:true}};
 const now=Date.parse('2026-12-18T22:12:05Z');
 assert.deepEqual(applyOfficialScoreEvidence(base,now).fixtures.map(f=>[f.score,f.regularTimeVerified]),[[[1,1],true],[[2,2],true]]);
 assert.equal(applyOfficialScoreEvidence({...base,fixtures:[wrongId]},now).fixtures[0],wrongId);
});

test('confirmed Viktoria–Waldhof 1–0 binds to the canonical match',()=>{
 const known={...fixture,id:'ger_3_3-liga-2026-18-viktoria koln-sv waldhof mannheim',kickoff:'2026-12-18T18:00:00Z',home:'Viktoria Köln',away:'SV Waldhof Mannheim',score:null};
 const base={...feed([known]),league:{id:'ger_3_3-liga',slug:'GER_3_3-liga',name:'3. Liga'}};
 const out=applyOfficialScoreEvidence(base,Date.parse('2026-12-19T00:10:10Z')).fixtures[0];
 assert.deepEqual(out.score,[1,0]);
 assert.equal(out.regularTimeVerified,true);
});

test('NPL official Avro–Warrington final is found by the production fixture ID',()=>{
 const row={...fixture,id:'eng_7_northern-premier-league-2026-24-avro-warrington rylands',kickoff:'2026-12-18T19:45:00Z',home:'Avro',away:'Warrington Rylands',score:null};
 const base={...feed([row]),league:{id:'eng_7_northern-premier-league',slug:'ENG_7_northern-premier-league',name:'Northern Premier League'}};
 const now=Date.parse('2026-12-19T00:12:10Z');
 assert.equal(applyOfficialScoreEvidence(base,now-1),base);
 const settled=applyOfficialScoreEvidence(base,now).fixtures[0];
 assert.deepEqual(settled.score,[1,1]);
 assert.equal(settled.regularTimeVerified,true);
});

test('Cymru Premier verified finals bind to the exact seven round-20 fixtures',()=>{
 const pairs=[
 ['Airbus','Llandudno','airbus-llandudno',[2,0]],['Ammanford','Barry','ammanford-barry',[0,2]],
 ['Briton Ferry','Caernarfon','briton ferry-caernarfon',[2,1]],
 ['Cardiff Metropolitan','Connahs Q.','cardiff metropolitan-connahs q',[2,3]],
 ['Colwyn Bay','TNS','colwyn bay-tns',[0,4]],['Flint','Trefelin','flint-trefelin',[3,1]],
 ['Penybont','Holywell','penybont-holywell',[3,2]],
 ];
 const items=pairs.map(([home,away,id])=>({...fixture,id:'wal_1_cymru-premier-2026-20-'+id,home,away,kickoff:'2026-12-18T19:45:00Z',score:null}));
 const later={...items[0],kickoff:'2026-12-19T19:45:00Z'};
 const base={...feed([...items,later]),league:{id:'wal_1_cymru-premier',slug:'WAL_1_cymru-premier',name:'Cymru Premier'}};
 const now=Date.parse('2026-12-19T02:11:40Z');
 assert.equal(applyOfficialScoreEvidence(base,now-1),base);
 const result=applyOfficialScoreEvidence(base,now).fixtures;
 assert.deepEqual(result.slice(0,7).map(f=>f.score),pairs.map(x=>x[3]));
 assert.ok(result.slice(0,7).every(f=>f.regularTimeVerified));
 assert.equal(result[7],later);
});

test('J1 first-half scores after UTC midnight use the previous Eastern provider day',async()=>{
 const row={...chiba,away:'Cerezo Osaka',kickoff:'2026-12-19T04:00:00Z'};
 const start={...feed([row]),league:{id:'jp',slug:'JPN_1_j1-league',name:'J1 League'}};
 const score=event('STATUS_FIRST_HALF','in',false,1,['1','0']);
 score.date=row.kickoff;
 score.competitions[0].status.displayClock="9'";
 score.competitions[0].status.clock=540;
 score.competitions[0].competitors.find(t=>t.homeAway==='home').team.displayName=row.home;
 score.competitions[0].competitors.find(t=>t.homeAway==='away').team.displayName=row.away;
 let queried=[];
 const result=await enrichRecentScores(start,async u=>{
  queried.push(String(u));
  return Response.json({events:String(u).includes('dates=20261218&')?[score]:[]});
 },Date.parse('2026-12-19T04:12:00Z'));
 assert.deepEqual(queried,['https://site.api.espn.com/apis/site/v2/sports/soccer/jpn.1/scoreboard?dates=20261218&limit=250']);
 assert.deepEqual(result.fixtures[0].live.score,[1,0]);
 assert.equal(result.fixtures[0].score,null);
});

test('Eredivisie reconciles ESPN AZ Alkmaar with AZ without weakening fixture matching',async()=>{
 const kickoff='2026-12-19T15:30:00Z',now=Date.parse('2026-12-19T18:11:00Z');
 const exact={...fixture,kickoff,home:'Excelsior Rotterdam',away:'AZ'};
 const reserve={...exact,id:'reserve',away:'Jong AZ'};
 const reversed={...exact,id:'reversed',home:'AZ',away:'Excelsior Rotterdam'};
 const later={...exact,id:'later',kickoff:'2026-12-19T16:00:00Z'};
 const result={...event('STATUS_FULL_TIME','post',true,2,['1','3']),id:'401875511',date:kickoff};
 for(const side of result.competitions[0].competitors) side.team.displayName=side.homeAway==='home'?'Excelsior':'AZ Alkmaar';
 const request=async input=>{assert.match(String(input),/ned\.1\/scoreboard\?dates=20261219&limit=250$/);return Response.json({events:[result]});};
 const input={...feed([exact,reserve,reversed,later]),league:{id:'ned',slug:'NED_1_eredivisie',name:'Eredivisie'}};
 const {fixtures}=await enrichRecentScores(input,request,now);
 assert.deepEqual(fixtures.map(f=>f.score),[[1,3],null,null,null]);
 assert.equal(fixtures[0].id,exact.id);
 assert.equal(fixtures[0].regularTimeVerified,true);
});

test('Swiss round 18 finals attach only to the verified fixture IDs',async()=>{
 const rows=[
  ['vaduz-lugano','Vaduz','Lugano','13:00',[2,2]],
  ['servette-young boys','Servette','Young Boys','15:30',[1,2]],
  ['thun-sion','Thun','Sion','15:30',[0,1]],
 ];
 const fixtures=rows.map(([id,home,away,k])=>({...fixture,id:'sui_1_super-league-2026-18-'+id,home,away,kickoff:'2026-12-20T'+k+':00.000Z',score:null}));
 const input={...feed(fixtures),league:{id:'sui_1_super-league',slug:'SUI_1_super-league',name:'Swiss Super League'}};
 const offline=async()=>new Response('',{status:503});
 const now=Date.parse('2026-12-20T23:30:00Z');
 const fixed=await enrichRecentScores(input,offline,now);
 assert.deepEqual(fixed.fixtures.map(x=>[x.score,x.regularTimeVerified]),rows.map(x=>[x[4],true]));
 const wrong={...input,fixtures:[{...fixtures[0],id:'wrong'}]};
 assert.equal(applyOfficialScoreEvidence(wrong,now),wrong);
 assert.equal(applyOfficialScoreEvidence(input,Date.parse('2026-12-20T21:00:00Z')),input);
});

test('Liga Portugal finals reconcile ESPN provider spellings with the exact fixture',async()=>{
 const rows=[
  ['401885361','15:30','CD Nacional','Moreirense FC','C.D. Nacional','Moreirense'],
  ['401885365','18:00','Estrela Amadora','Marítimo M.','Estrela','Maritimo'],
 ];
 const fixtures=rows.map(([id,time,home,away])=>({...fixture,id,kickoff:'2026-12-20T'+time+':00Z',home,away}));
 const input={...feed([...fixtures,
  {...fixtures[0],id:'reversed',home:fixtures[0].away,away:fixtures[0].home},
  {...fixtures[1],id:'reserve',away:'Marítimo B'},
  {...fixtures[1],id:'next-day',kickoff:'2026-12-21T00:00:00Z'},
 ]),league:{id:'pt',slug:'POR_1_primeira-liga',name:'Portekiz Ligi'}};
 const events=rows.map(([id,time,,,home,away])=>{
  const e={...event('STATUS_FULL_TIME','post',true,2,['1','1']),id,date:'2026-12-20T'+time+':00Z'};
  for(const side of e.competitions[0].competitors)side.team.displayName=side.homeAway==='home'?home:away;
  return e;
 });
 const requests=[];
 const out=await enrichRecentScores(input,async url=>{
  requests.push(String(url));
  return Response.json({events:String(url).includes('dates=20261220&')?events:[]});
 },Date.parse('2026-12-21T00:10:00Z'));
 assert.deepEqual(out.fixtures.map(f=>f.score),[[1,1],[1,1],null,null,null]);
 assert.ok(out.fixtures.slice(0,2).every(f=>f.regularTimeVerified));
 assert.deepEqual(requests.map(url=>new URL(url).searchParams.get('dates')),['20261220','20261221']);
});

test('CFA scores match exact abbreviated feed names with separate official detail confirmation',async()=>{
 const start='2026-12-21T17:00:00.000Z';
 const cases=[
  ['Krasava','Omonia Aradippou','KRASAVA Ε.Ν.Y.','ΟΜΟΝΟΙΑ ΑΡΑΔΙΠΠΟΥ','68153909',[1,0]],
  ['Ol. Nicosia','Pafos','ΟΛΥΜΠΙΑΚΟΣ ΛΕΥΚΩΣΙΑΣ','ΠΑΦΟΣ F.C.','68153907',[1,1]],
 ];
 const fixtures=cases.map(([home,away,,,id])=>({...fixture,id,home,away,kickoff:start}));
 const html='<h5 class="fixures-game-date">21-Δεκεμβρίου-2026</h5>'+cases.map(([, ,h,a,id,score])=>`<tr class="fixures-game-table"><td>${h}</td><td>logo</td><td>${score.join('-')}</td><td>logo</td><td>${a}</td><td>venue</td><td><a href="/Gr/game_details/68153713/${id}">Περισσότερα</a></td></tr>`).join('');
 const input={...feed(fixtures),league:{id:'cy',slug:'CYP_1_first-division',name:'Cyprus League'}};
 const result=await enrichRecentScores(input,async url=>{
  if(String(url).includes('/Gr/fixtures/'))return new Response(html);
  const [, ,h,a,,score]=cases.find(c=>String(url).endsWith(c[4]));
  return new Response(`<h2 class="fpHeader1"><span>${h} - ${a}</span></h2><div style="font-size:30px;">${score[0]}</div><div style="font-size:30px;">${score[1]}</div>Αρχικές Ενδεκάδες`);
 },Date.parse('2026-12-21T20:10Z'));
 assert.deepEqual(result.fixtures.map(f=>f.score),cases.map(c=>c[5]));
});

test('four confirmed 21 December results attach only to matching IDs and kickoffs after observation',async()=>{
 const evidence=JSON.parse((await import('node:fs')).readFileSync('app/data/official-score-evidence.json','utf8'))
  .filter(x=>x.kickoff.startsWith('2026-12-21')&&['CYP_1_first-division','TUR_2_first-league','ROU_1_liga-1'].includes(x.league)&&x.fixtureId!=='tff-318278');
 assert.equal(evidence.length,4);
 for(const r of evidence){
  const target={...fixture,id:r.fixtureId,home:r.home,away:r.away,kickoff:r.kickoff};
  const wrongKickoff={...target,kickoff:'2026-12-22T18:30:00.000Z'};
  const input={...feed([target,wrongKickoff]),league:{id:'scope',slug:r.league,name:'Scope'}};
  const unavailable=async()=>new Response('',{status:503});
  const observed=Date.parse(r.checkedAt);
  const early=await enrichRecentScores(input,unavailable,observed-1);
  assert.equal(early.fixtures[0].score,null);
  const later=await enrichRecentScores(input,unavailable,observed);
  assert.deepEqual(later.fixtures[0].score,r.score);
  assert.equal(later.fixtures[0].regularTimeVerified,true);
  assert.equal(later.fixtures[1].score,null);
 }
});

test('HamKam promotion playoff final binds only to the 21 December home leg',()=>{
 const kickoff='2026-12-21T17:00:00.000Z';
 const row={...fixture,id:'nor_1_eliteserien-2026-32-hamkam-kongsvinger',home:'HamKam',away:'Kongsvinger',kickoff};
 const reverse={...row,id:'reverse-leg',home:'Kongsvinger',away:'HamKam',kickoff:'2026-12-17T17:00:00.000Z'};
 const other={...row,id:'other-match',kickoff:'2026-12-22T17:00:00.000Z'};
 const base={...feed([row,reverse,other]),league:{id:'nor_1_eliteserien',slug:'NOR_1_eliteserien',name:'Eliteserien'}};
 const now=Date.parse('2026-12-21T22:13:00Z');
 assert.equal(applyOfficialScoreEvidence(base,now-1),base);
 const [final,...untouched]=applyOfficialScoreEvidence(base,now).fixtures;
 assert.deepEqual(final.score,[1,0]);
 assert.equal(final.regularTimeVerified,true);
 assert.deepEqual(untouched,[reverse,other]);
 let verified={...row,score:[0,0],regularTimeVerified:true};
 assert.equal(applyOfficialScoreEvidence({...base,fixtures:[verified]},now).fixtures[0],verified);
});

test('Cymru replay Caernarfon–Haverfordwest final 0–0 applies only to the rescheduled match',()=>{
 const row={...fixture,id:'wal_1_cymru-premier-2026-19-caernarfon-haverfordwest',kickoff:'2026-12-22T19:45:00.000Z',home:'Caernarfon',away:'Haverfordwest',score:null};
 const abandoned={...row,kickoff:'2026-12-05T17:15:00.000Z'};
 const base={...feed([row,abandoned]),league:{id:'wal_1_cymru-premier',slug:'WAL_1_cymru-premier',name:'Cymru Premier'}};
 const checked=Date.parse('2026-12-22T22:13:00Z');
 assert.equal(applyOfficialScoreEvidence(base,checked-1),base);
 const result=applyOfficialScoreEvidence(base,checked).fixtures;
 assert.deepEqual(result[0].score,[0,0]);
 assert.equal(result[0].regularTimeVerified,true);
 assert.equal(result[1],abandoned);
 const other={...row,id:'different-match-id'};
 assert.equal(applyOfficialScoreEvidence({...base,fixtures:[other]},checked).fixtures[0],other);
});
