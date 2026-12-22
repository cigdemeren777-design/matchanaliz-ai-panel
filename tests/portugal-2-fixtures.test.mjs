import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
 export {leagues} from './app/analysis/league-catalog';
 export {readSearchLeague} from './lib/league-fixtures';
 export {parsePortugal2Calendar,portugal2Calendar} from './lib/liga-portugal-2';
`},bundle:true,platform:'node',format:'esm',write:false});
const {leagues,readSearchLeague,parsePortugal2Calendar,portugal2Calendar}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const league=leagues.find(x=>x.slug==='POR_2_liga-portugal-2');
const event=(stamp="20261218T201500Z",url="20262027/ligaportugalmeusuper/15/1",status="")=>[
 "BEGIN:VEVENT", "DESCRIPTION:Fixture, round 15", " continuation", "SUMMARY:Académica - AFS",
 "URL:https://www.ligaportugal.pt/match/"+url, "DTSTART:"+stamp, status, "END:VEVENT"
].join("\r\n");
const cal=(...events)=>["BEGIN:VCALENDAR",...events,"END:VCALENDAR",""].join("\r\n");
test("official schedule is read without forecasting or inventing scores",async()=>{
 assert.match(league.forecastUnsupported,/tahmin modeli henüz doğrulanmadı/);
 let calls=0;
 const feed=await readSearchLeague(league,2026,async url=>{assert.equal(url,portugal2Calendar);calls++;return new Response(cal(event(),event()));},Date.parse("2026-12-18T20:11Z"));
 assert.equal(calls,1);
 assert.equal(feed.fixtures.length,1);
 assert.deepEqual(feed.fixtures[0],{id:"lp2-20262027-15-1",kickoff:"2026-12-18T20:15:00.000Z",home:"Académica",away:"AFS",score:null,sourceUrl:"https://www.ligaportugal.pt/match/20262027/ligaportugalmeusuper/15/1"});
});
test("rejects conflicting match IDs, canceled events, malformed UTC and wrong competition",()=>{
 assert.deepEqual(parsePortugal2Calendar(cal(event(),event("20261219T110000Z")),2026),[]);
 assert.deepEqual(parsePortugal2Calendar(cal(event("20261218T201500Z",undefined,"STATUS:CANCELLED"),event("20260230T201500Z"),event("20261218T201500"),event(undefined,"20262027/ligaportugalbetclic/15/1")),2026),[]);
 assert.deepEqual(parsePortugal2Calendar(cal(event()),2025),[]);
});
test("verified 0–0 is retained during a calendar failure without inventing other rows",async()=>{
 const request=async()=>new Response(null,{status:503});
 const checked=Date.parse("2026-12-19T00:10:10Z");
 await assert.rejects(readSearchLeague(league,2026,request,checked-1));
 const feed=await readSearchLeague(league,2026,request,checked);
 assert.equal(feed.fixtures.length,1);
 assert.deepEqual(feed.fixtures[0].score,[0,0]);
 assert.equal(feed.fixtures[0].regularTimeVerified,true);
 assert.match(feed.source.name,/takvim alınamadı/);
 const remaining=await readSearchLeague(league,2026,request,checked+7*86400000);
 assert.deepEqual(remaining.fixtures.map(f=>f.id),["lp2-20262027-15-5"]);
 await assert.rejects(readSearchLeague(league,2026,request,checked+12*86400000));
});

test("Porto B final is verified against the exact fixture, including calendar outage",async()=>{
 const checked=Date.parse("2026-12-22T20:13:00Z");
 const fixture=event("20261222T180000Z","20262027/ligaportugalmeusuper/15/5").replace("Académica - AFS","FC Porto B - Sporting CP B");
 for(const request of [async()=>new Response(cal(fixture)),async()=>new Response(null,{status:503})]){
  const feed=await readSearchLeague(league,2026,request,checked);
  const row=feed.fixtures.find(f=>f.id==="lp2-20262027-15-5");
  assert.ok(row);assert.deepEqual(row.score,[1,2]);assert.equal(row.regularTimeVerified,true);
 }
 const shifted=await readSearchLeague(league,2026,async()=>new Response(cal(fixture.replace("20261222T180000Z","20261222T190000Z"))),checked);
 assert.equal(shifted.fixtures.find(f=>f.id==="lp2-20262027-15-5").score,null);
});
