import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const {outputFiles}=await build({entryPoints:['app/basketball/model.ts'],bundle:true,platform:'node',format:'esm',write:false});
const {scheduleMargin,restEdge,parseDay,turkeyDay,parseGame,form,project,readBoard}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const now=Date.parse('2026-12-15T17:40:00Z'),target='2026-12-16T01:00:00Z';
function raw(id,date=target,final=false,h='5',a='24',hp=119,ap=106){
 const status={type:final?{state:'post',name:'STATUS_FINAL',completed:true}:{state:'pre',name:'STATUS_SCHEDULED',completed:false}};
 return {id:String(id),date,season:{type:2},status,competitions:[{status,competitors:[
   {homeAway:'away',team:{id:a,displayName:'Away '+a},score:final?{value:ap}:'0'},
   {homeAway:'home',team:{id:h,displayName:'Home '+h},score:final?{value:hp}:'0'}
 ]}]};
}
const past=Array.from({length:8},(_,i)=>raw(i+10,new Date(now-(i+1)*86400000).toISOString(),true));
const fixture=parseGame(raw(1));
test('Turkey dates handle NBA midnight rollover and reject invalid dates',()=>{
 assert.equal(turkeyDay(Date.parse('2026-12-15T21:00:00Z')),'2026-12-16');
 assert.equal(parseDay('2026-12-16'),Date.parse('2026-12-15T21:00:00Z'));
 assert.ok(Number.isNaN(parseDay('2026-02-30')));
});
test('pregame zero placeholders are not scores and cancelled or ambiguous finals fail closed',()=>{
 assert.equal(fixture.score,null);
 const final=raw(2,target,true,'5','24',0,0);
 assert.equal(parseGame(final).state,'unknown');
 assert.equal(parseGame(final).score,null);
 final.competitions[0].status={type:{state:'pre',name:'STATUS_POSTPONED'}};
 assert.equal(parseGame(final).state,'postponed');
});
test('model ignores ongoing, recent incompletable, duplicate and future matches; no retroactive preview',()=>{
 const history=past.map(x=>parseGame(x));
 const extra=[parseGame(raw(301,target,true)),parseGame(raw(302,new Date(now-60000).toISOString(),true)),history[0],fixture];
 assert.deepEqual(form('5',[...history,...extra],now,'1'),form('5',history,now,'1'));
 const p=project(fixture,history,history,now);
 assert.equal(p.homeForm.games,8);
 assert.ok(p.homeChance>.5&&Math.abs(p.homeChance+p.awayChance-1)<1e-12);
 assert.equal(project(fixture,history.slice(0,4),history,now),null);
 assert.equal(project(fixture,history,history,Date.parse(fixture.tipoff)),null);
 assert.equal(project({...fixture,state:'live'},history,history,now),null);
 assert.ok(project({...fixture,neutral:true},history,history,now).homeChance<p.homeChance);
});
test('board selects only Turkey date, uses source team IDs, and surfaces partial errors',async()=>{
 const calls=[];
 const req=async u=>{calls.push(u);
  if(u.includes('scoreboard'))return Response.json({events:u.endsWith('20261215')?[raw(1),raw(2,'2026-12-15T17:00:00Z')]:[]});
  const id=u.match(/teams\/(\d+)/)[1];
  return Response.json({team:{id},season:{year:2027,type:2},events:past});
 };
 const a=await readBoard('2026-12-16',now,req);
 assert.equal(a.games.length,1);assert.ok(a.games[0].projection);assert.equal(a.partial,false);
 assert.ok(calls.some(u=>u.includes('dates=20261215')));
 assert.ok(calls.some(u=>u.includes('dates=20261216')));
 const b=await readBoard('2026-12-16',now,u=>u.includes('teams/24')?Promise.resolve(new Response(null,{status:502})):req(u));
 assert.equal(b.partial,true);assert.equal(b.games[0].projection,null);
 await assert.rejects(readBoard('2026-12-16',now,async()=>new Response(null,{status:503})),/unavailable/);
});

test('learned winner and margin use matching pregame forms while preserving the existing total',()=>{
 const history=past.map(x=>parseGame(x));
 const result=project(fixture,history,history,now);
 assert.equal(result.method,'validated-form');
 const margin=15.47860882643468, base=0.9059020667768001;
 const prob=1/(1+Math.exp(-(.75*Math.log(base/(1-base))+.25*(.21562084+11*(.10837499+.06871743)))));
 // Reference scores are produced independently from the released coefficients.
 assert.ok(Math.abs(result.expectedMargin-margin)<1e-10);
 assert.ok(Math.abs(result.homeChance-prob)<1e-10);
 assert.ok(Math.abs(result.homePoints+result.awayPoints-226.0)<1e-10);
 assert.ok(Math.abs(result.homePoints-result.awayPoints-result.expectedMargin)<1e-10);
 const thresholds=result.pointThresholds.total;
 assert.deepEqual(thresholds.map(t=>t.points),[210.5,220.5,230.5]);
 assert.ok(thresholds.every((t,i)=>t.chance>=0&&t.chance<=1&&(!i||t.chance<=thresholds[i-1].chance)));
 assert.ok(result.pointThresholds.homeBySix>=0&&result.pointThresholds.homeBySix<=1);
 assert.ok(result.totalInterval[0]<226.0&&result.totalInterval[1]>226.0);
 const neutral=project({...fixture,neutral:true},history,history,now);
 assert.equal(neutral.method,undefined);
 assert.equal(neutral.expectedMargin,undefined);
 assert.equal(neutral.pointThresholds,undefined);
 const plus=Date.parse(fixture.tipoff);
 const unavailable=past.map(x=>({...parseGame(x),tipoff:new Date(plus-1000).toISOString()}));
 assert.equal(project(fixture,unavailable,unavailable,now),null);
});

test('NBA Cup championship is listed but not forecast or used to train form',()=>{
 const cup=raw(442,target,true);
 cup.competitions[0].notes=[{headline:'NBA Cup Championship'}];
 assert.equal(parseGame(cup).regular,false);
 assert.equal(parseGame(cup).state,'final');
 cup.competitions[0].notes=[{headline:'NBA Cup Group Play'}];
 assert.equal(parseGame(cup).regular,true);
 const notReg=raw(443,target,true);
 delete notReg.season;
 notReg.seasonType={id:'3'};
 assert.equal(parseGame(notReg,true).regular,false);
});

test('short rest changes margin in the right direction and win probability without repricing the total',()=>{
 const start=Date.parse(target),hour=3600000;
 const history=past.slice(1).map(x=>parseGame(x));
 const back=hours=>[{...history[0],id:'999992',tipoff:new Date(start-hours*hour).toISOString()}];
 assert.equal(restEdge(fixture,back(24),back(48),now),-1);
 assert.equal(restEdge(fixture,back(48),back(24),now),1);
 assert.equal(restEdge(fixture,back(24),back(24),now),0);
 assert.equal(restEdge(fixture,back(24),[],now),0);
 assert.equal(restEdge(fixture,back(24),back(48),start-25*hour),0);
 assert.equal(restEdge({...fixture,neutral:true},back(24),back(48),now),0);
 const result=h=>project(fixture,[...history,...back(h)],history,now);
 const a=result(24),b=result(48);
 assert.ok(a.homeChance<b.homeChance);
 assert.deepEqual(a.pointThresholds.total,b.pointThresholds.total);
 assert.ok(Math.abs(a.expectedMargin-b.expectedMargin+2)<1e-8);
});

test('schedule ratings use only recent pregame snapshots and known team IDs',()=>{
 const edge=scheduleMargin(fixture,now);
 assert.ok(Number.isFinite(edge));
 assert.equal(scheduleMargin({...fixture,neutral:true},now),null);
 assert.equal(scheduleMargin({...fixture,away:{id:'99'}},now),null);
 assert.equal(scheduleMargin(fixture,Date.parse(target)),null);
 assert.equal(scheduleMargin(fixture,now-16*86400000),null);
 assert.equal(scheduleMargin({...fixture,home:fixture.away,away:fixture.home},now),4-edge);
 const side=home=>past.map((g,i)=>parseGame(raw(i+10,g.date,true,home?'5':String(10+i),home?String(10+i):'24')));
 const prediction=project(fixture,side(true),side(false),now);
 const weight=.5*(1-8/30);
 assert.ok(Math.abs(prediction.expectedMargin-((1-weight)*15.47860882643468+weight*edge))<1e-8);
});

test('NBA Cup championships never enter the regular sample when the notes are missing',()=>{
 for(const id of ['401607495','401734908','401809839','401909456']){
  assert.equal(parseGame(raw(id),true).regular,false);
 }
});

test('220.5 and 230.5 use longer history while the 210.5 calibration stays unchanged',()=>{
 const rows=Array.from({length:21},(_,i)=>parseGame(raw(i+100,new Date(now-(i+1)*86400000).toISOString(),true,'5','24',i<10?115:125,i<10?113:123)));
 const short=project(fixture,rows.slice(0,10),rows.slice(0,10),now);
 const long=project(fixture,rows,rows,now);
 assert.equal(short.homePoints+short.awayPoints,228);
 assert.equal(long.homePoints+long.awayPoints,233);
 assert.deepEqual(long.pointThresholds.total[0],short.pointThresholds.total[0]);
 assert.ok(long.pointThresholds.total[1].chance>short.pointThresholds.total[1].chance);
 assert.ok(long.pointThresholds.total[2].chance>short.pointThresholds.total[2].chance);
 assert.ok(Math.abs(long.pointThresholds.total[2].chance-.552341)<.0001);
 assert.equal(long.pointThresholds.total[2].chance,project(fixture,rows.slice(0,20),rows.slice(0,20),now).pointThresholds.total[2].chance);
 const incomplete=project(fixture,rows.slice(0,9),rows,now);
 assert.equal(incomplete.homePoints+incomplete.awayPoints,228);
 const corrected=rows.map((r,i)=>i<10?r:{...r,score:[200,190]});
 const odds=project(fixture,corrected,corrected,now).pointThresholds.total;
 assert.ok(odds[0].chance>=odds[1].chance&&odds[1].chance>=odds[2].chance);
});

test('joint scenarios preserve both winners and the total, keeping halftime ties separate',()=>{
 const games=past.map(r=>parseGame(r));
 const pred=project(fixture,games,games,now);
 const s=pred.scenarios;
 const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-10);
 for(const group of [s.half,s.margin,s.total]){
  near(group.reduce((sum,r)=>sum+r[0],0),pred.homeChance);
  near(group.reduce((sum,r)=>sum+r[1],0),pred.awayChance);
  assert.ok(group.flat().every(v=>v>=0&&v<=1));
 }
 assert.ok(s.half[1].every(p=>p>0));
 assert.ok(s.margin[1][0]<=pred.pointThresholds.homeBySix);
 const over=pred.pointThresholds.total[1].chance;
 near(s.total[1][0]+s.total[1][1],over);
 assert.ok(Math.abs(s.total[1][0]-over*pred.homeChance)>1e-6);
 const extra=[parseGame(raw(900,target,true)),games[0],fixture];
 assert.deepEqual(project(fixture,[...games,...extra],games,now).scenarios,s);
 assert.equal(project({...fixture,neutral:true},games,games,now).scenarios,undefined);
});

test('ten game eligibility is bilateral and league data cannot come from the future',async()=>{
 const {outputFiles}=await build({entryPoints:['app/basketball/scenarios.ts'],bundle:true,platform:'node',format:'esm',write:false});
 const {leagueReference,jointForecast}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
 const before=Date.parse('2026-12-14T23:59:59Z');
 assert.equal(leagueReference(before,Date.parse(target)),66159/293);
 assert.equal(leagueReference(now,Date.parse(target)),82472/366);
 assert.equal(leagueReference(now,Date.parse('2027-03-01T02:00Z')),228);
 const history=Array.from({length:20},(_,i)=>parseGame(raw(i+200,new Date(now-(i+1)*86400000).toISOString(),true)));
 const partial=project(fixture,history.slice(0,9),history,now);
 const ten=project(fixture,history.slice(0,10),history,now);
 assert.equal(partial.pointThresholds.total[1].chance,project(fixture,history.slice(0,9),history,before).pointThresholds.total[1].chance);
 assert.notEqual(ten.pointThresholds.total[1].chance,project(fixture,history.slice(0,10),history,before).pointThresholds.total[1].chance);
 for(const p of [0,.01,.5,.99,1])for(const q of [0,.01,.5,.99,1]){
  const {total}=jointForecast(p,q,p*.7,-1);
  assert.ok(total.flat().every(v=>v>=0&&v<=1));
  assert.ok(Math.abs(total[1][0]+total[1][1]-q)<1e-10);
 }
});

test('first-half total uses only Q1 and Q2 of completed games and omits unsupported forecasts',()=>{
 const games=past.map(row=>{
  const copy=structuredClone(row);
  for(const team of copy.competitions[0].competitors)
   team.linescores=[{period:1,value:27},{period:2,value:24},{period:5,value:8}];
  return parseGame(copy);
 });
 assert.deepEqual(project(fixture,games,games,now).halfForecast,{points:102});
 const direct=project(fixture,games,past.map(x=>parseGame(x)),now);
 assert.equal(direct.halfForecast,undefined);
 const varied=games.map((g,i)=>({...g,halfTotal:i<4?100:120}));
 const quote={line:110.5,over:1.5,under:3,observedAt:now};
 assert.deepEqual(project(fixture,varied,varied,now,quote).halfForecast,{points:113,quote});
});
