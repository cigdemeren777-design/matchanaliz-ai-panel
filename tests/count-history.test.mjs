import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles} = await build({
  stdin: {contents: 'export * from "./app/analysis/count-history.ts"; export * from "./app/analysis/corner-form.ts"; export * from "./app/analysis/team-shot-model.ts"; export * from "./app/analysis/league-count-history.ts"; export * from "./app/analysis/final-counts.ts"; export {readLeague} from "./app/analysis/feed-source.ts"; export {leagues} from "./app/analysis/fixtures.ts"; export * from "./app/api/match-count-history/route.ts";',
    resolveDir: new URL("..", import.meta.url).pathname},
  bundle: true, platform: "node", format: "esm", write: false,
});
const {GET, completedCountEvents, countMatchTotal, readCountMatch, cornerForm, recentCornerEstimate, finalTeamShots, finalMatchCounts, teamShotForecast, teamShotFrequencies, teamShotSideValidated, teamShotReferences, leagueCardTotal, leagueCountHistory, leagueCountForecast, readLeague, leagues} = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64")
);
const teams = [
  {homeAway: "home", team: {id: "449", displayName: "Netherlands"}},
  {homeAway: "away", team: {id: "455", displayName: "Greece"}},
];
const event = (id, date, name = "STATUS_FULL_TIME") => ({id, date, competitions: [{date, competitors: teams, status: {type: {name}}}]});
const summary = (game) => ({header: {id: game.id, competitions: game.competitions}, boxscore: {
  teams: teams.map(side => ({...side, statistics: [{name: "yellowCards", displayValue: "2"}, {name: "redCards", displayValue: "0"},
    {name: "wonCorners", displayValue: "5"}]})),
}});

test("the detail API returns selected-match counts only after a verified regulation finish",async t=>{
  const kickoff="2026-11-19T18:45Z", current=event("9872",kickoff);
  current.competitions[0].competitors=teams.map((row,index)=>({...row,team:{...row.team,id:String(900+index)}}));
  let fixtures=[current];
  t.mock.method(Date,"now",()=>Date.parse("2026-11-20T07:00Z"));
  t.mock.method(globalThis,"fetch",async url=>{
    const path=new URL(url);
    if(path.pathname.endsWith("/scoreboard"))return Response.json({events:fixtures});
    if(path.pathname.endsWith("/schedule"))return Response.json({events:[]});
    assert.equal(path.searchParams.get("event"),current.id);
    const data=summary(current);
    data.boxscore.teams.forEach((row,index)=>{row.team=current.competitions[0].competitors[index].team;});
    data.gameInfo={officials:[{fullName:"Sample Official",position:{displayName:"Referee"}}]};
    return Response.json(data);
  });
  const params=new URLSearchParams({league:"UEFA_1_nations-league",home:"Hollanda",away:"Yunanistan",kickoff,refresh:"1"});
  const run=async()=>await(await GET(new Request("https://example.test/api/match-count-history?"+params))).json();
  const finished=await run();
  assert.deepEqual(finished.finalCounts,{id:current.id,kickoff,totals:{cards:4,cardsFirstHalf:null,corners:10,cornersFirstHalf:null}});
  assert.deepEqual(finished.referee,{name:"Sample Official",source:"https://www.espn.com/soccer/match/_/gameId/9872",matches:0,average:null});
  const withStatus=name=>({...current,competitions:[{...current.competitions[0],status:{type:{name}}}]});
  fixtures=[withStatus("STATUS_FINAL_AET")];
  assert.equal((await run()).finalCounts,undefined);
  fixtures=[withStatus("STATUS_IN_PROGRESS")];
  assert.equal((await run()).finalCounts,undefined);
});

test("completed fixture counts reconcile each market and retain real zeros independently",()=>{
  const kickoff="2026-11-19T18:45:00Z",now=Date.parse(kickoff)+3*3_600_000;
  const fixture={id:"match",kickoff,home:"Ev",away:"Dep",score:[1,0],counts:{home_corners:"4",away_corners:"5",
    home_corners_1h:"0",away_corners_1h:"0",home_yellow:"0",away_yellow:"0",home_red:"0",away_red:"0"}};
  const feed={league:{cup:false},source:{url:"https://example.test/league"},shotHistory:{source:"https://example.test/archive",
    fixtures:[{...fixture,id:"wrong-time",kickoff:"2026-11-19T20:45:00Z",firstHalfCardTotal:2}]}};
  const history={status:"ready",finalCounts:{id:"1234",kickoff,totals:{corners:10,cornersFirstHalf:null,cards:null,cardsFirstHalf:1}}};
  const value=finalMatchCounts({fixture,feed},now,history);
  assert.equal(value.corners.value,null);
  assert.equal(value.corners.sources.length,2);
  assert.equal(value.cornersFirstHalf.value,0);
  assert.equal(value.cards.value,0);
  assert.equal(value.cardsFirstHalf.value,null);
  assert.equal(finalMatchCounts({fixture,feed},Date.parse(kickoff),history),null);
  assert.equal(finalMatchCounts({fixture:{...fixture,regularTimeVerified:false},feed},now,history),null);
  assert.equal(finalMatchCounts({fixture:{...fixture,live:{score:[0,0]}},feed},now,history),null);
  assert.equal(finalMatchCounts({fixture:{...fixture,postponed:true},feed},now,history),null);
  assert.equal(finalMatchCounts({fixture:{...fixture,knockoutStage:true},feed},now,null),null);
});

test("historical stats preserve explicit zeros and reject missing counts or mismatched fixtures", () => {
  const game = event("1234", "2026-10-01T18:45Z");
  const box = summary(game);
  assert.equal(countMatchTotal(readCountMatch(game, box, "UEFA Uluslar Ligi"), "cards"), 4);
  box.boxscore.teams[0].statistics[1].displayValue = "";
  const partial = readCountMatch(game, box, "UEFA Uluslar Ligi");
  assert.equal(countMatchTotal(partial, "cards"), null);
  assert.equal(countMatchTotal(partial, "corners"), 10);
  assert.equal(readCountMatch({...game, date:"2026-10-02T18:45Z"}, box, "UEFA Uluslar Ligi"), null);
  box.header.competitions[0].status.type.name = "STATUS_FINAL_AET";
  assert.equal(readCountMatch(game, box, "UEFA Uluslar Ligi"), null);
});

test("team shots require the correct sides and a completed regulation match", () => {
  const game = event("1234", "2026-10-01T18:45Z");
  const box = structuredClone(summary(game));
  box.boxscore.teams.forEach((team, side) => team.statistics.push(
    {name:"shotsOnTarget", displayValue:side ? "4" : "0"}, {name:"totalShots", displayValue:"9"},
  ));
  const shots = () => readCountMatch(game, box, "Synthetic schema fixture")?.shotsOnTarget;
  assert.deepEqual(shots(), [0,4]);
  box.boxscore.teams[1].statistics.at(-1).displayValue = "3";
  assert.equal(shots(), undefined);
  box.boxscore.teams[1].statistics.at(-1).displayValue = "9";
  box.header.competitions[0].status.type.name = "STATUS_FINAL_AET";
  assert.equal(shots(), undefined);
  box.header.competitions[0].status.type.name = "STATUS_FULL_TIME";
  box.boxscore.teams[1].team.id = "111";
  assert.equal(shots(), undefined);
});

test("shot references fill each side independently and exclude the selected match and future samples", () => {
  const kickoff = "2026-11-23T17:00:00Z";
  const fixture = {id:"current",home:"Gaziantep",away:"Amedspor",kickoff,score:null};
  const early = "2026-11-19T17:00:00Z";
  const candidate = {fixture,feed:{league:{slug:"TUR_1_super-lig",cup:false},source:{url:"https://example.test/league"},
    fixtures:[{...fixture,id:"early",kickoff:early,away:"Beşiktaş",score:[0,1],shots:[0,6]},
      {...fixture,score:[1,0],shots:[7,8]}]}};
  const espn = {status:"ready",shotForm:[[],[
    {id:"777730",kickoff:early,side:1,count:4},
    {id:"777731",kickoff,side:1,count:8},
  ]]};
  const [home,away] = teamShotReferences(candidate, Date.parse(kickoff), espn);
  assert.deepEqual([home.hits,home.total,home.scope],[0,1,"venue"]);
  assert.deepEqual([away.hits,away.total,away.scope],[1,1,"venue"]);
  assert.deepEqual(teamShotFrequencies(home.counts),Array(10).fill(0));
  assert.deepEqual(teamShotFrequencies(away.counts),[1,1,1,1,0,0,0,0,0,0]);
  const [,league] = teamShotReferences(candidate, Date.parse(kickoff), null);
  assert.deepEqual([league.hits,league.total,league.scope],[1,1,"league"]);
  assert.equal(finalTeamShots(candidate, Date.parse(kickoff), espn), null);
  assert.deepEqual(finalTeamShots(candidate, Date.parse(kickoff)+3*3_600_000,
    {...espn,finalShots:{id:"777731",counts:[2,5]}})?.counts,[2,5]);
});

test("the observed 1+ to 10+ team shot lines count matches reaching each inclusive threshold",()=>{
  assert.deepEqual(teamShotFrequencies([0,1,4,10,12]),[.8,.6,.6,.6,.4,.4,.4,.4,.4,.4]);
  assert.equal(teamShotFrequencies([]),null);
});

test("team shot form fills five slots across sources without double counting or using conflicting fixtures",()=>{
  const kickoff="2026-11-27T18:00:00Z", now=Date.parse(kickoff);
  const fixture={id:"selected",home:"Arsenal",away:"Chelsea",kickoff,score:null};
  const row=(day,count,minute=0)=>({id:String(day),kickoff:`2026-11-${day}T18:0${minute}:00Z`,side:0,count,
    home:"Arsenal",away:"Fulham",sourceUrl:"https://example.test/"+day});
  const local=(day,count)=>({...row(day,count),score:[1,0],shots:[count,2]});
  const feed={league:{cup:false},source:{url:"https://example.test/league"},fixtures:[local(18,1),local(20,3),local(22,5)]};
  const espn={status:"ready",shotForm:[[row(19,2),row(20,3,3),row(21,4),row(22,6),row(27,9)],[]]};
  const phase={status:"ready",shotForm:[[row(23,7),{...row(24,10),home:"Arsenal Women"}],[]]};
  const [home]=teamShotReferences({fixture,feed},now,espn,[phase]);
  assert.deepEqual([home.scope,home.total,home.counts,home.source],["venue",5,[1,2,3,4,7],"https://example.test/23"]);
});

test("team shot history and final fallback exclude late or unverified regulation evidence",()=>{
  const kickoff="2026-11-27T18:00:00Z",now=Date.parse(kickoff)+3*3_600_000;
  const fixture={id:"match",kickoff,home:"Ev",away:"Dep",score:[0,0]};
  const recorded={...fixture,id:"source",shots:[3,4]};
  const league={slug:"ENG_1_premier-league",cup:false};
  const feed={league,source:{url:"https://example.test"},fixtures:[]};
  const final=row=>finalTeamShots({fixture,feed:{...feed,shotHistory:{fixtures:[row],source:feed.source.url}}},now,null);
  assert.deepEqual(final(recorded)?.counts,[3,4]);
  assert.equal(final({...recorded,regularTimeVerified:false}),null);
  assert.equal(final({...recorded,dateOnly:true}),null);
  assert.equal(final({...recorded,live:{score:[0,0]}}),null);
  assert.equal(final({...recorded,postponed:true}),null);
  assert.equal(final({...recorded,scoreObservedAt:new Date(now+1).toISOString()}),null);
  const past=Array.from({length:30},(_,i)=>({...recorded,id:String(i),kickoff:new Date(Date.parse(kickoff)-(2+i)*86_400_000).toISOString()}));
  const forecast=fixtures=>teamShotForecast({fixture,feed:{...feed,fixtures}},now);
  assert.equal(forecast(past)[0].leagueMatches,30);
  assert.equal(forecast([{...past[0],scoreObservedAt:new Date(now).toISOString()},...past.slice(1)]),null);
  assert.equal(forecast([{...past[0],live:{score:[0,0]}},...past.slice(1)]),null);
});

test("team shot history counts identical copies once and quarantines only conflicting or knockout identities",()=>{
  const kickoff="2026-11-27T18:00:00Z",now=Date.parse(kickoff);
  const fixture={id:"selected",kickoff,home:"Arsenal",away:"Chelsea",score:null};
  const played=Array.from({length:33},(_,i)=>({...fixture,id:String(i),score:[1,0],shots:[3,4],
    kickoff:new Date(now-(i+2)*86_400_000).toISOString()}));
  const copy=(index,changes={})=>({...played[index],id:`copy-${index}`,kickoff:played[index].kickoff.replace(".000Z","Z"),...changes});
  const [identical,conflictingShots,conflictingScore,knockout,incomplete]=[
    copy(0),copy(1,{shots:[9,2]}),copy(2,{score:[0,1],shots:undefined}),copy(3,{knockoutStage:true}),copy(4,{shots:undefined}),
  ];
  const feed={league:{slug:"ENG_1_premier-league",cup:false},source:{url:"https://example.test/league"},
    fixtures:[],shotHistory:{source:"https://example.test/archive",fixtures:[...played,identical,conflictingShots,conflictingScore,knockout,incomplete]}};
  const forecast=teamShotForecast({fixture,feed},now);
  const expected=teamShotForecast({fixture,feed:{...feed,shotHistory:{...feed.shotHistory,fixtures:played.filter((_,i)=>i<1||i>3)}}},now);
  assert.deepEqual(forecast,expected);
  assert.equal(forecast[0].leagueMatches,30);
  assert.equal(teamShotForecast({fixture:{...fixture,knockoutStage:true},feed},now),null);
  assert.equal(teamShotForecast({fixture:{...fixture,promotionPlayoff:true},feed},now),null);
  assert.equal(teamShotForecast({fixture,feed:{...feed,league:{...feed.league,cup:true}}},now),null);
});

test("calibrated shot thresholds keep a single distribution and activate only for evaluated sides",()=>{
 const kickoff="2026-12-12T18:00:00Z", before=Date.parse("2026-12-10T12:00:00Z");
 const fixture={id:"target",kickoff,home:"Bayern München",away:"Borussia Dortmund",score:null};
 const fixtures=Array.from({length:36},(_,i)=>({...fixture,id:"past-"+i,kickoff:new Date(Date.UTC(2026,10,i,15)).toISOString(),
   score:[2,1],shots:[3+i%5,1+i%6]}));
 const candidate={fixture,feed:{league:{slug:"GER_1_bundesliga"},fixtures}};
 const baseline=teamShotForecast(candidate,before);
 const revised=teamShotForecast(candidate,before,[1.9,1.1]);
 assert.equal(revised[0].calibrated,true);
 assert.notEqual(revised[0].probability,baseline[0].probability);
 assert.equal(revised[0].probabilities[3],revised[0].probability);
 assert.ok(revised[0].probabilities.every((n,i,v)=>n>=0&&n<=1&&(!i||n<=v[i-1])));
 assert.deepEqual(revised[1],baseline[1]);
 const old=Date.parse("2026-12-08T12:00:00Z");
 assert.deepEqual(teamShotForecast(candidate,old,[1.9,1.1]),teamShotForecast(candidate,old));
});

test("contextual card totals respect sample, kickoff and league boundaries",()=>{
 const kickoff="2026-12-12T18:00:00Z", before=Date.parse(kickoff)-1;
 const fixture={id:"target",kickoff,home:"Galatasaray",away:"Çorum",score:null};
 const fixtures=Array.from({length:32},(_,i)=>({...fixture,id:"past-"+i,kickoff:new Date(Date.UTC(2026,10,i,15)).toISOString(),
   score:[2,1],counts:{home_yellow:String(i%5),away_yellow:"2",home_red:"0",away_red:"0"}}));
 const candidate={fixture,feed:{league:{slug:"TUR_1_super-lig"},fixtures}};
 const rates=[1.95,.8];
 const total=leagueCardTotal(candidate,before,rates);
 assert.ok(total&&Math.abs(total.total.reduce((sum,p)=>sum+p,0)-1)<1e-10);
 assert.equal(total.sample.league,32);
 const sameDay={...fixtures[0],id:"same-day",kickoff:"2026-12-12T11:00:00Z"};
 const missing={...fixtures[1],id:"missing-red",kickoff:"2026-12-11T11:00:00Z",counts:{...fixtures[1].counts,away_red:""}};
 assert.deepEqual(leagueCardTotal({...candidate,feed:{...candidate.feed,fixtures:[...fixtures,sameDay,missing]}},before,rates),total);
 assert.equal(leagueCardTotal(candidate,before,undefined),null);
 assert.equal(leagueCardTotal({...candidate,feed:{...candidate.feed,league:{slug:"ESP_1_la-liga"}}},before,rates),null);
 assert.equal(leagueCardTotal(candidate,Date.parse("2026-12-08T12:00:00Z"),rates),null);
});

test("final team shots expose conflicting eligible sources and reject unverified knockout totals",()=>{
  const kickoff="2026-11-27T18:00:00Z",now=Date.parse(kickoff)+3*3_600_000;
  const fixture={id:"match",kickoff,home:"Ev",away:"Dep",score:[1,1],shots:[2,4],statisticsSourceUrl:"https://example.test/primary"};
  const feed={league:{cup:false},source:{url:"https://example.test/league"},
    shotHistory:{fixtures:[{...fixture,id:"archive",shots:[2,5],statisticsSourceUrl:"https://example.test/archive"}],source:"https://example.test/backup"}};
  const espn={status:"ready",finalShots:{id:"1234",counts:[2,4]}};
  assert.deepEqual(finalTeamShots({fixture,feed},now,espn),{status:"conflict",sources:[
    "https://www.espn.com/soccer/match/_/gameId/1234",fixture.statisticsSourceUrl,"https://example.test/archive",
  ]});
  const primaryOnly={...feed,shotHistory:undefined};
  assert.equal(finalTeamShots({fixture,feed:primaryOnly},now,espn)?.status,"verified");
  assert.equal(finalTeamShots({fixture:{...fixture,knockoutStage:true},feed},now,null),null);
  assert.equal(finalTeamShots({fixture:{...fixture,scoreObservedAt:new Date(now+1).toISOString()},feed:primaryOnly},now,null),null);
  assert.equal(finalTeamShots({fixture,feed},NaN,espn),null);
});

test("Champions League domestic fallback uses the right club leagues and leaves unknown half cards empty",async t=>{
  t.mock.method(Date,"now",()=>Date.parse("2026-11-23T12:00:00Z"));
  const csv="gw,date,time,home,away";
  const results=csv+",ft_home,ft_away,ft_result,source,home_corners,away_corners,home_corners_1h,away_corners_1h,home_yellow,away_yellow,home_red,away_red,home_target,away_target";
  t.mock.method(globalThis,"fetch",async input=>{
    const url=String(input);
    if(url.includes("TUR_1_super-lig"))return new Response(url.includes("results_")?results+
      "\n4,2026-11-21,18:00,Galatasaray,Rival,1,0,H,espn,6,4,3,1,0,2,0,0,5,2":csv);
    if(url.includes("ENG_1_premier-league"))return new Response(url.includes("results_")?results+
      "\n4,2026-11-21,20:00,Other,Aston Villa,1,1,D,espn,7,2,3,1,,,,,4,6":csv);
    if(url.includes("FRA_1_ligue-1"))return new Response(url.includes("results_")?results+
      "\n4,2026-11-21,19:00,Other,RC Lens,1,1,D,espn,4,5,2,3,,,,,2,7":csv);
    throw Error("Unexpected source");
  });
  const params=new URLSearchParams({league:"UEFA_1_champions-league",home:"Galatasaray",away:"Aston Villa",
    kickoff:"2026-11-24T17:45:00Z",domestic:"1"});
  const body=await (await GET(new Request("https://example.test/api/match-count-history?"+params))).json();
  assert.equal(body.status,"ready");
  assert.equal(body.domestic,true);
  assert.deepEqual(body.teams.map(rows=>countMatchTotal(rows[0],"corners")),[10,9]);
  assert.deepEqual(body.teams.map(rows=>countMatchTotal(rows[0],"cards")),[2,null]);
  assert.deepEqual(body.teams.map(rows=>countMatchTotal(rows[0],"cardsFirstHalf")),[null,null]);
  assert.deepEqual(body.shotForm.map(rows=>[rows[0].side,rows[0].count]),[[0,5],[1,6]]);
  assert.ok(body.shotForm[0][0].sourceUrl.includes("TUR_1_super-lig"));
  params.set("away","Lens");
  const alias=await (await GET(new Request("https://example.test/api/match-count-history?"+params))).json();
  assert.equal(alias.shotForm[1][0].count,7);
  assert.ok(alias.shotForm[1][0].sourceUrl.includes("FRA_1_ligue-1"));
  params.set("kickoff","2026-11-26T17:45:00Z");
  assert.equal((await (await GET(new Request("https://example.test/api/match-count-history?"+params))).json()).status,"unmatched");
});

test("league archive supplies domestic counts independently and rejects duplicate fixtures and inconsistent half totals",()=>{
  const league=leagues.find(row=>row.id==="en");
  const cutoff=Date.parse("2026-11-24T17:00:00Z");
  const fields={home_corners:"5",away_corners:"4",home_corners_1h:"2",away_corners_1h:"0",home_corners_2h:"3",away_corners_2h:"4",
    home_yellow:"1",away_yellow:"2",home_red:"0",away_red:"0"};
  const row={id:"match",home:"Arsenal",away:"Chelsea",kickoff:"2026-11-23T17:00:00.000Z",score:[1,1],shots:[0,5],counts:fields};
  const fixtures=[row,{...row,id:"different-archive-id",kickoff:"2026-11-22T17:00:00Z",counts:{...fields,away_corners_2h:"2"}},
    {...row,id:"duplicate-a",kickoff:"2026-11-21T17:00:00Z"},{...row,id:"duplicate-b",kickoff:"2026-11-21T17:00:00.000Z"},
    {...row,id:"same-day-late",kickoff:"2026-11-24T16:00:00Z"},{...row,id:"extra-time",regularTimeVerified:false,kickoff:"2026-11-20T17:00:00Z"},
    {...row,id:"not-yet-observed",kickoff:"2026-11-19T17:00:00Z",scoreObservedAt:new Date(cutoff+1).toISOString()}];
  const feed={league,fixtures,source:{url:"https://example.test/league"}};
  const evidence=leagueCountHistory(feed,"Arsenal","Chelsea",cutoff);
  assert.equal(evidence.domestic,true);
  assert.deepEqual(evidence.recent[0].map(r=>[r.id,r.stats?.firstHalfByTeam??null]),[["match",[2,0]],["different-archive-id",null],["duplicate-a",null]]);
  assert.deepEqual(evidence.teams[0].map(r=>countMatchTotal(r,"cards")),[3,3]);
  assert.deepEqual(evidence.teams[0].map(r=>countMatchTotal(r,"cardsFirstHalf")),[null,null]);
  assert.deepEqual(evidence.shotForm.map(rows=>rows.map(r=>r.count)),[[0,0],[5,5]]);
  assert.deepEqual(evidence.shotForm[0].map(r=>r.sourceUrl),["https://example.test/league","https://example.test/league"]);
  assert.equal(leagueCountHistory({...feed,league:{...league,cup:true}},"Arsenal","Chelsea",cutoff),null);
  assert.equal(leagueCountHistory(feed,"Arsenal","Chelsea",NaN),null);
});

test("the league count forecast can run without a goal forecast and uses only complete historical samples",()=>{
  const league=leagues.find(row=>row.id==="de");
  const fixture={id:"target",home:"Freiburg",away:"Mainz",kickoff:"2026-11-24T17:00:00Z",score:null};
  const fixtures=Array.from({length:38},(_,i)=>({id:String(i),home:i<6?"Freiburg":"Home "+i,away:i>=6&&i<12?"Mainz":"Away "+i,
    kickoff:new Date(Date.parse(fixture.kickoff)-(40-i)*86400000).toISOString(),score:[1,2],counts:{home_corners:"5",away_corners:"3",
      home_corners_1h:"2",away_corners_1h:"1",home_corners_2h:"3",away_corners_2h:i===0?"1":"2",home_yellow:"2",away_yellow:"1",home_red:"0",away_red:"0"}}));
  const feed={league,fixtures:[],source:{url:"https://example.test/primary"},shotHistory:{fixtures,source:"https://example.test/archive"}};
  const cutoff=Date.parse(fixture.kickoff);
  const forecast=leagueCountForecast({fixture,feed},cutoff);
  assert.deepEqual(forecast.corners.sample,{league:38,home:6,away:6});
  assert.deepEqual(forecast.cornersFirstHalf.sample,{league:37,home:5,away:6});
  assert.deepEqual(forecast.cards.sample,{league:38,home:6,away:6});
  const late={...fixtures[0],scoreObservedAt:new Date(cutoff+1).toISOString()};
  const observedFeed={...feed,shotHistory:{...feed.shotHistory,fixtures:[late,...fixtures.slice(1)]}};
  assert.deepEqual(leagueCountForecast({fixture,feed:observedFeed},cutoff).corners.sample,{league:37,home:5,away:6});
  assert.equal(leagueCountForecast({fixture,feed},Date.parse(fixtures[8].kickoff)),null);
});

test("Bundesliga preserves live fixture identity and keeps archive statistics when either source fails",async t=>{
  // Isolate score/fixture fallback from the age-triggered historical price refresh.
  t.mock.method(Date,"now",()=>Date.parse("2026-12-01T12:00:00Z"));
  const league=leagues.find(row=>row.id==="de");
  const header="gw,date,time,home,away";
  const fixtures=header+"\n12,2026-11-28,16:30,Freiburg,Mainz";
  const results=header+",ft_home,ft_away,ft_result,source,home_corners,away_corners\n11,2026-11-21,16:30,Freiburg,Mainz,2,1,H,espn,5,4";
  const primary=[{matchID:311001,matchDateTimeUTC:"2026-11-28T15:30:00Z",team1:{teamName:"Freiburg"},team2:{teamName:"Mainz"}}];
  let requests=[];
  const mock=(online,archive=true)=>async input=>{
    const url=String(input); requests.push(url);
    if(url.includes("/bl1/"))return online?Response.json(primary):new Response(null,{status:503});
    if(url.includes("/results_"))return archive?new Response(results):new Response(null,{status:404});
    return new Response(fixtures);
  };
  const lead=await readLeague(league,2026,mock(true));
  assert.equal(lead.fixtures[0].id,"de-2026-311001");
  assert.equal(lead.source.name,"OpenLigaDB");
  assert.equal(lead.shotHistory.fixtures[0].counts.home_corners,"5");
  assert.equal(lead.shotHistory.fixtures[0].shots,undefined);
  assert.equal(requests.length,2);
  requests=[];
  const fallback=await readLeague(league,2026,mock(false));
  assert.equal(fallback.source.name,"open-matchday");
  assert.deepEqual(fallback.fixtures.map(row=>row.score),[null,[2,1]]);
  assert.equal(requests.filter(url=>url.includes("/results_")).length,1);
  const onlyPrimary=await readLeague(league,2026,mock(true,false));
  assert.equal(onlyPrimary.fixtures[0].id,"de-2026-311001");
  assert.equal(onlyPrimary.shotHistory,undefined);
});

test("evaluated team shot profiles use their own venue window and league weight",()=>{
  const now=Date.parse("2026-11-23T12:00:00Z");
  const fixture={id:"selected",home:"Arsenal",away:"Chelsea",kickoff:new Date(now+86_400_000).toISOString(),score:null};
  const fixtures=Array.from({length:40},(_,index)=>({
    id:String(index),kickoff:new Date(now-(40-index)*86_400_000).toISOString(),
    home:index<18?"Other":"Arsenal",away:index<18?"Opponent":"Chelsea",score:[1,1],
    shots:[index===0?4:index<35?5:2,3],
  }));
  const forecast=slug=>teamShotForecast({fixture,feed:{league:{slug,cup:false},fixtures}},now)[0];
  const prior=36/42;
  const upgraded=forecast("ENG_1_premier-league");
  assert.equal(upgraded.attack.length,12);
  assert.equal(upgraded.defense.length,12);
  assert.equal(upgraded.probability,(7+4*prior)/16);
  assert.equal(upgraded.probabilities.length,10);
  assert.equal(upgraded.probabilities[3],upgraded.probability);
  const oldFivePlus=(7+4*(35/42))/16;
  assert.notEqual(upgraded.probabilities[4],oldFivePlus);
  assert.ok(upgraded.probabilities.every((p,i,values)=>p>0&&p<1&&(!i||p<=values[i-1])));
  const existing=forecast("SCO_2_championship");
  assert.equal(existing.attack.length,5);
  assert.equal(existing.probability,(8*prior)/13);
  assert.equal(teamShotSideValidated("GER_1_bundesliga",0),true);
  assert.equal(teamShotSideValidated("GER_1_bundesliga",1),false);
  assert.equal(teamShotSideValidated("ESP_1_la-liga",1),true);
  assert.equal(teamShotSideValidated("TUR_1_super-lig",0),false);
});

test("shot thresholds remain ordered and preserve the 4+ anchor across sparse and extreme count distributions",()=>{
  const now=Date.parse("2026-11-27T12:00:00Z");
  const fixture={id:"target",home:"Arsenal",away:"Chelsea",kickoff:new Date(now+86_400_000).toISOString(),score:null};
  for (const distribution of [[0],[3],[4],[99],[0,3,4,99],[0,1,2,3,4,5,6,7,8,9,10]]) {
    const fixtures=Array.from({length:40},(_,index)=>({
      id:String(index),kickoff:new Date(now-(40-index)*86_400_000).toISOString(),
      home:fixture.home,away:fixture.away,score:[1,1],
      shots:[distribution[index%distribution.length],distribution[(index+2)%distribution.length]],
    }));
    const predictions=teamShotForecast({fixture,feed:{league:{slug:"ENG_1_premier-league",cup:false},fixtures}},now);
    for(const [side,model] of predictions.entries()) {
      const hits=counts=>counts.filter(count=>count>=4).length;
      const league=(hits(fixtures.map(row=>row.shots[side]))+1)/42;
      const expected=(hits(model.attack)+4*league)/16;
      assert.equal(model.probabilities[3],expected);
      assert.ok(model.probabilities.every((p,i,all)=>Number.isFinite(p)&&p>0&&p<1&&(!i||p<=all[i-1])));
    }
  }
});

test("first-half corners use the period and require complete commentary", () => {
  const game = event("1234", "2026-10-01T18:45Z");
  const box = summary(game);
  const play = (id, type, number, clock) => ({play: {id, type: {type}, period: {number}, clock}});
  const corners = Array.from({length: 10}, (_, i) =>
    play(String(101 + i), "corner-awarded", i < 4 ? 1 : 2, {displayValue: i === 3 ? "45'+3'" : "50'"}));
  const kickoff = play("91", "kickoff", 1);
  const restart = play("92", "start-2nd-half", 2);
  const count = () => countMatchTotal(readCountMatch(game, box, "UEFA Uluslar Ligi"), "cornersFirstHalf");
  assert.equal(count(), null);
  box.commentary = [kickoff, restart, ...corners, corners[0]];
  assert.equal(count(), 4);
  box.commentary = [kickoff, restart, ...corners.slice(1)];
  assert.equal(count(), null);
  box.commentary = [kickoff, restart, ...corners, play("101", "corner-awarded", 2)];
  assert.equal(count(), null);
  box.commentary = [kickoff, restart, ...corners.map(({play: p}) => play(p.id, "corner-awarded", 2))];
  assert.equal(count(), 0);
});

test("deep history scans international competitions, excludes later games and deduplicates summaries", async t => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-13T16:00Z"));
  const current = event("9999", "2026-11-13T19:45Z", "STATUS_SCHEDULED");
  const later = event("8888", "2026-11-14T18:45Z");
  const games = Array.from({length: 8}, (_, i) => event(String(1000+i), `2026-10-0${i+1}T18:45Z`));
  assert.deepEqual(completedCountEvents([later, current], "449", Date.now()), []);
  const requested = [];
  t.mock.method(globalThis, "fetch", async url => {
    const path = new URL(url);
    if (path.pathname.endsWith("/scoreboard")) return Response.json({events: [current]});
    if (path.pathname.endsWith("/schedule")) return Response.json({events: path.pathname.includes("fifa.worldq.uefa")
      ? [...games.slice(0,4), later] : path.pathname.includes("uefa.nations") ? games.slice(4) : []});
    const id = path.searchParams.get("event");
    requested.push(id);
    return Response.json(summary(games.find(game => game.id === id)));
  });
  const params = new URLSearchParams({league: "UEFA_1_nations-league", home: "Hollanda", away: "Yunanistan", kickoff: current.date});
  const response = await GET(new Request("https://example.test/api/match-count-history?" + params));
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(data.teams.map(rows => rows.filter(row => countMatchTotal(row,"cards") !== null).length), [8,8]);
  assert.equal(requested.length, 8);
  assert.deepEqual(data.recent.map(rows => rows.map(row => row.id)), [games.slice(3).reverse().map(game => game.id), games.slice(3).reverse().map(game => game.id)]);
  assert.ok(data.teams[0].some(row => row.competition === "Dünya Kupası Avrupa Elemeleri"));
});

test("text-only half markers, awarded team, crosses, and defensive blocks use the correct side", () => {
  const game = event("1234", "2026-10-01T18:45Z");
  const box = summary(game);
  for (const [i, row] of box.boxscore.teams.entries()) {
    row.statistics.find(stat => stat.name === "wonCorners").displayValue = "1";
    row.statistics.push({name: "totalCrosses", displayValue: i === 0 ? "16" : "9"},
      {name: "blockedShots", displayValue: i === 0 ? "2" : "0"});
  }
  const play = (id, type, number, text, name) => ({play: {id, type:{type}, period:{number}, text, team:{displayName:name}}});
  box.commentary = [{text: "First Half begins."}, {text: "Second Half begins Netherlands 0, Greece 0."},
    play("21", "corner-awarded", 1, "Corner, Netherlands. Conceded by Example after a deflected cross.", "Greece"),
    play("22", "corner-awarded", 2, "Corner, Greece. Conceded by Example.", "Netherlands"),
    play("23", "shot-blocked", 1, "Attempt blocked. Assisted by Wide Player with a cross.", "Netherlands"),
    play("24", "shot-blocked", 2, "Attempt blocked. Assisted by Wide Player with a cross following a corner.", "Netherlands")];
  box.rosters = [{homeAway:"home", roster:[{athlete:{displayName:"Wide Player"},position:{abbreviation:"LW"}}]}];
  const row = readCountMatch(game, box, "Uluslar Ligi");
  assert.deepEqual(row.firstHalfByTeam, [1, 0]);
  assert.deepEqual(row.blocks, [0, 2]);
  assert.deepEqual(row.firstHalfBlocks, [0, 1]);
  assert.deepEqual(row.crossChances, [{team:0, player:"Wide Player", wide:true, period:1}]);
  assert.deepEqual(row.directCrossCorners, [{team:0, period:1}]);
  const home = cornerForm([{id:row.id, side:0, stats:row}], true);
  const away = cornerForm([{id:row.id, side:1, stats:row}], true);
  assert.deepEqual(away.corners, [[0, 1]]);
  assert.deepEqual(home.crosses, []);
  assert.equal(recentCornerEstimate(home, away), null);
  const five = Array.from({length:5}, () => [4, 4]);
  const base = {corners:five, crosses:[], blocks:[], leaders:[], directCrossCorners:0};
  assert.deepEqual(recentCornerEstimate(base, base), {lambda:8,base:8});
  const withBlocks = {...base, blocks:Array.from({length:5}, () => [8, 2])};
  const estimate = recentCornerEstimate(withBlocks, withBlocks);
  assert.ok(estimate.lambda > estimate.base && estimate.lambda < estimate.base * 1.08);
});

test("opaque action IDs preserve reconciled corners and blocks without accepting conflicts or missing totals", () => {
  // Synthetic schema regression; these are not observed statistics from a real match.
  const game = event("1234", "2026-10-01T18:45Z");
  const box = summary(game);
  for (const row of box.boxscore.teams) {
    row.statistics.find(stat => stat.name === "wonCorners").displayValue = "1";
    row.statistics.push({name: "blockedShots", displayValue: "1"});
  }
  const play = (id, type, period, text, name) => ({play: {id, type: {type}, period: {number: period}, text, team: {displayName: name}}});
  const homeCorner = play("corner:401234567:12345678901234", "corner-awarded", 1, "Corner, Netherlands.", "Greece");
  const awayCorner = play("corner_401234567-12345678901235", "corner-awarded", 2, "Corner, Greece.", "Netherlands");
  const homeShot = play("block:401234567:12345678901236", "shot-blocked", 1, "Attempt blocked.", "Netherlands");
  const awayShot = play("block_401234567-12345678901237", "shot-blocked", 2, "Attempt blocked.", "Greece");
  const entries = [{text: "First Half begins."}, {text: "Second Half begins."}, homeCorner, awayCorner, homeShot, awayShot];
  box.commentary = [...entries, homeCorner, homeShot];
  const read = () => readCountMatch(game, box, "Synthetic schema fixture");
  assert.equal(read().cornersFirstHalf, 1);
  assert.deepEqual(read().firstHalfByTeam, [1, 0]);
  assert.deepEqual(read().firstHalfBlocks, [0, 1]);
  box.commentary = [...entries, {...homeCorner, play: {...homeCorner.play, period: {number: 2}}}];
  assert.equal(read().cornersFirstHalf, null);
  assert.equal(read().firstHalfByTeam, null);
  box.commentary = entries.slice(1);
  assert.equal(read().cornersFirstHalf, null);
  box.commentary = entries;
  box.boxscore.teams[1].statistics.find(stat => stat.name === "wonCorners").displayValue = "";
  assert.equal(read().cornersFirstHalf, null);
  box.boxscore.teams[1].statistics.find(stat => stat.name === "wonCorners").displayValue = "1";
  for (const invalid of ["", "invalid/id", "a".repeat(101)]) {
    box.commentary = entries.map(entry => entry === homeCorner ? {...homeCorner, play: {...homeCorner.play, id: invalid}} : entry);
    assert.equal(read().cornersFirstHalf, null);
    box.commentary = entries.map(entry => entry === homeShot ? {...homeShot, play: {...homeShot.play, id: invalid}} : entry);
    assert.equal(read().firstHalfBlocks, null);
  }
});

test("last-five API verifies card keyEvents even when commentary is absent and retry bypasses cached summaries",async t=>{
  // Synthetic provider schema regression, not actual Portugal/Denmark results.
  t.mock.method(Date,"now",()=>Date.parse("2026-11-15T12:00:00Z"));
  const current=event("777777","2026-11-15T18:45Z","STATUS_SCHEDULED");
  const games=Array.from({length:5},(_,i)=>event(String(700000+i),`2026-10-${String(10+i).padStart(2,'0')}T18:45Z`));
  let summaries=0;
  t.mock.method(globalThis,"fetch",async url=>{
    const path=new URL(url);
    if(path.pathname.endsWith('/scoreboard'))return Response.json({events:[current]});
    if(path.pathname.endsWith('/schedule'))return Response.json({events:games});
    const game=games.find(row=>row.id===path.searchParams.get('event'));
    summaries++;
    const data=summary(game);
    data.keyEvents=[
      {id:'early:'+game.id,type:{type:'yellow-card'},period:{number:1},team:{id:'449'}},
      {id:'late:'+game.id,type:{type:'yellow-card'},period:{number:2},team:{id:'455'}},
    ];
    data.boxscore.teams.forEach((row,side)=>{
      row.statistics.find(stat=>stat.name==='yellowCards').displayValue='1';
      row.statistics.push({name:'shotsOnTarget',displayValue:side?'4':'2'});
    });
    return Response.json(data);
  });
  const params=new URLSearchParams({league:'UEFA_1_nations-league',home:'Hollanda',away:'Yunanistan',kickoff:current.date,refresh:'1',shots:'1'});
  const run=async()=>await(await GET(new Request('https://example.test/api/match-count-history?'+params))).json();
  const data=await run();
  assert.deepEqual(data.recent.map(rows=>rows.length),[5,5]);
  assert.ok(data.recent.flat().every(row=>row.stats.cardsFirstHalf===1&&row.stats.cardsFirstHalfDetails.source==='keyEvents'));
  assert.deepEqual(data.shotForm.map(rows=>rows.map(row=>[row.side,row.count])),
    [Array.from({length:5},()=>[0,2]),Array.from({length:5},()=>[1,4])]);
  assert.equal(data.finalShots,undefined);
  assert.equal(summaries,5);
  await run();
  assert.equal(summaries,10);
});
