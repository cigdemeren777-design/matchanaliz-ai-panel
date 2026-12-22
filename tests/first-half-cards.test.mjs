import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:new URL('../',import.meta.url).pathname,contents:'export * from "./app/analysis/count-history.ts";export * from "./app/analysis/count-model.ts";export * from "./app/analysis/champions-league-cards.ts";'},bundle:true,platform:'node',format:'esm',write:false});
const {firstHalfCards,countHistorySample,countMatchTotal,estimateCountTotals,recentFirstHalfCards,championsLeagueCardHistory}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const card=(id,type,period,team)=>({play:{id,type:{type},period:{number:period},team:{id:team}}});
const markers=[{text:'First Half begins.'},{text:'Second Half begins.'}];
test('first-half card source coverage counts eligible recent matches, including real zeros',()=>{
 const cutoff=Date.parse('2026-11-20T19:00:00Z');
 const recent=Array.from({length:9},(_,i)=>({id:String(i),kickoff:new Date(cutoff-(i+1)*86_400_000).toISOString(),
   stats:i<4?null:{cardsFirstHalf:0}}));
 const olderCoverage={teams:[recent.slice(4).map(x=>x.stats),recent.slice(4).map(x=>x.stats)],recent:[recent,recent]};
 assert.equal(countHistorySample(olderCoverage,'cardsFirstHalf',cutoff),1);
 const complete={recent:[recent.slice(4),recent.slice(4)]};
 assert.equal(countHistorySample(complete,'cardsFirstHalf',cutoff),5);
});
test('first-half cards include stoppage time by period, reconcile totals and deduplicate',()=>{
 const early=card('11','yellow-card',1,'a');early.play.clock={displayValue:'45+3'};
 const late=card('12','yellow-card',2,'b');
 assert.equal(firstHalfCards({commentary:[...markers,early,late,early]},[1,1],[0,0],['a','b']),1);
 assert.equal(firstHalfCards({commentary:markers},[0,0],[0,0],['a','b']),0);
 assert.equal(firstHalfCards({commentary:[...markers,early]},[1,1],[0,0],['a','b']),null);
 assert.equal(firstHalfCards({commentary:[early]},[1,0],[0,0],['a','b']),null);
 assert.equal(firstHalfCards({commentary:[...markers,card('13','yellow-red-card',1,'a')]},[1,0],[1,0],['a','b']),null);
 assert.equal(countMatchTotal({cardsFirstHalf:0},'cardsFirstHalf'),0);
 assert.equal(countMatchTotal({},'cardsFirstHalf'),null);
});
test('1.5 line means at least two first-half cards and complements sum to one',()=>{
 const result=estimateCountTotals([0,1,2,1,0],[1,2,1,2,1],1.5);
 assert.ok(result.over>0&&result.over<1);
 assert.ok(Math.abs(result.over-(1-Math.exp(-result.lambda)*(1+result.lambda)))<1e-12);
});
test('exact last five preserves missing records instead of replacing them with older matches',()=>{
 const cutoff=Date.parse('2026-11-14T18:00Z');
 const rows=Array.from({length:7},(_,i)=>({id:String(i),kickoff:new Date(cutoff-(i+1)*86400000).toISOString(),home:'A',away:'B',stats:i===1?null:{cardsFirstHalf:i===0?0:2}}));
 const result=recentFirstHalfCards([...rows].reverse(),cutoff);
 assert.deepEqual(result.map(row=>row.id),['0','1','2','3','4']);
 assert.deepEqual(result.map(row=>row.total),[0,null,2,2,2]);
 assert.equal(result.filter(row=>row.total!==null).length,4);
 const future={...rows[0],id:'future',kickoff:new Date(cutoff+86400000).toISOString()};
 assert.deepEqual(recentFirstHalfCards([future,...rows,rows[0]],cutoff),result);
});

const fixture={id:'target',home:'Galatasaray',away:'Aston Villa',kickoff:'2026-11-24T17:45:00Z',championsLeaguePhase:true};
const stuttgart={id:'stuttgart',home:'Galatasaray',away:'VfB Stuttgart',kickoff:'2026-11-03T17:45:00Z',score:[2,0],
 championsLeaguePhase:true,regularTimeVerified:true};
const barcelona={id:'barcelona',home:'Galatasaray',away:'Barcelona',kickoff:'2026-10-13T19:00:00Z',score:[1,4],
 championsLeaguePhase:true,regularTimeVerified:true};
const cutoff=Date.parse(fixture.kickoff);
const source=(fixtures,league='UEFA_1_champions-league')=>({fixture,feed:{league:{slug:league},fixtures}});

test('phase evidence needs unique verified regulation scores and exact teams and time before the cutoff',()=>{
 const records=championsLeagueCardHistory(source([barcelona,stuttgart]),cutoff);
 assert.deepEqual(records.map(row=>[row.id,row.firstHalf,row.total]),[['stuttgart',[1,3],4],['barcelona',[0,0],0]]);
 assert.ok(records.every(({sources})=>new URL(sources[0]).hostname!==new URL(sources[1]).hostname));
 assert.deepEqual(championsLeagueCardHistory(source([stuttgart,stuttgart]),cutoff),[]);
 assert.deepEqual(championsLeagueCardHistory(source([stuttgart],'UEFA_1_womens-champions-league'),cutoff),[]);
 assert.deepEqual(championsLeagueCardHistory(source([stuttgart]),Date.parse(stuttgart.kickoff)+60_000),[]);
 for (const wrong of [{score:[0,2]},{regularTimeVerified:false},{championsLeaguePhase:false},
   {kickoff:'2026-11-03T18:45:00Z'},{home:'VfB Stuttgart',away:'Galatasaray'},{home:'Galatasaray (Kadın)'}]) {
  assert.deepEqual(championsLeagueCardHistory(source([{...stuttgart,...wrong}]),cutoff),[]);
 }
});

test('phase evidence fills an exact recent row, preserves zeros and refuses provider disagreements',()=>{
 const records=championsLeagueCardHistory(source([barcelona,stuttgart]),cutoff);
 const existing=[{...stuttgart,stats:null},{...barcelona,stats:{yellow:[2,0],red:[0,0]}}];
 const replay=recentFirstHalfCards(existing,cutoff,records);
 assert.deepEqual(replay.map(row=>row.total),[4,0]);
 assert.equal(replay[0].phaseEvidence,records[0]);
 assert.equal(replay[1].phaseEvidence,records[1]);
 assert.equal(recentFirstHalfCards([{...existing[0],kickoff:'2026-11-03T18:45:00Z'}],cutoff,records)[0].total,null);
 for (const stats of [{yellow:[3,4]},{red:[1,0]},{cardsFirstHalf:2},{cardsFirstHalfDetails:{reason:'extra-time'}}]) {
  const [row]=recentFirstHalfCards([{...existing[0],stats}],cutoff,records);
  assert.equal(row.total,null);
  assert.equal(row.phaseConflict,true);
 }
});

test('UEFA report fallback supplies all five count and shot fields for the nine Matchday 5 fixtures',async()=>{
 const {readFileSync}=await import('node:fs');
 const reports=JSON.parse(readFileSync(new URL('../app/analysis/champions-league-match-stats.json',import.meta.url),'utf8'));
 const {outputFiles}=await build({stdin:{resolveDir:new URL('../',import.meta.url).pathname,contents:`
  export {attachChampionsLeagueStats} from "./app/analysis/champions-league-match-stats";
  export {championsLeagueCountHistory} from "./app/analysis/league-count-history";
  export {teamShotReferences} from "./app/analysis/team-shot-model";
 `},bundle:true,platform:'node',format:'esm',write:false});
 const {attachChampionsLeagueStats,championsLeagueCountHistory,teamShotReferences}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
 const history=Object.entries(reports).map(([id,report])=>{
  const [,home,away]=id.split('|');
  const fixture={id,home,away,kickoff:report.kickoff,score:report.score,championsLeaguePhase:true,regularTimeVerified:true};
  for(const wrong of [
    {...fixture,home:away,away:home},
    {...fixture,score:[99,0]},
    {...fixture,kickoff:new Date(Date.parse(fixture.kickoff)+60000).toISOString()},
    {...fixture,counts:{home_corners:'99'}},
    {...fixture,regularTimeVerified:false},
  ])assert.equal(attachChampionsLeagueStats(wrong),wrong);
  const enriched=attachChampionsLeagueStats(fixture);
  assert.deepEqual(enriched.shots,report.shots);
  assert.equal(enriched.statisticsSourceUrl,report.source);
  return enriched;
 });
 const pairs=[['Sabah','Barcelona'],['Slavia Praha','Villarreal'],['Atleti','Viking'],['Club Brugge','Liverpool'],
  ['Inter','Stuttgart'],['Shakhtar','Fenerbahçe'],['Lille','Bayern München'],['Paris','Roma'],['Sporting CP','Man Utd']];
 const now=Date.parse('2026-11-25T13:30Z');
 for(const [home,away] of pairs){
  const candidate={fixture:{id:'target',home,away,kickoff:'2026-11-25T20:00Z',championsLeaguePhase:true},
   feed:{league:{slug:'UEFA_1_champions-league',name:'Şampiyonlar Ligi',cup:true},source:{url:'https://www.uefa.com/'},fixtures:history}};
  const fallback=championsLeagueCountHistory(candidate,now);
  const historical=championsLeagueCardHistory(candidate,now);
  for(const rows of fallback.teams)for(const kind of ['cards','corners','cornersFirstHalf'])
   assert.ok(rows.filter(row=>countMatchTotal(row,kind)!==null).length>=2,home+' '+away+' '+kind);
  for(const rows of fallback.recent)
   assert.ok(recentFirstHalfCards(rows,now,historical).filter(row=>row.total!==null).length>=2,home+' '+away+' first-half cards');
  assert.ok(teamShotReferences(candidate,now,fallback).every(row=>row?.total>=2),home+' '+away+' shots');
 }
});
