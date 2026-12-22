import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const json=path=>JSON.parse(readFileSync(new URL(path,root)));
const imports=["past-strength","past-strength-source","model","team-shot-model","final-counts","period-scores",
  "matched-history","fixtures","daily-outcome","daily-audit","prospective-counts","feed-source"];
const contents=imports.map(m=>'export * from "./app/analysis/'+m+'";').join("\n")+
  'export {resultSchema} from "./app/data/records";export * from "./lib/accuracy-scan";';
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents},platform:"node",format:"esm",bundle:true,write:false});
const a=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const hour=3_600_000,day=24*hour;
const locked=Date.parse("2026-12-12T09:00:00Z"),start=locked+3*hour;
const league=slug=>a.leagues.find(l=>l.slug===slug);
const stamp=t=>new Date(t).toISOString();
const source={name:"test",url:"https://example.test/scores"};
const almost=(p,q)=>assert.ok(Math.abs(p-q)<1e-10,[p,q].join(" vs "));
function sample(){
  const clubs=["Inter","Monza","Pisa","Torino","Napoli","Como"];
  const fixture={id:"test",home:clubs[0],away:clubs[1],score:null,kickoff:stamp(start)};
  const rows=["Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5"];
  const fixtures=Array.from({length:66},(_,i)=>{
    const t=start-(i+2)*day;
    const home=clubs[i%6],away=clubs[(i+1+Math.floor(i/6)%5)%6];
    const date=stamp(t).slice(0,10).split("-").reverse().join("/");
    const h=1+i%3,v=i%2;
    const clock=t<Date.parse("2026-10-25T01:00Z")?"13:00":"12:00";
    rows.push(["I1",date,clock,home,away,h,v,h>v?"H":"D",2,3.6,3.75,1.95,1.91].join(","));
    return {id:String(i),home,away,kickoff:stamp(t),score:[h,v],halfScore:[h-1,0],shots:[2+i%4,3+i%5],
      counts:{home_shots:"12",away_shots:"11",home_fouls:"14",away_fouls:"15",home_yellow:"2",away_yellow:String(i%4),
        home_red:"0",away_red:"0",home_corners:String(i%4+3),away_corners:"5"}};
  });
  const feed={league:league("ITA_1_serie-a"),fixtures:[...fixtures,fixture],season:2026,source};
  const csv=rows.join("\n");
  feed.strengthHistory=a.buildStrengthHistory(feed,csv,source.url,createHash("sha256").update(csv).digest("hex"),
    locked-3600,Date.parse("2026-12-06T00:00Z"));
  return {feed,fixture,csv,rows};
}

test("price history needs one match, unambiguous UK time and an agreed final",()=>{
  assert.equal(a.ukKickoff("01/07/2026","18:00"),Date.parse("2026-07-01T17:00Z"));
  assert.equal(a.ukKickoff("01/12/2026","18:00"),Date.parse("2026-12-01T18:00Z"));
  for(const date of ["29/03/2026","25/10/2026","31/02/2026"])assert.ok(Number.isNaN(a.ukKickoff(date,"01:30")));
  const {feed,rows,csv}=sample();
  assert.equal(a.matchingHistory(feed,csv,locked).length,66);
  const line=rows[1];
  for(const other of [line,line.replace("I1,","I2,"),line.replace("Inter","Inter U19"),
    line.replace("Inter","Inter Women"),line.replace("Monza","Monza II"),line.replace("Inter,Monza","Monza,Inter"),
    line.replace("12:00","13:00"),line.replace("1,0,H","2,0,H"),line.replace("1,0,H","1,0,A")]){
    const data=[rows[0],...(other===line?[line]:[]),other].join("\n");
    assert.equal(a.matchingHistory(feed,data,locked).length,0,other);
  }
  assert.equal(a.matchingHistory({...feed,season:2025},csv,locked).length,0);
  assert.equal(a.matchingHistory({...feed,league:{...feed.league,cup:true}},csv,locked).length,0);
  assert.equal(a.matchingHistory(feed,csv.replace(",1.95,1.91",",,1.91"),locked)[0].odds,null);
});
test("late observations, edited scores, duplicate history or wrong scope disable the upgrade",()=>{
  const {feed,fixture}=sample(),history=feed.strengthHistory;
  assert.equal(history.sample,61);
  assert.ok(a.pastStrength({feed,fixture},locked));
  const changed=feed.fixtures.map((row,i)=>i===10?{...row,score:[8,8]}:row);
  for(const patch of [{season:2025},{league:league("ENG_1_premier-league")},{fixtures:changed},
    {fixtures:feed.fixtures.slice(10)},{fixtures:[...feed.fixtures,feed.fixtures[10]]},
    {strengthHistory:{...history,observedAt:locked+1}},{strengthHistory:{...history,asOf:locked}},
    {fixtures:feed.fixtures.map((row,i)=>i===10?{...row,scoreObservedAt:stamp(locked+10)}:row)}]){
    assert.equal(a.pastStrength({feed:{...feed,...patch},fixture},locked),null);
  }
  for(const patch of [{postponed:true},{dateOnly:true},{knockoutStage:true},{home:"Inter U19"},{away:"Monza Women"}])
    assert.equal(a.pastStrength({feed,fixture:{...fixture,...patch}},locked),null);
});
test("same score matrix, monotone shot curves and eight paired markets",()=>{
  const {feed,fixture}=sample(),candidate={feed,fixture};
  const forecast=a.calculateForecast(candidate,locked).forecast;
  assert.ok(forecast?.strength);
  const prob=key=>a.eventProbability(forecast,[key]);
  almost(prob("home")+prob("draw")+prob("away"),1);
  almost(prob("x2"),prob("draw")+prob("away"));
  const shots=a.teamShotForecast(candidate,locked,[forecast.homeGoals,forecast.awayGoals]);
  for(const side of shots){
    assert.ok(side.strengthAdjusted);
    assert.equal(side.probabilities.length,10);
    almost(side.probability,side.probabilities[3]);
    assert.ok(side.probabilities.every((x,i,v)=>x>=0&&x<=(i?v[i-1]:1)));
  }
  const picks=a.prospectiveCountPicks(candidate,locked);
  assert.deepEqual(picks.map(r=>r.market).sort(),["awayOrDraw","awayShots","cards","corners","firstHalfGoals","homeShots","matchResult","totalGoals"]);
  assert.ok(picks.every(r=>r.lockedAt===locked&&r.fixture.evidence.through<locked&&r.fixture.evidence.observedAt<=locked));
  assert.deepEqual(a.prospectiveCountPicks(candidate,locked),picks);
  assert.deepEqual(a.prospectiveCountPicks(candidate,start),[]);
  const pick=picks.find(r=>r.market==="matchResult"),vector=pick.fixture.evidence.current;
  const metrics=a.summarizeProspectiveCounts([{...pick,state:"verified",value:2,checkedAt:start+4*hour}]).metrics[0];
  almost(metrics.current.brier,vector[0]**2+vector[1]**2+(vector[2]-1)**2);
  almost(metrics.current.logLoss,-Math.log(vector[2]));
});

test("spelling fixes stay in the Scottish division with the matching FD result names",()=>{
  const data="gw,date,time,home,away,ft_home,ft_away,source\n12,2026-11-18,17:00,Forfar,Elgin,1,0,fd.co.uk";
  const row=slug=>a.parseOpenMatchday("gw,date,time,home,away",data,league(slug),2026,locked)[0];
  assert.equal(row("SCO_4_league-two").away,"Elgin City");
  assert.equal(row("SCO_4_league-two").home,"Forfar Athletic");
  assert.equal(row("SCO_3_league-one").away,"Elgin");
  assert.equal(a.resultTeamName("SCO_3_league-one","Airdrie Utd"),"Airdrieonians");
  assert.equal(a.sameTeam("Paris FC","Paris Saint-Germain"),false);
});
test("ESPN period statements require matching teams, completed 90 and agreement",()=>{
  const teams=["North","South"].map((name,i)=>({homeAway:i?"away":"home",team:{displayName:name}}));
  const final={status:{type:{name:"STATUS_FULL_TIME"}},competitors:teams};
  const text="First Half ends, North 1, South 0.";
  const report={commentary:[{text,play:{period:{number:1}}}]};
  assert.deepEqual(a.espnPeriodScore(final,[2,1],report),{halfScore:[1,0]});
  assert.deepEqual(a.espnPeriodScore({...final,status:{type:{name:"STATUS_FINAL",shortDetail:"AET"}}},[2,1],report),{});
  assert.deepEqual(a.espnPeriodScore(final,[2,1],{commentary:[{text:"First Half ends, South 1, North 0."}]}),{});
  assert.deepEqual(a.espnPeriodScore(final,[2,1],{commentary:[{text},{text:"Second Half begins, North 0, South 0."}]}),{halfConflict:true});
  assert.deepEqual(a.espnPeriodScore(final,[0,1],report),{halfConflict:true});
});
test("TFF match IDs, clock and season are required for the nine checked fixtures",()=>{
  const data=json("app/data/tff-first-league-checks.json");
  const fixtures=data.confirmed.map(([id,home,away,kickoff])=>({id,home,away,kickoff,score:null}));
  const base={league:league("TUR_2_first-league"),season:2026,source,fixtures};
  const now=Date.parse("2026-12-12T09:35:00Z");
  const feed=a.attachMatchDetails(base,now);
  assert.equal(data.confirmed.length,9);
  for(const fixture of fixtures){
    const {home,away,kickoff}=fixture;
    assert.ok(a.firstLeagueReady(feed,fixture,now));
    const forecast=a.calculateForecast({feed,fixture},now).forecast;
    assert.ok(forecast?.periods&&forecast.setPieces?.cards&&forecast.setPieces?.corners,fixture.id);
    for(const override of [{kickoff:stamp(Date.parse(kickoff)+60_000)},{id:"other"},{home:away,away:home}]){
      assert.equal(a.firstLeagueReady(feed,{...fixture,...override},now),false);
    }
  }
  assert.equal(a.attachMatchDetails(base,data.schedule.at-1),base);
  assert.equal(a.attachMatchDetails({...base,season:2025},now).details,undefined);
});
test("period zeros have distinct evidence, a disputed shot count cannot reappear from one report",()=>{
  const fixture={id:"done",home:"North",away:"South",score:[1,0],kickoff:stamp(locked-day),firstHalfCardTotal:0,
    periodSourceUrl:"https://example.test/events",periodObservedAt:locked,disputedFields:2,counts:{home_corners:"4",away_corners:"2"}};
  const candidate={fixture,feed:{source,league:league("ENG_1_premier-league"),fixtures:[fixture]}};
  assert.equal(a.finalMatchCounts(candidate,locked-1,null).cardsFirstHalf,undefined);
  const totals=a.finalMatchCounts(candidate,locked,null);
  assert.deepEqual(totals.cardsFirstHalf,{value:0,sources:[fixture.periodSourceUrl]});
  assert.equal(totals.corners.value,6);
  assert.equal(a.finalTeamShots(candidate,locked,{finalShots:{id:"12345",counts:[6,3]}}).status,"conflict");
});
test("Dec 12 additions are disjoint and time-gated with identical audit and scanner totals offline",async()=>{
  const added=json("app/data/verified-extension-20261212.json");
  const daily=json("app/data/daily-verified-results.json"),forward=json("app/data/forward-results.json");
  const series=json("public/daily-series-20261116.json");
  const old=Date.parse("2026-12-11T22:30:00Z"),now=Date.parse("2026-12-12T21:00:00Z");
  for(const [id,event] of Object.entries(added.daily)){
    assert.equal(daily[id],undefined);
    assert.equal(a.dailyEvidence(id,Date.parse(event.checkedAt)-1),null);
    const result=a.dailyEvidence(id,now);
    assert.equal(result.outcome.score.join("-"),event.score);
    if(event.actualKickoff)assert.ok(event.scheduleSource&&Date.parse(event.actualKickoff)<Date.parse(event.checkedAt));
  }
  for(const [id,event] of Object.entries(added.forward)){
    assert.equal(forward[id],undefined);
    assert.ok(a.resultSchema.safeParse(event).success,id);
  }
  for(const [id,event] of Object.entries(added.additions)){
    assert.ok(daily[id]);
    assert.equal(a.dailyEvidence(id,now).record.score,daily[id].score);
    for(const field of Object.keys(event))assert.equal(a.dailyEvidence(id,old).record[field],undefined);
  }
  const report=a.buildDailyAudit(series,now,"2026-12-12");
  const scanned=(await Promise.all(a.accuracyModelGroups.map((_,i)=>a.scanModelGroup(i,now,{get:async()=>null})))).flat();
  const records=scanned.filter(r=>r.group==="daily500");
  assert.equal(records.length,1500);
  assert.equal(records.filter(r=>r.status==="correct").length,report.total.hits);
  assert.equal(records.filter(r=>r.status==="incorrect").length,report.total.n-report.total.hits);
  assert.equal(report.matches.verified,Object.keys(added.daily).length+226);
  assert.equal(scanned.filter(r=>r.group==="first500"&&["correct","incorrect"].includes(r.status)).length,160+Object.keys(added.forward).length);
});
