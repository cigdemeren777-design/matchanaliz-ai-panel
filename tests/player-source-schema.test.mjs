import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import {build} from "esbuild";

const {outputFiles}=await build({entryPoints:[new URL("../app/analysis/match-insights.ts",import.meta.url).pathname],bundle:true,platform:"node",format:"esm",write:false});
const {readPlayerAppearances,playerForecasts}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const capture=JSON.parse(await readFile(new URL("./fixtures/espn-captured-player-summary.json",import.meta.url),"utf8"));
const fresh=()=>structuredClone(capture.summary);
const player=(summary,id)=>summary.rosters.flatMap(team=>team.roster).find(p=>p.athlete.id===id);
const observation=(summary,id,team="361")=>readPlayerAppearances(summary,team).find(p=>p.id===id);

test("one independently captured historical summary recovers displayValue-only shots and identity-linked substitution minutes",()=>{
  const summary=fresh();
  assert.equal(capture.provenance.type,"independently captured ESPN response excerpt");
  assert.deepEqual(summary.rosters.map(team=>team.roster.filter(p=>p.starter).length),[11,11]);
  assert.ok(summary.rosters.every(team=>team.roster.every(p=>p.plays===undefined)));
  assert.deepEqual(summary.rosters.map(team=>readPlayerAppearances(summary,team.team.id).length),[14,14]);
  assert.deepEqual(observation(summary,"259517"),{id:"259517",name:"Joe Willock",shots:0,minutes:63,starter:true});
  assert.deepEqual(observation(summary,"359651"),{id:"359651",name:"Matias Fernandez-Pardo",shots:0,minutes:27,starter:false});
  assert.equal(observation(summary,"243364","349").shots,4);
  assert.equal(observation(summary,"243364","349").minutes,89);
  // This is one source match, never an invented five-match sample.
  for(const team of summary.rosters){const result=playerForecasts([summary],{},team.team.id);assert.equal(result.matches,1);assert.deepEqual(result.predictions,[]);}
});

test("numeric and display counts must be exact, unique and consistent; blanks never become zero",()=>{
  const summary=fresh(),p=player(summary,"243386"),stat=p.stats.find(s=>s.name==="shotsOnTarget");
  stat.value=1;assert.equal(observation(summary,p.athlete.id).shots,1);
  delete stat.displayValue;assert.equal(observation(summary,p.athlete.id).shots,1);
  for(const displayValue of ["","—","1/2","-1","1.5","NaN"]){
    const copy=fresh();player(copy,p.athlete.id).stats.find(s=>s.name==="shotsOnTarget").displayValue=displayValue;
    assert.equal(observation(copy,p.athlete.id),undefined,displayValue);
  }
  stat.displayValue="2";assert.equal(observation(summary,p.athlete.id),undefined);
  const duplicate=fresh();player(duplicate,p.athlete.id).stats.push({name:"shotsOnTarget",value:1});
  assert.equal(observation(duplicate,p.athlete.id),undefined);
});

test("object substitution flags and their explicit clocks agree with the captured timeline",()=>{
  // Schema conversion is synthetic; underlying match facts remain the captured ones.
  const summary=fresh();
  for(const team of summary.rosters)for(const p of team.roster){
    for(const [key,direction] of [["subbedIn",0],["subbedOut",1]]){
      const didSub=p[key];p[key]={didSub};
      if(didSub){const event=summary.keyEvents.find(e=>e.participants[direction]?.athlete.id===p.athlete.id);p[key].clock=event.clock;p[key].period=event.period;}
    }
  }
  assert.equal(observation(summary,"243386").minutes,90,"didSub:false objects are false flags");
  assert.equal(observation(summary,"259517").minutes,63);
  assert.equal(observation(summary,"359651").minutes,27);
  summary.keyEvents=[];
  assert.equal(observation(summary,"259517").minutes,63,"explicit object clocks work without a timeline");
  player(summary,"259517").subbedOut.clock={displayValue:"64'"};
  summary.keyEvents=fresh().keyEvents;
  assert.equal(observation(summary,"259517"),undefined,"conflicting clock sources suppress observation");
  player(summary,"243386").subbedIn={};
  assert.equal(observation(summary,"243386"),undefined,"malformed flag is not a nonappearance");
});

test("substitution timeline requires team, both athlete IDs, direction, period and one consistent event",()=>{
  for(const mutate of [
    e=>{e.team.id="349";},
    e=>{e.participants[1].athlete.id="unknown";},
    e=>{e.participants.reverse();},
    e=>{delete e.period;},
    e=>{e.clock.displayValue="unknown";},
  ]){
    const summary=fresh(),event=summary.keyEvents.find(e=>e.participants[1].athlete.id==="259517");mutate(event);
    assert.equal(observation(summary,"259517"),undefined);
  }
  const duplicate=fresh(),event=duplicate.keyEvents.find(e=>e.participants[1].athlete.id==="259517");
  duplicate.keyEvents.push(structuredClone(event));assert.equal(observation(duplicate,"259517").minutes,63);
  duplicate.keyEvents.at(-1).clock.displayValue="64'";assert.equal(observation(duplicate,"259517"),undefined);
  const distinct=fresh(),another=structuredClone(distinct.keyEvents.find(e=>e.participants[1].athlete.id==="259517"));
  another.id="distinct-event";distinct.keyEvents.push(another);assert.equal(observation(distinct,"259517"),undefined);
});

test("timeline dismissals need exact identity and agree with explicit red-card statistics",()=>{
  // Red-card events below are synthetic mutations of the attributed capture.
  const summary=fresh(),p=player(summary,"243386");
  const red=p.stats.find(s=>s.name==="redCards");red.displayValue="1";
  assert.equal(observation(summary,p.athlete.id),undefined,"a red count without timing cannot mean ninety minutes");
  summary.keyEvents.push({id:"synthetic-red",type:{type:"red-card"},team:{id:"361"},participants:[{athlete:{id:p.athlete.id}}],period:{number:2},clock:{displayValue:"60'"}});
  assert.equal(observation(summary,p.athlete.id).minutes,60);
  red.displayValue="0";assert.equal(observation(summary,p.athlete.id),undefined,"source count disagrees with dismissal");
  red.displayValue="1";summary.keyEvents.at(-1).team.id="349";assert.equal(observation(summary,p.athlete.id),undefined);
});
