import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

async function load(path,suffix="") {
  const {outputFiles}=await build({entryPoints:[new URL(path,import.meta.url).pathname],bundle:true,platform:"node",format:"esm",write:false});
  return import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64")+"#"+suffix);
}
const {playerForecasts}=await load("../app/analysis/match-insights.ts");
// Synthetic fixtures validate calculation and data handling, not real player performance.
const player=(id,shots,minutes=90)=>({athlete:{id,displayName:"Player "+id},starter:true,
  subbedOut:minutes<90,plays:minutes<90?[{substitution:true,clock:{displayValue:minutes+"'"}}]:[],
  stats:shots===null?[]:[{name:"shotsOnTarget",value:shots}]});
const fullRoster=players=>[...players,...Array.from({length:11-players.filter(p=>p.starter).length},(_,i)=>({
  ...player("padding-"+i,0),position:{abbreviation:i===0?"G":"D"},
}))];
const addStarter=(roster,p)=>{roster.splice(roster.findIndex(row=>row.athlete.id.startsWith("padding-")),1);roster.push(p);};
const summary=(id,date,roster,status="STATUS_FULL_TIME")=>({header:{id,competitions:[{date,status:{type:{name:status}},competitors:[
  {homeAway:"home",team:{id:"1",displayName:"Team A"}},{homeAway:"away",team:{id:"2",displayName:"Team B"}},
]}]},rosters:[{team:{id:"1"},roster:fullRoster(roster)}]});
const history=()=>[2,0,3,1,2].map((shots,i)=>summary(String(100000+i),`2026-10-${20-i}T18:00:00Z`,[player("7",shots)]));

test("1+, 2+ and 3+ use exact Poisson tails and retain all five source records including zero",()=>{
  const {predictions:[p],leader}=playerForecasts(history(),{},"1");
  const lambda=(8+.5)/(450+90)*90;
  const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-12);
  close(p.expected,lambda);
  close(p.atLeastOne,1-Math.exp(-lambda));
  close(p.atLeastTwo,1-Math.exp(-lambda)*(1+lambda));
  close(p.atLeastThree,1-Math.exp(-lambda)*(1+lambda+lambda**2/2));
  assert.ok(p.atLeastOne>p.atLeastTwo&&p.atLeastTwo>p.atLeastThree&&p.atLeastThree>0);
  assert.deepEqual(p.history.map(row=>row.shots),[2,0,3,1,2]);
  assert.equal(p.history[0].match,"Team A – Team B");
  assert.deepEqual(leader,{name:"Player 7",shots:8});
});

test("a missing one of the latest five or a missing played-player statistic never becomes zero or an older replacement",()=>{
  const rows=history();
  rows[1]=null;
  const result=playerForecasts([...rows,...history()],{},"1");
  assert.equal(result.matches,5);
  assert.equal(result.available,4);
  assert.equal(result.predictions.length,0);
  const missingStat=history();missingStat[1].rosters[0].roster[0].stats=[];
  assert.equal(playerForecasts(missingStat,{},"1").predictions.length,0);
  const extraTime=history();extraTime[1].header.competitions[0].status.type.name="STATUS_FINAL_AET";
  assert.equal(playerForecasts(extraTime,{},"1").predictions.length,0);
});

test("ranking uses total shots, while probabilities use playing minutes; nonappearances stay null",()=>{
  const rows=history();
  rows.forEach(row=>addStarter(row.rosters[0].roster,player("9",1,30)));
  const result=playerForecasts(rows,{},"1");
  assert.deepEqual(result.predictions.map(p=>p.id),["7","9"]);
  const absence=history();absence.slice(0,3).forEach(row=>addStarter(row.rosters[0].roster,player("9",1)));
  const p=playerForecasts(absence,{},"1").predictions.find(p=>p.id==="9");
  assert.equal(p.games,3);assert.equal(p.history[4].shots,null);
  const current={rosters:[{team:{id:"1"},roster:Array.from({length:11},(_,i)=>({starter:true,athlete:{id:String(i===0?9:i+20),displayName:"Player "+(i===0?9:i+20)}}))}]};
  const confirmed=playerForecasts(rows,current,"1");
  assert.equal(confirmed.confirmed,true);assert.deepEqual(confirmed.predictions.map(p=>p.id),["9"]);
  const [starter]=confirmed.predictions;
  const shape=5.5,exposure=(150+90)/30;
  const zero=(exposure/(exposure+1))**shape;
  const one=zero*shape/(exposure+1);
  const two=one*(shape+1)/(2*(exposure+1));
  assert.ok(Math.abs(starter.expected-shape/exposure)<1e-12);
  assert.ok(Math.abs(starter.atLeastOne-(1-zero))<1e-12);
  assert.ok(Math.abs(starter.atLeastTwo-(1-zero-one))<1e-12);
  assert.ok(Math.abs(starter.atLeastThree-(1-zero-one-two))<1e-12);
  assert.equal(confirmed.leader.name,"Player 7");
});

test("stoppage-time substitution clocks are parsed and missing minutes suppress a forecast",()=>{
  const rows=history();
  rows.forEach(row=>{const p=row.rosters[0].roster[0];p.subbedOut=true;p.plays=[{substitution:true,clock:{displayValue:"45'+3'"}}];});
  assert.equal(playerForecasts(rows,{},"1").predictions[0].minutes,48);
  rows[0].rosters[0].roster[0].plays=[];
  assert.equal(playerForecasts(rows,{},"1").predictions.length,0);
});

test("dismissal minutes are verified instead of treating missing clocks as a full match",()=>{
  const known=history();
  known.forEach(row=>row.rosters[0].roster[0].plays=[{redCard:true,clock:{displayValue:"60'"}}]);
  const p=playerForecasts(known,{},"1").predictions[0];
  assert.equal(p.minutes,60);
  assert.deepEqual(p.history.map(row=>row.minutes),[60,60,60,60,60]);
  for(const plays of [
    [{redCard:true}],
    [{redCard:true,clock:{displayValue:"unknown"}}],
    [{redCard:true,clock:{displayValue:"60'"}},{redCard:true,clock:{displayValue:"70'"}}],
    [{redCard:true,clock:{displayValue:"60'"}},{redCard:true}],
  ]){
    const rows=history();rows[0].rosters[0].roster[0].plays=plays;
    assert.equal(playerForecasts(rows,{},"1").predictions.length,0);
  }
});

test("ambiguous substitution events cannot supply a guessed playing duration",()=>{
  for(const changes of [
    [{substitution:true,clock:{displayValue:"60'"}},{substitution:true}],
    [{substitution:true,clock:{displayValue:"60'"}},{substitution:true,clock:{displayValue:"70'"}}],
    [{substitution:true,clock:{displayValue:"unknown"}}],
  ]){
    const rows=history();
    Object.assign(rows[0].rosters[0].roster[0],{subbedOut:true,plays:changes});
    assert.equal(playerForecasts(rows,{},"1").predictions.length,0);
  }
  const valid=history();
  valid.forEach(row=>{
    const roster=row.rosters[0].roster;
    roster.push(player("replacement",0,60));
    const target=roster[0];target.starter=false;target.subbedIn=true;
    target.plays=[{substitution:true,clock:{displayValue:"60'"}}];
  });
  const p=playerForecasts(valid,{},"1").predictions[0];
  assert.equal(p.minutes,30);assert.equal(p.games,5);
});

test("impossible or conflicting player event clocks never become verified minutes",()=>{
  for(const clock of ["999'","91'","20'+5'","45'+0'","90'+31'"]){
    const rows=history();rows[0].rosters[0].roster[0].plays=[{redCard:true,clock:{displayValue:clock}}];
    assert.equal(playerForecasts(rows,{},"1").predictions.length,0,clock);
  }
  for(const play of [
    {redCard:true,clock:{displayValue:"20'"},period:{number:2}},
    {redCard:true,clock:{displayValue:"45'+3'"},period:{number:2}},
    {redCard:true,clock:{displayValue:"90'"},period:{number:3}},
  ]){
    const rows=history();rows[0].rosters[0].roster[0].plays=[play];
    assert.equal(playerForecasts(rows,{},"1").predictions.length,0);
  }
  const exits=history();
  Object.assign(exits[0].rosters[0].roster[0],{subbedOut:true,plays:[
    {substitution:true,clock:{displayValue:"60'"}},{redCard:true,clock:{displayValue:"70'"}},
  ]});
  assert.equal(playerForecasts(exits,{},"1").predictions.length,0);
});

test("a partial historical roster cannot establish a player's nonappearance or complete five-match window",()=>{
  const partial=history();
  partial[0].rosters[0].roster=partial[0].rosters[0].roster.slice(0,3);
  let result=playerForecasts(partial,{},"1");
  assert.equal(result.available,4);assert.equal(result.predictions.length,0);
  const omitted=history();omitted[0].rosters[0].roster=omitted[0].rosters[0].roster.slice(1);
  result=playerForecasts(omitted,{},"1");
  assert.equal(result.available,4);assert.equal(result.predictions.length,0);
  const duplicate=history();duplicate[0].rosters[0].roster[10]=duplicate[0].rosters[0].roster[9];
  assert.equal(playerForecasts(duplicate,{},"1").predictions.length,0);
});

test("API merges competitions and seasons before selecting the exact five, keeps missing summaries and excludes future matches",async t=>{
  const {GET}=await load("../app/api/match-insights/route.ts","api1");
  t.mock.method(Date,"now",()=>Date.parse("2026-11-14T10:00:00Z"));
  const kickoff="2026-11-15T18:00:00Z";
  const event=(id,date,slug="eng.1")=>({id,date,league:{slug},competitions:summary(id,date,[]).header.competitions});
  const current=event("999999",kickoff);
  const records=Array.from({length:6},(_,i)=>event(String(100000+i),`2026-11-${String(13-i).padStart(2,"0")}T18:00:00Z`,i===1?"uefa.champions":"eng.1"));
  const requested=[];
  let missing=true;
  t.mock.method(globalThis,"fetch",async input=>{
    const url=new URL(String(input)),path=url.pathname;
    if(path.endsWith("/scoreboard"))return Response.json({events:[current]});
    if(path.endsWith("/schedule"))return Response.json({events:[...records,event("888888","2026-11-16T18:00:00Z")]});
    const id=url.searchParams.get("event");requested.push({id,path});
    if(missing&&id==="100002")return new Response("missing",{status:404});
    const data=summary(id,id==="999999"?kickoff:records.find(row=>row.id===id).date,[player("7",2)]);
    data.rosters.push({team:{id:"2"},roster:fullRoster([player("8",1)])});
    return Response.json(data);
  });
  const response=await GET(new Request("https://test/api/match-insights?"+new URLSearchParams({league:"ENG_1_premier-league",home:"Team A",away:"Team B",kickoff})));
  const data=await response.json();
  assert.equal(data.status,"ready");assert.equal(data.players[0].length,0);
  assert.deepEqual(data.playerWindows[0],{matches:5,available:4,leader:{name:"Player 7",shots:8}});
  assert.equal(requested.some(row=>row.id==="100005"||row.id==="888888"),false);
  // The all-competition calendar supplies the Champions League summary endpoint.
  assert.ok(requested.some(row=>row.id==="100001"&&row.path.includes("uefa.champions")));
  missing=false;
  const complete=await load("../app/api/match-insights/route.ts","api2");
  const full=await (await complete.GET(new Request("https://test/api/match-insights?"+new URLSearchParams({league:"ENG_1_premier-league",home:"Team A",away:"Team B",kickoff})))).json();
  assert.deepEqual(full.playerWindows.map(row=>row.available),[5,5]);
  assert.deepEqual(full.players.map(rows=>rows[0].recentShots),[10,5]);
  assert.ok(full.players[0][0].atLeastThree>full.players[1][0].atLeastThree);
  assert.equal(full.players[0][0].history.length,5);
});

test("confirmed lineup is returned once as eleven named players even when shots are unavailable",()=>{
 const roster=Array.from({length:11},(_,i)=>({starter:true,athlete:{id:String(i),displayName:"Player "+i}}));
 const current={rosters:[{team:{id:"1"},roster}]};
 const result=playerForecasts([],current,"1");
 assert.equal(result.squad.length,11);assert.equal(new Set(result.squad.map(p=>p.id)).size,11);
 assert.equal(result.predictions.length,0);
 assert.equal(playerForecasts([],{rosters:[{team:{id:"1"},roster:roster.slice(0,10)}]},"1").squad.length,0);
});

test("duplicate source players and shot-stat fields cannot inflate shot observations",()=>{
 const duplicate=history();duplicate[0].rosters[0].roster.push({...duplicate[0].rosters[0].roster[0]});
 const result=playerForecasts(duplicate,{},"1");assert.equal(result.predictions.length,0);assert.equal(result.leader.shots,6);
 const conflict=history();conflict[0].rosters[0].roster[0].stats.push({name:"shotsOnTarget",value:20});
 assert.equal(playerForecasts(conflict,{},"1").predictions.length,0);
 const ambiguous=history();ambiguous[0].rosters.push({...ambiguous[0].rosters[0]});
 assert.equal(playerForecasts(ambiguous,{},"1").predictions.length,0);
});

test("a confirmed lineup requires exactly eleven starter rows and unique team roster",()=>{
 const eleven=Array.from({length:11},(_,i)=>({starter:true,athlete:{id:String(i),displayName:"Player "+i}}));
 for(const rosters of [
  [{team:{id:"1"},roster:[...eleven,eleven[0]]}],
  [{team:{id:"1"},roster:eleven},{team:{id:"1"},roster:eleven}],
  [{team:{id:"1"},roster:[...eleven.slice(0,10),{starter:true,athlete:{id:"10"}}]}],
  [{team:{id:"1"},roster:[...eleven.slice(0,10),{starter:true,athlete:{id:"",displayName:"Unknown"}}]}],
 ]){
  const result=playerForecasts([],{rosters},"1");assert.equal(result.confirmed,false);assert.deepEqual(result.squad,[]);
 }
});
