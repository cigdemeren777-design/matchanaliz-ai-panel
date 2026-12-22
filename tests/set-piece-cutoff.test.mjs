import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export {setPieceForecast} from './app/analysis/set-pieces';
 export {calculateForecast} from './app/analysis/model';
 export {leagueCountForecast} from './app/analysis/league-count-history';
`},bundle:true,platform:"node",format:"esm",write:false});
const {setPieceForecast,calculateForecast,leagueCountForecast}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const kickoff="2026-11-16T19:00:00Z",now=Date.parse("2026-11-16T18:30:00Z");
const counts={home_corners:"4",away_corners:"3",home_corners_1h:"2",away_corners_1h:"1",home_yellow:"2",away_yellow:"1",home_red:"0",away_red:"0"};
const older=Array.from({length:29},(_,i)=>({date:"2026-11-15",time:"10:00",kickoff:`2026-11-15T10:${String(i).padStart(2,"0")}:00Z`,home:"Home",away:"Away",...counts}));
const early={...older[0],date:"2026-11-16",time:"15:00",kickoff:"2026-11-16T15:00:00Z"};

test("completed same-day matches count toward set-piece sample requirements",()=>{
 const result=setPieceForecast([...older,early],"Home","Away",kickoff);
 assert.ok(result?.corners);assert.equal(result.corners.sample.league,30);assert.equal(result.cards.sample.league,30);
 assert.equal(setPieceForecast(older,"Home","Away",kickoff),null);
});
test("unfinished same-day and invalid normalized timestamps remain excluded",()=>{
 for(const value of ["2026-11-16T18:00:00Z","2026-11-17T10:00:00Z","invalid"]){
  assert.equal(setPieceForecast([...older,{...early,kickoff:value}],"Home","Away",kickoff),null);
 }
 const dateOnly={...early};delete dateOnly.kickoff;
 assert.equal(setPieceForecast([...older,dateOnly],"Home","Away",kickoff),null);
});
test("production forecast preserves normalized kickoff and prediction-time completion gate",()=>{
 const history=[...older,early].map((row,i)=>({id:"past-"+i,home:row.home,away:row.away,kickoff:row.kickoff,score:[2,1],counts}));
 const fixture={id:"target",home:"Home",away:"Away",kickoff,score:null};
 const feed={league:{id:"test",slug:"TEST",name:"Test"},season:2026,source:{name:"Test"},fixtures:[...history,fixture]};
 const forecast=calculateForecast({fixture,feed},now).forecast;assert.ok(forecast);assert.equal(forecast.setPieces.corners.sample.league,30);
 const late={...history.at(-1),kickoff:"2026-11-16T17:00:00Z"};
 assert.equal(calculateForecast({fixture,feed:{...feed,fixtures:[...history.slice(0,-1),late,fixture]}},now).forecast,null);
});

test("both production paths apply the validated prior only to full-time corners",()=>{
 const rows=[...older,early].map((row,i)=>i<12?{...row,home_corners:"9"}:
  {...row,home:"Other Home",away:"Other Away"});
 const baseline=setPieceForecast(rows,"Home","Away",kickoff);
 const slug="ENG_1_premier-league", tuned=setPieceForecast(rows,"Home","Away",kickoff,slug);
 assert.ok(tuned.corners.home>baseline.corners.home);
 assert.deepEqual(tuned.cornersFirstHalf,baseline.cornersFirstHalf);
 assert.deepEqual(tuned.cards,baseline.cards);
 assert.deepEqual(setPieceForecast(rows,"Home","Away",kickoff,"ENG_2_championship"),baseline);

 const history=rows.map((row,i)=>
  ({id:"past-"+i,home:row.home,away:row.away,kickoff:row.kickoff,score:[2,1],counts:row}));
 const fixture={id:"target",home:"Home",away:"Away",kickoff,score:null};
 const feed={league:{id:"epl",slug,name:"Premier League"},season:2026,source:{name:"Test"},fixtures:[...history,fixture]};
 const candidate={fixture,feed};
 assert.equal(calculateForecast(candidate,now).forecast.setPieces.corners.home,tuned.corners.home);
 assert.equal(leagueCountForecast(candidate,now).corners.home,tuned.corners.home);
});
