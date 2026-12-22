import assert from "node:assert/strict";
import test from "node:test";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {build} from "esbuild";

const {outputFiles} = await build({
  stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
    export * from './lib/integrity-market-pilot';
    export * from './app/analysis/integrity-market-pilot';
    export * from './lib/source-context';
    export { GET, POST } from './app/api/integrity-market-pilot/route';`},
  bundle:true,platform:"node",format:"esm",write:false,
});
const api=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const fixture=api.pilotFixtures.find(row=>row.id==="DAILY-0164");
const superLigFixture=api.pilotFixtures.find(row=>row.id==="DAILY-0272");
const now=fixture.kickoff-65*60_000;
const paramsFor=row=>new URLSearchParams({league:row.slug,home:row.home,away:row.away,kickoff:new Date(row.kickoff).toISOString()});
const market=(key,ids,prices)=>({key,statusVerified:true,outcomes:ids.map((marketId,i)=>({marketId,odd:prices[i]}))});
const eventId="401888888";

test("the pilot accepts only the published fixture, including competition, time and orientation",()=>{
 const params=paramsFor(fixture);
 assert.deepEqual(api.pilotFixture(params),fixture);
 params.set("kickoff",new Date(fixture.kickoff+60_000).toISOString());
 assert.equal(api.pilotFixture(params),null);
 params.set("kickoff",new Date(fixture.kickoff).toISOString());
 params.set("away",fixture.home);params.set("home",fixture.away);
 assert.equal(api.pilotFixture(params),null);
});

test("Süper Lig eligibility comes from the locked archive and binds the exact fixture",()=>{
 const params=paramsFor(superLigFixture);
 assert.equal(superLigFixture.slug,"TUR_1_super-lig");
 assert.deepEqual(api.pilotFixture(params),superLigFixture);
 for(const [field,value] of [["league","ENG_1_premier-league"],["home","Başakşehir"],["away","Çorum"],
   ["kickoff","2026-11-28T17:00:00Z"]]){
   const wrong=new URLSearchParams(params);
   wrong.set(field,value);
   assert.equal(api.pilotFixture(wrong),null);
 }
 assert.equal(api.pilotFixture(new URLSearchParams({league:superLigFixture.slug,home:"Istanbul Basaksehir",
   away:"Corum",kickoff:"2026-11-23T17:00:00Z"})),null);
});

test("Iddaa quote sets are complete, fresh, open and attached to the exact pre-match event",()=>{
 const match=market("1:1::0",["home","draw","away"],[2.05,3.25,3.4]);
 const goals=market("2:101:2.5:1",["over-2.5","under-2.5"],[1.9,1.95]);
 const snapshot={status:"ready",mode:"prematch",fetchedAt:now-5000,eventId:14,
   event:{id:14,home:fixture.home,away:fixture.away,kickoff:new Date(fixture.kickoff).toISOString()},markets:[match,goals]};
 assert.deepEqual(api.iddaaPilotQuotes(fixture,snapshot,now).quotes.map(row=>row.market),["1x2","goals-2.5"]);
 assert.equal(api.iddaaPilotQuotes(fixture,{...snapshot,fetchedAt:now-60_001},now).quotes.length,0);
 assert.equal(api.iddaaPilotQuotes(fixture,{...snapshot,mode:"live"},now).quotes.length,0);
 assert.equal(api.iddaaPilotQuotes(fixture,{...snapshot,markets:[{...match,statusVerified:false}]},now).quotes.length,0);
 assert.equal(api.iddaaPilotQuotes(fixture,{...snapshot,markets:[match,{...match,outcomes:match.outcomes.slice(0,2).map(item=>({...item,odd:2.9}))}]},now).quotes.length,0);
});

test("ESPN counts as a second operator only with an identified DraftKings quote and exact teams",()=>{
 const competition={date:new Date(fixture.kickoff).toISOString(),status:{type:{name:"STATUS_SCHEDULED"}},
   competitors:[{homeAway:"home",team:{id:"123",displayName:fixture.home}},{homeAway:"away",team:{id:"456",displayName:fixture.away}}]};
 const event={id:eventId,date:competition.date,competitions:[competition]};
 const odds={provider:{name:"DraftKings"},homeTeamOdds:{moneyLine:110},drawOdds:{moneyLine:215},awayTeamOdds:{moneyLine:280}};
 const summary={header:{id:eventId,competitions:[competition]},pickcenter:[odds]};
 assert.equal(api.draftKingsPilotQuotes(fixture,event,summary,now-1000,now).quotes[0].provider,"draftkings");
 assert.equal(api.draftKingsPilotQuotes(fixture,event,{...summary,pickcenter:[{...odds,provider:{name:"ESPN"}}]},now-1000,now).quotes.length,0);
 const reused=structuredClone(summary);reused.header.competitions[0].competitors[0].team.id="777";
 assert.equal(api.draftKingsPilotQuotes(fixture,event,reused,now-1000,now).quotes.length,0);
 const live=structuredClone(event);live.competitions[0].status.type.name="STATUS_IN_PROGRESS";
 assert.equal(api.draftKingsPilotQuotes(fixture,live,summary,now-1000,now).quotes.length,0);
 assert.equal(api.draftKingsPilotQuotes(fixture,event,{...summary,pickcenter:[{...odds,drawOdds:undefined}]},now-1000,now).quotes.length,0);
 assert.equal(api.draftKingsPilotQuotes(fixture,event,summary,NaN,now).quotes.length,0);
});

test("shadow comparison requires two timely operators before both fixed checkpoints",()=>{
 const quote=(provider,mins,odds,eventId="original")=>({provider,market:"1x2",eventId,observedAt:fixture.kickoff-mins*60_000,odds});
 const snapshots=[
   quote("iddaa",91,[2.4,3.4,3.8]),quote("draftkings",91,[2.41,3.41,3.81]),
   quote("iddaa",61,[2.05,3.5,4.7]),quote("draftkings",61,[2.06,3.51,4.71]),
 ];
 const delta=api.shadowMovement(snapshots,fixture.kickoff);
 assert.ok(delta[0].iddaaDelta>0 && delta[0].draftkingsDelta>0);
 assert.equal(api.shadowMovement(snapshots.slice(0,3),fixture.kickoff),null);
 assert.equal(api.shadowMovement([...snapshots.slice(0,3),quote("draftkings",59,[2,4,5])],fixture.kickoff),null);
 assert.equal(api.shadowMovement([...snapshots.slice(0,3),quote("draftkings",61,[2,4,5],"changed")],fixture.kickoff),null);
});

test("the migration supports bounded durable samples and an idempotent slot claim",async t=>{
 const sql=new DatabaseSync(":memory:");
 sql.exec(readFileSync(new URL("../drizzle/0004_damp_shiver_man.sql",import.meta.url),"utf8"));
 const db={prepare(query){const statement=sql.prepare(query);return {bind(...args){return {
   run:async()=>({meta:{changes:statement.run(...args).changes}}),
   all:async()=>({results:statement.all(...args)}),
 };}};}};
 t.mock.method(Date,"now",()=>now);
 let reads=0;
 const reader=provider=>async()=>{reads++;return {status:"recorded",quotes:[{provider,market:"1x2",eventId,
   observedAt:now-1000,odds:[2.1,3.1,4.1]}]};};
 const sources={iddaa:reader("iddaa"),draftkings:reader("draftkings")};
 try{
   await Promise.all([api.capturePilotSlot(db,fixture,now,sources),api.capturePilotSlot(db,fixture,now,sources)]);
   await api.capturePilotSlot(db,fixture,fixture.kickoff,sources);
   assert.equal(reads,2);
   const coverage=await api.pilotCoverage(db,fixture);
   assert.equal(coverage.attempts,1);assert.equal(coverage.pairedWindows,1);
   assert.equal(coverage.providers.iddaa.lastObservedAt,now-1000);
   const url=new URL("https://matchanaliz.example/api/integrity-market-pilot");
   url.search=paramsFor(fixture);
   const guest=await api.runWithSourceDatabase(db,()=>api.GET(new Request(url)));
   assert.equal((await guest.json()).pairedWindows,1);
   const external=await api.runWithSourceDatabase(db,()=>api.POST(new Request(url,{method:"POST",headers:{Origin:"https://external.example"}})));
   assert.equal(external.status,403);

   const turkishNow=superLigFixture.kickoff-61*60_000;
   Date.now.mock.mockImplementation(()=>turkishNow);
   const snapshot={status:"ready",mode:"prematch",fetchedAt:turkishNow-1_000,eventId:14,
     event:{id:14,home:"Gaziantep FK",away:"Amed SK",kickoff:new Date(superLigFixture.kickoff).toISOString()},
     markets:[market("1:1::0",["home","draw","away"],[2.05,3.25,3.4])]};
   await api.capturePilotSlot(db,superLigFixture,turkishNow,{
     iddaa:async()=>api.iddaaPilotQuotes(superLigFixture,snapshot,turkishNow),
     draftkings:async()=>({status:"no-complete-market",quotes:[]}),
   });
   url.search=paramsFor(superLigFixture);
   const response=await api.runWithSourceDatabase(db,()=>api.GET(new Request(url)));
   const turkishCoverage=await response.json();
   assert.equal(turkishCoverage.attempts,1);
   assert.equal(turkishCoverage.pairedWindows,0);
   assert.equal(turkishCoverage.shadowReady,false);
   assert.deepEqual(turkishCoverage.providers.iddaa,{latest:"recorded",quotes:1,lastObservedAt:turkishNow-1_000});
   assert.deepEqual(turkishCoverage.providers.draftkings,{latest:"no-complete-market",quotes:0,lastObservedAt:null});
   assert.equal((await api.pilotCoverage(db,{...superLigFixture,kickoff:superLigFixture.kickoff+3_600_000})).attempts,0);
 } finally {sql.close();}
});
