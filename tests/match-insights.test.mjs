import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({stdin:{contents:`
 export * from "./app/analysis/model.ts";
 export * from "./app/analysis/feed-source.ts";
 export * from "./app/analysis/fixtures.ts";
 export * from "./app/analysis/match-insights.ts";
 export * from "./app/analysis/marketlens.ts";
`,resolveDir:new URL("..",import.meta.url).pathname},bundle:true,platform:"node",format:"esm",write:false});
const {goalForecast,firstHalfScores,eventProbability,leagues,parseOpenMatchday,calculateForecast,matchEspnEvent,playerForecasts,providerOdds,shin,marketLens}
  =await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);

test("Dixon–Coles joint events reconcile with both first-half and final marginals",()=>{
  const forecast=goalForecast(1.9,.83,undefined,-.08);
  const first=firstHalfScores(forecast);
  close(first.reduce((sum,cell)=>sum+cell.p,0),1);
  close(first.filter(cell=>cell.home+cell.away>0).reduce((sum,cell)=>sum+cell.p,0),eventProbability(forecast,["iy-over-0.5"]));
  close(eventProbability(forecast,["home","iy-over-0.5"])+eventProbability(forecast,["home","iy-under-0.5"]),eventProbability(forecast,["home"]));
  assert.equal(first.slice(0,5).length,5);
  assert.equal(forecast.distribution.slice(0,5).length,5);
});

test("fixture history uses pre-match shots and keeps blank cards apart from zeros",()=>{
  const league=leagues.find(l=>l.id==="en");
  const head="gw,date,time,home,away,ft_home,ft_away,ft_result,source,home_target,away_target,home_corners,away_corners,home_corners_1h,away_corners_1h,home_yellow,away_yellow,home_red,away_red";
  const date=i=>new Date(Date.UTC(2026,9,1+i)).toISOString().slice(0,10);
  const rows=Array.from({length:35},(_,i)=>`${i+1},${date(i)},15:00,${i%2?"Man City":"Rakip A"},${i%2?"Rakip B":"Fulham"},2,1,H,fixturedl,6,3,6,4,3,1,2,2,,0`);
  const fixtures=parseOpenMatchday("gw,date,time,home,away\n40,2026-11-10,15:00,Manchester City,Fulham",head+"\n"+rows.join("\n"),league,2026);
  const fixture=fixtures.find(row=>!row.score);
  const feed={league,season:2026,fixtures};
  const forecast=calculateForecast({fixture,feed},Date.parse("2026-11-08T10:00Z")).forecast;
  assert.equal(forecast.basis,"claude");
  assert.deepEqual(fixtures.find(row=>row.score).shots,[6,3]);
  assert.ok(forecast.setPieces.corners&&forecast.setPieces.cornersFirstHalf);
  assert.equal(forecast.setPieces.cards,null);
  const future={...fixtures.at(-1),id:"future",kickoff:"2026-11-09T15:00:00Z",score:[20,0],shots:[20,0]};
  const other=calculateForecast({fixture,feed:{...feed,fixtures:[...fixtures,future]}},Date.parse("2026-11-08T10:00Z")).forecast;
  close(other.homeGoals,forecast.homeGoals);
});

test("player projection uses verified identity, minutes and real zero shot records",()=>{
  const competition={status:{type:{name:"STATUS_FULL_TIME"}},competitors:[
    {homeAway:"home",team:{id:"1",displayName:"Türkiye"}},
    {homeAway:"away",team:{id:"2",displayName:"Belgium"}},
  ]};
  const event={id:"123456",date:"2026-11-12T17:00Z",competitions:[competition]};
  assert.deepEqual(matchEspnEvent([event],"Turkey","Belçika",Date.parse(event.date)).teams,["1","2"]);
  assert.equal(matchEspnEvent([event],"Belçika","Turkey",Date.parse(event.date)),null);
  assert.equal(matchEspnEvent([event],"Turkey","Belçika",Date.parse(event.date)+3_600_000),null);
  const summary=(shots)=>({header:{competitions:[competition]},rosters:[{team:{id:"1"},roster:[
    {athlete:{id:"77",displayName:"Arda Güler"},starter:true,subbedOut:true,plays:[{substitution:true,clock:{displayValue:"70'"}}],
      stats:[{name:"shotsOnTarget",value:shots}]},
  ...Array.from({length:10},(_,i)=>({athlete:{id:"padding-"+i,displayName:"Synthetic defender "+i},starter:true,
    position:{abbreviation:i===0?"G":"D"},stats:[{name:"shotsOnTarget",value:0}]}))]}]});
  const history=[summary(2),summary(0),summary(1),summary(0),summary(1)];
  const player=playerForecasts(history,{},"1").predictions[0];
  assert.equal(player.games,5);
  assert.equal(player.minutes,70);
  assert.equal(player.recentShots,4);
  assert.ok(player.atLeastOne>player.atLeastTwo&&player.atLeastTwo>0);
  assert.equal(playerForecasts(history.slice(0,2),{},"1").predictions.length,0);
  const starters=Array.from({length:11},(_,i)=>({starter:true,athlete:{id:String(i),displayName:"Player "+i}}));
  const confirmed=playerForecasts(history,{rosters:[{team:{id:"1"},roster:starters}]},"1");
  assert.equal(confirmed.confirmed,true);
  assert.equal(confirmed.predictions.length,0);
});

test("market comparison requires fresh pre-match complete provider prices and matches Python",()=>{
  const now=Date.parse("2026-11-12T15:00Z");
  const kickoff=Date.parse("2026-11-12T17:00Z");
  const data={header:{competitions:[{status:{type:{name:"STATUS_SCHEDULED"}}}]},pickcenter:[
    {provider:{name:"Test"},homeTeamOdds:{moneyLine:-100},drawOdds:{moneyLine:310},awayTeamOdds:{moneyLine:450}},
  ]};
  assert.deepEqual(providerOdds(data,now,kickoff).odds,[2,4.1,5.5]);
  assert.equal(providerOdds(data,kickoff,kickoff),undefined);
  delete data.pickcenter[0].drawOdds;
  assert.equal(providerOdds(data,now,kickoff),undefined);
  const ref=shin([1.6,4.1,5.5]);
  close(ref[0],.6046908752092112);
  close(marketLens(ref)[0],.6123612355317423);
});

test("EFL Cup and Coppa Italia use their own ESPN details while 90-minute model stays blocked",async()=>{
 const {espnLeagues}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
 const date="2026-12-15T20:00:00Z";
 const cases=[
   ["ENG_CUP_efl-cup","eng.league_cup","Manchester City","Bradford City","401932185","382","387"],
   ["ITA_CUP_coppa-italia","ita.coppa_italia","Bologna","Palermo","401912258","107","2923"],
 ];
 for(const [slug,code,home,away,id,homeId,awayId] of cases){
  const league=leagues.find(item=>item.slug===slug);
  assert.equal(espnLeagues[slug],code);
  const event={id,date,competitions:[{competitors:[
   {homeAway:"home",team:{id:homeId,displayName:home}},
   {homeAway:"away",team:{id:awayId,displayName:away}}
  ]}]};
  assert.deepEqual(matchEspnEvent([event],home,away,Date.parse(date)).teams,[homeId,awayId]);
  assert.equal(matchEspnEvent([event],away,home,Date.parse(date)),null);
  const fixture={id,home,away,kickoff:date};
  const result=calculateForecast({fixture,feed:{league,season:2026,fixtures:[fixture]}},Date.parse(date)-1000);
  assert.equal(result.forecast,null);
  assert.match(result.reason,/normal süre/);
 }
});
