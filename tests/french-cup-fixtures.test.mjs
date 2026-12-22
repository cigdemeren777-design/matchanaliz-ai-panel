import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {leagues} from './app/analysis/league-catalog';
 export {readSearchLeague} from './lib/league-fixtures';
 export {enrichRecentScores} from './lib/fixture-live';
`},bundle:true,platform:'node',format:'esm',write:false});
const {leagues,readSearchLeague,enrichRecentScores}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league=leagues.find(x=>x.slug==='FRA_CUP_coupe-de-france');
const now=Date.parse('2026-12-18T18:15Z');
const make=(id,date,home,away,name,score)=>({id,date,competitions:[{
 status:{period:name==='STATUS_FINAL_PEN'?5:name==='STATUS_FULL_TIME'?2:0,type:{name,state:name==='STATUS_SCHEDULED'?'pre':'post',completed:name!=='STATUS_SCHEDULED'}},
 competitors:[{homeAway:'home',team:{displayName:home,id:id+'1'},score:score?.[0]},
  {homeAway:'away',team:{displayName:away,id:id+'2'},score:score?.[1]}]
}]});
test('Coupe de France fallback discovers actual cup occurrences without enabling model or shootout totals',async()=>{
 assert.equal(league.cup,true);
 assert.match(league.forecastUnsupported,/tahmin modeli henüz doğrulanmadı/);
 const fixtures=[
  make('100001','2026-12-18T17:00Z','Nice','Toulouse','STATUS_FULL_TIME',['2','1']),
  make('100002','2026-12-18T17:00Z','Nimes','Cannes','STATUS_FINAL_PEN',['1','1']),
  make('100003','2026-12-18T19:45Z','Versailles','Nantes','STATUS_SCHEDULED')
 ];
 const urls=[];
 const request=async input=>{const url=String(input); urls.push(url);return url.includes('fra.coupe_de_france/scoreboard')?Response.json({events:fixtures}):new Response('',{status:404});};
 const feed=await readSearchLeague(league,2026,request,now);
 assert.deepEqual(feed.fixtures.map(x=>[x.home,x.away,x.score]),[['Nice','Toulouse',null],['Nimes','Cannes',null],['Versailles','Nantes',null]]);
 assert.ok(urls.some(x=>x.includes('fra.coupe_de_france/scoreboard?dates=20261217-')));
 const live=await enrichRecentScores(feed,request,Date.parse('2026-12-18T19:10Z'));
 assert.deepEqual(live.fixtures.map(x=>x.score),[[2,1],null,null]);
 assert.equal(live.fixtures[0].regularTimeVerified,true);
});
