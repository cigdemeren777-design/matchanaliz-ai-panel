import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents:`
  export {leagues,sameTeam} from "./app/analysis/fixtures.ts";
  export {parseOpenMatchday} from "./app/analysis/feed-source.ts";
  export {calculateForecast,eventProbability} from "./app/analysis/model.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {leagues,sameTeam,parseOpenMatchday,calculateForecast,eventProbability}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64")
);
const find=slug=>leagues.find(league=>league.slug===slug);
const header="gw,date,time,home,away";

test("conflicting league kickoffs stay ambiguous until the final has its own recorded time",()=>{
  const league=find("ENG_1_premier-league");
  const fixtures=header+"\n17,2026-12-12,15:00,Arsenal,Chelsea\n17,2026-12-12,16:00,Arsenal,Chelsea";
  const results=header+",ft_home,ft_away,ft_result,source";
  assert.deepEqual(parseOpenMatchday(fixtures,results,league,2026),[]);
  const [withoutTime]=parseOpenMatchday(fixtures,results+"\n17,2026-12-12,,Arsenal,Chelsea,2,1,H,espn",league,2026);
  assert.equal(withoutTime.dateOnly,true);
  const [timed]=parseOpenMatchday(fixtures,results+"\n17,2026-12-12,16:00,Arsenal,Chelsea,2,1,H,espn",league,2026);
  assert.equal(timed.kickoff,"2026-12-12T15:00:00.000Z");
  assert.deepEqual(timed.score,[2,1]);
});

test("UEFA's Paris short name keeps the archive and never maps to Paris FC",()=>{
  const csv=header+",ft_home,ft_away,ft_result,source\n2,2026-10-14,20:00,Man City,Paris,2,4,A,fixturedl";
  const [fixture]=parseOpenMatchday(header,csv,find("UEFA_1_champions-league"),2026);
  assert.equal(fixture.id,"uefa_1_champions-league-2026-2-man city-paris");
  assert.equal(fixture.away,"Paris Saint-Germain");
  assert.ok(fixture.shots);
  assert.equal(sameTeam(fixture.away,"Paris FC"),false);
  assert.equal(sameTeam("Atleti","Atlético Madrid"),true);
  assert.equal(sameTeam("B. Dortmund","Borussia Dortmund"),true);
  assert.equal(sameTeam("LASK","LASK Linz"),true);
});

test("known Argentine playoff matches use the independently verified regulation score",()=>{
  const csv=header+",ft_home,ft_away,ft_result,source,home_target,away_target\n"+
    "35,2026-11-20,00:00,Vélez Sarsfield,Belgrano (Córdoba),2,2,D,espn,6,4\n"+
    "36,2026-11-23,21:00,Gimnasia La Plata,Newell's Old Boys,4,2,H,espn,9,3";
  const league=find("ARG_1_liga-profesional");
  const evidence=JSON.parse(readFileSync(new URL("app/data/daily-verified-results.json",root),"utf8"));
  const matches=parseOpenMatchday(header,csv,league,2026);
  for(const [index,key] of ["DAILY-0038","DAILY-0163"].entries()){
    const row=matches[index];
    assert.equal(row.score.join("-"),evidence[key].score);
    assert.equal(row.halfScore.join("-"),evidence[key].halfScore);
    assert.equal(row.sourceUrl,evidence[key].source1);
    assert.equal(row.regularTimeVerified,true);
    assert.equal(row.shots,undefined);
  }
  const [conflict]=parseOpenMatchday(header,csv.replace("2,2,D,espn","1,0,H,espn"),league,2026);
  assert.equal(conflict.score,null);
  assert.equal(conflict.regularTimeVerified,false);
});

test("Clausura knockout scores require regulation evidence and ordinary rounds retain their scores",t=>{
  t.mock.method(Date,"now",()=>Date.parse("2026-11-27T12:00Z"));
  const results=header+",ft_home,ft_away,ft_result,source,home_target,away_target\n"+
    "34,2026-11-07,19:00,Defensa y Justicia,Barracas Central,2,1,H,espn,4,3\n"+
    "35,2026-11-21,19:00,Defensa y Justicia,Barracas Central,0,1,A,espn,4,3\n"+
    "36,2026-11-29,19:00,Otro,Rival,3,2,H,espn,5,4";
  const [league,verified,unverified]=parseOpenMatchday(header,results,find("ARG_1_liga-profesional"),2026);
  assert.deepEqual(league.score,[2,1]);
  assert.deepEqual(verified.score,[0,1]);
  assert.equal(verified.knockoutStage,true);
  assert.equal(verified.regularTimeVerified,true);
  assert.equal(verified.shots,undefined);
  assert.equal(unverified.score,null);
  assert.equal(unverified.regularTimeVerified,false);
});

test("published European winter break permits the verified previous round only",()=>{
  for(const [slug,phase,last,next] of [
    ["UEFA_1_champions-league","championsLeaguePhase","2026-12-09","2027-01-19"],
    ["UEFA_1_europa-league","europeanLeaguePhase","2026-12-10","2027-01-21"],
  ]){
    const league=find(slug);
    const fixture={id:"next",home:"Home",away:"Away",kickoff:next+"T20:00:00Z",score:null,[phase]:true};
    const kickoff=Date.parse(fixture.kickoff),custom=new Date(last+"T20:00:00Z").toISOString();
    const history=Array.from({length:36},(_,i)=>({
      id:"old-"+i,home:i%2?"Away":"Host "+i,away:i%2?"Guest "+i:"Home",
      kickoff:i===0?custom:"2026-11-04T20:00:00Z",score:[1,1],halfScore:[0,0],
      [phase]:true,regularTimeVerified:true
    }));
    const feed={league,season:2026,source:{name:"test",url:"https://example.test"},fixtures:history,fetchedAt:fixture.kickoff};
    const result=calculateForecast({fixture,feed},kickoff-1);
    assert.ok(result.forecast,result.reason);
    assert.deepEqual(result.forecast.venueGoals,{home:null,away:null});
    assert.ok(eventProbability(result.forecast,["over-0.5"])>0);
    const stale={...feed,fixtures:history.slice(1)};
    assert.match(calculateForecast({fixture,feed:stale},kickoff-1).reason,/28 gün/);
  }
});
