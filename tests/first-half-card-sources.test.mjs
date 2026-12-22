import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles}=await build({entryPoints:[new URL("../app/analysis/count-history.ts",import.meta.url).pathname],
  bundle:true,platform:"node",format:"esm",write:false});
const {verifyFirstHalfCards,firstHalfCards,readCountMatch,cardEventPeriod}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

// Synthetic schema fixtures, not observed scores from any real match.
// Independent ESPN Site v2 schema: https://py.sportsdataverse.org/docs/wc/reference/site
// key_events documents id, type_slug, period, team_id, clock and athlete_id.
const ids=["100","200"];
const play=(id,type,period,team)=>({id,type:{type},period:{number:period},team:{id:team}});
const early=play("card:401234567:12345678901234","yellow-card",1,"100");
early.clock={displayValue:"45'+3'",value:2880};
const late=play("late","yellow-card",2,"200");
const markers=[{text:"First Half begins."},{text:"Second Half begins."}];

test("keyEvents verifies first-half cards without requiring commentary or half-start markers",()=>{
  const result=verifyFirstHalfCards({keyEvents:[early,late]},[1,1],[0,0],ids);
  assert.deepEqual(result,{value:1,source:"keyEvents",eventCount:2});
  assert.equal(firstHalfCards({keyEvents:[late,early,early]},[1,1],[0,0],ids),1);
});

test("an incomplete commentary stream cannot invalidate a reconciled keyEvents timeline",()=>{
  const result=verifyFirstHalfCards({keyEvents:[early,late],commentary:[{play:late}]},[1,1],[0,0],ids);
  assert.equal(result.value,1);
  assert.equal(result.source,"keyEvents");
});

test("complete commentary remains a verified fallback, and conflicts between complete sources are rejected",()=>{
  const commentary=[...markers,{play:early},{play:late}];
  const fallback=verifyFirstHalfCards({keyEvents:[late],commentary},[1,1],[0,0],ids);
  assert.equal(fallback.value,1);
  assert.equal(fallback.source,"commentary");
  const changed={...early,period:{number:2},clock:undefined};
  const conflict=verifyFirstHalfCards({keyEvents:[changed,late],commentary},[1,1],[0,0],ids);
  assert.equal(conflict.value,null);
  assert.equal(conflict.reason,"conflicting-sources");
});

test("missing, ambiguous second-yellow and mismatched totals stay unverified with a reason",()=>{
  assert.equal(verifyFirstHalfCards({},[0,0],[0,0],ids).value,null);
  assert.equal(verifyFirstHalfCards({keyEvents:[early]},null,[0,0],ids).reason,"missing-card-totals");
  assert.equal(verifyFirstHalfCards({keyEvents:[early]},[1,1],[0,0],ids).reason,"card-total-mismatch");
  assert.equal(verifyFirstHalfCards({keyEvents:[play("second","second-yellow-card",1,"100")]},[1,0],[1,0],ids).reason,"unsupported-card-convention");
  assert.equal(verifyFirstHalfCards({keyEvents:[early,{...early,period:{number:2},clock:undefined}]},[1,0],[0,0],ids).reason,"conflicting-card-event");
  assert.equal(verifyFirstHalfCards({keyEvents:[{...early,team:{id:"999"}}]},[1,0],[0,0],ids).reason,"invalid-card-event");
});

test("explicit team names may resolve missing team IDs but never override conflicting IDs",()=>{
  const header={competitions:[{competitors:[
    {homeAway:"home",team:{id:"100",displayName:"Portugal"}},
    {homeAway:"away",team:{id:"200",displayName:"Denmark"}},
  ]}]};
  const named={...early,type:{text:"Yellow Card"},team:{displayName:"Portugal"}};
  assert.equal(firstHalfCards({header,keyEvents:[named]},[1,0],[0,0],ids),1);
  assert.equal(firstHalfCards({header,keyEvents:[{...named,team:{id:"999",displayName:"Portugal"}}]},[1,0],[0,0],ids),null);
});

test("readCountMatch uses keyEvents and exposes provenance without redefining full-match card counts",()=>{
  const competitors=ids.map((id,index)=>({homeAway:index?"away":"home",team:{id,displayName:index?"Denmark":"Portugal"}}));
  const game={id:"123456",date:"2026-10-01T18:45:00Z",competitions:[{date:"2026-10-01T18:45:00Z",competitors,status:{type:{name:"STATUS_FULL_TIME"}}}]};
  const data={header:{id:game.id,competitions:game.competitions},keyEvents:[early,late],
    boxscore:{teams:competitors.map(row=>({...row,statistics:[{name:"yellowCards",displayValue:"1"},{name:"redCards",displayValue:"0"}]}))}};
  const result=readCountMatch(game,data,"Synthetic schema fixture");
  assert.equal(result.cardsFirstHalf,1);
  assert.equal(result.cardsFirstHalfDetails.source,"keyEvents");
  assert.deepEqual(result.yellow,[1,1]);
  assert.deepEqual(result.red,[0,0]);
  data.header.competitions[0].status.type.name="STATUS_FINAL_AET";
  assert.equal(readCountMatch(game,data,"Synthetic schema fixture"),null);
});

test("all-zero boxscore placeholders cannot turn an unrelated key event into verified zero cards",()=>{
  const goal=play("goal","goal",1,"100");
  const boxscore={teams:ids.map(id=>({team:{id},statistics:[{name:"totalShots",displayValue:"0"},{name:"possessionPct",displayValue:"0"}]}))};
  const data={keyEvents:[goal],boxscore};
  assert.equal(verifyFirstHalfCards(data,[0,0],[0,0],ids).reason,"unverified-zero");
  boxscore.teams[1].statistics[0].displayValue="3";
  assert.equal(verifyFirstHalfCards(data,[0,0],[0,0],ids).value,0);
  boxscore.teams[1].statistics[0].displayValue="0";
  const complete={...data,commentary:markers};
  const result=verifyFirstHalfCards(complete,[0,0],[0,0],ids);
  assert.equal(result.value,0);
  assert.equal(result.source,"commentary");
});

test("explicit soccer display clocks can supply missing periods without using elapsed seconds",()=>{
  const clock=displayValue=>({id:"clock-card",type:{type:"yellow-card"},team:{id:"100"},clock:{displayValue,value:2880}});
  assert.equal(cardEventPeriod(clock("19'")),1);
  assert.equal(cardEventPeriod(clock("45'+3'")),1);
  assert.equal(cardEventPeriod(clock("45+3")),1);
  assert.equal(cardEventPeriod(clock("46'")),2);
  assert.equal(cardEventPeriod(clock("67'")),2);
  assert.equal(cardEventPeriod(clock("90'+2'")),2);
  assert.equal(cardEventPeriod(clock("45'")),null);
  assert.equal(cardEventPeriod({...clock("45'"),period:{number:1}}),1);
  assert.equal(cardEventPeriod({...clock("45'+3'"),period:{number:2}}),null);
  assert.equal(cardEventPeriod({...clock("67'"),period:{number:1}}),null);
  for (const value of ["91'","95'","46'+2'","45'+0'","45'+99'","45:30","half time"])
    assert.equal(cardEventPeriod(clock(value)),null,value);
  assert.equal(cardEventPeriod({clock:{value:2880}}),null);
  assert.equal(cardEventPeriod({}),null);
  const early=clock("45'+3'"),late={...clock("46'"),id:"late",team:{id:"200"}};
  assert.equal(firstHalfCards({keyEvents:[early,late]},[1,1],[0,0],ids),1);
  assert.equal(firstHalfCards({keyEvents:[{...early,clock:undefined},late]},[1,1],[0,0],ids),null);
  const conflict={...early,period:{number:2}};
  assert.equal(firstHalfCards({keyEvents:[conflict,late],commentary:[...markers,{play:early},{play:late}]},[1,1],[0,0],ids),null);
});

test("an explicit second-yellow dismissal reconciles a box score omitting the prior caution",()=>{
 const card=(id,type,period,side,person,seconds,text)=>({...play(id,type,period,ids[side]),participants:[{athlete:{id:person}}],clock:{value:seconds},text});
 const first=[
  card("1","yellow-card",1,1,"11",743),card("2","yellow-card",1,0,"12",1606),
  card("3","yellow-card",1,0,"13",1890),card("4","yellow-card",1,1,"14",1931)];
 const caution=card("5","yellow-card",2,1,"15",3059);
 const dismissal=card("6","red-card",2,1,"15",3546,"Second yellow card to Player (Away).");
 const late=[
  card("7","yellow-card",2,0,"16",5057),card("8","yellow-card",2,0,"17",5095),
  card("9","yellow-card",2,1,"18",5138)];
 const verify=(e=dismissal,y=[4,3],r=[0,1],prior=caution)=>verifyFirstHalfCards({keyEvents:[e,...late,...first,prior]},y,r,ids);
 assert.deepEqual(verify(),{value:4,source:"keyEvents",eventCount:9});
 assert.equal(verify(dismissal,[4,4]).value,4); // Exact totals still work.
 assert.equal(verify({...dismissal,text:"Player is shown the red card."}).value,null);
 assert.equal(verify({...dismissal,participants:[{athlete:{id:"99"}}]}).value,null);
 assert.equal(verify({...dismissal,clock:{value:3000}}).value,null);
 assert.equal(verify(dismissal,[4,2]).value,null);
 assert.equal(verify(dismissal,[4,3],[0,0]).value,null);
 assert.equal(verify(dismissal,[4,3],[0,1],{...caution,period:{number:1},clock:{value:2400}}).value,5);
});
