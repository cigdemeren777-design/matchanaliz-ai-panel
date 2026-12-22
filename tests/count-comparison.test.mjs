import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const {outputFiles}=await build({stdin:{resolveDir:new URL("..",import.meta.url).pathname,contents:`
 export * from "./app/analysis/count-comparison.ts";
 export * from "./app/analysis/set-pieces.ts";
 export {leagueTeamCorners} from "./app/analysis/league-count-history.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {allocateCornerTotal,countComparison,leagueTeamCorners,moreThan,over,preferLeagueCornerTotals,setPieceForecast}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const cutoff=Date.parse("2026-11-15T12:00:00Z");
function windows(pair,side=0){return Array.from({length:5},(_,i)=>({id:String(i),kickoff:`2026-11-${String(14-i).padStart(2,"0")}T12:00:00Z`,side,
 stats:{firstHalfByTeam:pair,cornersFirstHalf:pair[0]+pair[1],yellow:pair,red:[0,0]}}));}
const sum=result=>{const p=result.probabilities;assert.ok(Math.abs(p.home+p.draw+p.away-1)<1e-10);Object.values(p).forEach(n=>assert.ok(n>=0&&n<=1));};

test("team rates use own counts and opponent allowed counts, with correct venue orientation",()=>{
 const home=windows([3,1]),away=windows([4,1],1);
 const result=countComparison("cornersFirstHalf",null,[home,away],cutoff);
 assert.deepEqual(result.expected,[3.5,1]);sum(result);
 assert.ok(result.probabilities.home>result.probabilities.away);
 assert.equal(result.sample[0],5);
 const reversed=countComparison("cornersFirstHalf",null,[away,home],cutoff);
 assert.deepEqual(reversed.expected,[1,3.5]);
 assert.ok(Math.abs(result.probabilities.home-reversed.probabilities.away)<1e-12);
});

test("missing latest-five team counts cannot be replaced or inferred from match totals",()=>{
 const rows=windows([2,1]);rows[0].stats.firstHalfByTeam=null;
 rows.push({...rows[4],id:"older",kickoff:"2026-10-01T12:00:00Z",stats:{firstHalfByTeam:[8,8]}});
 assert.equal(countComparison("cornersFirstHalf",null,[rows,windows([1,1])],cutoff),null);
 assert.equal(countComparison("cards",null,[windows([1,1]).slice(0,4),windows([1,1])],cutoff),null);
 const future=windows([1,1]);future[0].kickoff="2026-11-16T12:00:00Z";
 assert.equal(countComparison("cards",null,[future,windows([1,1])],cutoff),null);
});

test("card count assigns one to each yellow and red, and preserves real zeros",()=>{
 const home=windows([2,1]),away=windows([0,1]);home.forEach(row=>row.stats.red=[1,0]);
 const result=countComparison("cards",null,[home,away],cutoff);
 assert.deepEqual(result.expected,[2,.5]);sum(result);
 const zero=countComparison("cards",null,[windows([0,0]),windows([0,0])],cutoff);
 assert.equal(zero.probabilities.draw,1);assert.equal(zero.probabilities.home,0);
 const missing=windows([1,0]);missing[0].stats.red=null;
 assert.equal(countComparison("cards",null,[missing,away],cutoff),null);
});

test("league forecast takes precedence and the correct statistic's sample is used",()=>{
 const distribution={home:1,away:2,homeDist:[.2,.6,.2],awayDist:[.1,.3,.6],total:[],sample:{league:50,home:7,away:8}};
 const automatic={cards:distribution,cornersFirstHalf:null,sample:{league:100,home:20,away:20}};
 const result=countComparison("cards",automatic,undefined,cutoff);
 assert.deepEqual(result.probabilities,moreThan(distribution));assert.deepEqual(result.sample,[7,8]);sum(result);
 assert.equal(countComparison("cornersFirstHalf",automatic,undefined,cutoff),null);
 assert.equal(countComparison("cards",{...automatic,cards:{...distribution,sample:{league:50,home:2,away:8}}},undefined,cutoff),null);
 const verified=[windows([2,1]),windows([1,2],1)];
 const weak={...automatic,cards:{...distribution,sample:{league:50,home:2,away:8}}};
 assert.deepEqual(countComparison("cards",weak,verified,cutoff),countComparison("cards",null,verified,cutoff));
});

test("one physical match occupies one slot and contradicting estimates never enter the five-match card or corner comparison",()=>{
 const home=windows([2,1]).map(row=>({...row,home:"Arsenal",away:"Chelsea"}));
 const away=windows([1,1],1);
 const copy={...home[0],id:"second-provider",home:"Arsenal FC"};
 assert.deepEqual(countComparison("cards",null,[home,away],cutoff),countComparison("cards",null,[[...home,copy],away],cutoff));
 assert.equal(countComparison("cards",null,[[...home,{...copy,stats:{...copy.stats,yellow:[4,0]}}],away],cutoff),null);
 assert.equal(countComparison("cornersFirstHalf",null,[[...home,{...copy,stats:{...copy.stats,firstHalfByTeam:[4,0]}}],away],cutoff),null);
 assert.equal(countComparison("cards",null,[[{...home[0],conflict:true},...home.slice(1)],away],cutoff),null);
});

test("the display preference applies to the evaluated competitions and period only",()=>{
 assert.equal(preferLeagueCornerTotals("ENG_1_premier-league",false),true);
 assert.equal(preferLeagueCornerTotals("BEL_1_pro-league",false),false);
 assert.equal(preferLeagueCornerTotals("BEL_1_pro-league",true),true);
 assert.equal(preferLeagueCornerTotals("UEFA_1_champions-league",true),false);
});

test("full-time corner allocation leaves every total probability intact and uses the joint comparison",()=>{
 const rows=Array.from({length:36},(_,i)=>({date:"2026-12-08",time:"12:00",home:"Arsenal",away:"Chelsea",home_corners:String(i%5+3),away_corners:String(i%3+2)}));
 const base=setPieceForecast(rows,"Arsenal","Chelsea","2026-12-10T18:00:00Z","ENG_1_premier-league").corners;
 const model=allocateCornerTotal(base,base.home*1.2,base.away*.8);
 const mean=dist=>dist.reduce((total,p,i)=>total+p*i,0);
 assert.equal(model.total,base.total);
 assert.ok(Math.abs(model.home+model.away-mean(base.total))<1e-10);
 sum({probabilities:model.comparison});
 assert.ok(model.comparison.home>moreThan(base).home);
 assert.notDeepEqual(model.comparison,moreThan(model));
 for(const dist of [model.homeDist,model.awayDist]){
  assert.ok(Math.abs(dist.reduce((s,p)=>s+p,0)-1)<1e-10);
  assert.ok(over(dist,3)>over(dist,4)&&over(dist,4)>over(dist,5)&&over(dist,5)>over(dist,6));
 }
});

test("team corners use the league statistics archive and only eligible previous-day observations",()=>{
 const fixtures=Array.from({length:36},(_,i)=>({id:`history-${i}`,kickoff:new Date(Date.UTC(2026,10,i+1,14)).toISOString(),
  home:"Bayern München",away:"Borussia Dortmund",score:[2,1],shots:[6,4],counts:{home_corners:"6",away_corners:"3"}}));
 const fixture={id:"target",kickoff:"2026-12-11T18:00:00Z",home:"Bayern München",away:"Borussia Dortmund",score:null};
 const cutoff=Date.parse("2026-12-11T17:00:00Z");
 const feed={league:{slug:"GER_1_bundesliga"},fixtures:fixtures.map(row=>({...row,counts:undefined})),shotHistory:{fixtures}};
 const model=leagueTeamCorners({fixture,feed},cutoff);
 assert.ok(model);
 assert.equal(model.sample.league,36);
 assert.ok(model.comparison.home>model.comparison.away);
 const row=fixtures[0];
 const extra=[
  {...row,id:"same-day",kickoff:"2026-12-11T08:00:00Z"},
  {...row,id:"late-score",kickoff:"2026-12-10T08:00:00Z",scoreObservedAt:"2026-12-11T17:01:00Z"},
  {...row,id:"extra-time",kickoff:"2026-12-09T08:00:00Z",regularTimeVerified:false},
  {...row,id:"future",kickoff:"2026-12-12T08:00:00Z"},
 ];
 assert.deepEqual(leagueTeamCorners({fixture,feed:{...feed,shotHistory:{fixtures:[...fixtures,...extra]}}},cutoff),model);
 const duplicate={...fixtures[0],id:"duplicate",counts:{home_corners:"15",away_corners:"0"}};
 assert.equal(leagueTeamCorners({fixture,feed:{...feed,shotHistory:{fixtures:[...fixtures,duplicate]}}},cutoff).sample.league,35);
 assert.equal(leagueTeamCorners({fixture:{...fixture,postponed:true},feed},cutoff),null);
 assert.equal(leagueTeamCorners({fixture,feed},Date.parse("2026-12-08T18:00:00Z")),null);
 assert.equal(leagueTeamCorners({fixture,feed:{...feed,league:{slug:"GER_2_bundesliga"}}},cutoff),null);
});
