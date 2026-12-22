import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {build} from "esbuild";

const root=new URL("../",import.meta.url);
const {outputFiles}=await build({stdin:{resolveDir:root.pathname,contents:`
  export * from "./app/analysis/model.ts";
  export * from "./app/analysis/set-pieces.ts";
  export * from "./app/analysis/count-model.ts";
  export * from "./app/analysis/coupon.ts";
  export * from "./app/analysis/marketlens.ts";
  export * from "./app/analysis/match-insights.ts";
`},bundle:true,platform:"node",format:"esm",write:false});
const {formatProbability,goalForecast,eventProbability,goalsProbability,countEstimate,poissonCountOver,
  setPieceForecast,over,couponEstimate,couponSelectionImpact,shin,marketLens,playerForecasts}=await import(
  "data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const close=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<tolerance,`${a} != ${b}`);
const probability=p=>assert.ok(Number.isFinite(p)&&p>=0&&p<=1,`Invalid probability ${p}`);
const triple=values=>{values.forEach(probability);close(values.reduce((sum,p)=>sum+p,0),1,.001);};

test("removing one selection recalculates the remaining joint event and drops duplicate aliases",()=>{
  const forecast=(id,home)=>({...goalForecast(1.8,1.1),fixture:{id,home,away:"Opponent",kickoff:"2026-11-28T15:00Z"}});
  const first=forecast("first","Home"),alias=forecast("alias","Home"),second=forecast("second","Other");
  const forecasts=[first,alias,second];
  const legs=[{fixtureId:"first",market:"home"},{fixtureId:"alias",market:"home"},{fixtureId:"first",market:"over-2.5"},
    {fixtureId:"second",market:"draw"}];
  const original=couponEstimate(legs,forecasts);
  const impact=couponSelectionImpact(legs,forecasts,original);
  assert.equal(impact.length,3);
  const values=Object.fromEntries(impact.map(row=>[row.market,row.without.p]));
  close(values.home,eventProbability(first,["over-2.5"])*eventProbability(second,["draw"]));
  close(values["over-2.5"],eventProbability(first,["home"])*eventProbability(second,["draw"]));
  close(values.draw,eventProbability(first,["home","over-2.5"]));
  assert.ok(impact.every((row,i)=>!i||impact[i-1].without.p>=row.without.p));
  assert.equal(legs.length,4);
});

test("all locked prediction percentages are valid; 1X2 sums to one",()=>{
  const json=name=>JSON.parse(readFileSync(new URL(`app/data/${name}.json`,root),"utf8"));
  for (const row of json("seed").pros) triple(row.prob);
  for (const row of json("reference-predictions")) triple(row.prob);
  for (const row of json("historical-test").fixtures) {
    triple(row.poisson);
    triple(row.baseline);
  }
  for (const row of Object.values(json("category-predictions"))) row.slice(1).forEach(probability);
});

test("outcomes, goal lines, exact scores and halves reconcile for low and high goal rates",()=>{
  for (const rates of [[.1,.1],[1.8,1.1],[6,6]]) {
    const forecast=goalForecast(...rates,undefined,-.08);
    close(forecast.distribution.reduce((sum,cell)=>sum+cell.p,0),1);
    forecast.distribution.forEach(cell=>probability(cell.p));
    for (const prefix of ["","iy-","2y-"]) {
      triple(["home","draw","away"].map(market=>eventProbability(forecast,[prefix+market])));
      close(eventProbability(forecast,[prefix+"btts"])+eventProbability(forecast,[prefix+"no-btts"]),1);
      let previous=1;
      for (const line of [.5,1.5,2.5,3.5,4.5]) {
        const upper=eventProbability(forecast,[prefix+"over-"+line]);
        probability(upper);
        assert.ok(upper<=previous+1e-12);
        close(upper+eventProbability(forecast,[prefix+"under-"+line]),1);
        previous=upper;
      }
    }
    for (const side of ["home","away"]) close(goalsProbability(forecast,side,0,0)+goalsProbability(forecast,side,1),1);
    close(eventProbability(forecast,["home","away"]),0);
    close(eventProbability(forecast,["score-0-0"]),forecast.distribution.find(cell=>cell.home===0&&cell.away===0).p);
  }
});

test("equal count inputs yield equal estimates, different totals change them, and thresholds are monotone",()=>{
  const low=countEstimate("2,3,4,3,3","4,4,4,4,4",4.5);
  const high=countEstimate("8,8,8,8,8","10,10,10,10,10",4.5);
  assert.ok(high.over>low.over);
  close(countEstimate("3,3,3,3,3","4,4,4,4,4",4.5).over,low.over);
  // Closed-form P(N >= 1) supplies a reference independent of the tail-sum code.
  for (const mean of [0,.1,4.5,8.5,20]) {
    close(poissonCountOver(mean,.5),1-Math.exp(-mean));
    let prior=1;
    for (let line=.5;line<=39.5;line++) {
      const upper=poissonCountOver(mean,line);
      probability(upper);
      assert.ok(upper<=prior+1e-12);
      prior=upper;
    }
  }
});

test("league count forecasts use each team's records and separate sample sizes for each statistic",()=>{
  const rows=Array.from({length:60},(_,i)=>({date:"2026-10-01",time:"12:00",
    home:i%2?"Strong":"Quiet",away:i%3?"Opponent":"Other",
    home_corners:i%2?"8":"2",away_corners:"4",home_corners_1h:i%2?"4":"1",away_corners_1h:"2",
    home_yellow:i%2?"4":"1",away_yellow:"2",home_red:i<10?"":"0",away_red:"0"}));
  const high=setPieceForecast(rows,"Strong","Opponent","2026-11-14T12:00:00Z");
  const low=setPieceForecast(rows,"Quiet","Opponent","2026-11-14T12:00:00Z");
  assert.equal(high.corners.sample.league,60);
  assert.equal(high.cards.sample.league,50);
  for (const [kind,line] of [["corners",8.5],["cornersFirstHalf",4.5],["cards",4.5]]) {
    assert.ok(over(high[kind].total,line)>over(low[kind].total,line));
    const forecast=high[kind];
    close(forecast.total.reduce((sum,p)=>sum+p,0),1);
    close(forecast.total.reduce((sum,p,n)=>sum+p*n,0),forecast.home+forecast.away,1e-5);
    let prior=1;
    for (let limit=.5;limit<=39.5;limit++) {
      const upper=over(forecast.total,limit);
      probability(upper);
      assert.ok(upper<=prior+1e-12);
      prior=upper;
    }
  }
  assert.equal(setPieceForecast(rows.slice(0,4),"Strong","Opponent","2026-11-14T12:00:00Z"),null);
});

test("coupon percentages preserve same-match dependence and multiply separate matches",()=>{
  const a={fixture:{id:"a",home:"Home A",away:"Away A",kickoff:"2026-11-20T18:00:00Z"},...goalForecast(2,1)};
  const b={fixture:{id:"b",home:"Home B",away:"Away B",kickoff:"2026-11-20T18:00:00Z"},...goalForecast(.8,1.4)};
  const pa=eventProbability(a,["over-2.5"]),pb=eventProbability(b,["home"]);
  const leg=(fixtureId,market)=>({fixtureId,market});
  close(couponEstimate([leg("a","over-2.5"),leg("b","home")],[a,b]).p,pa*pb);
  close(couponEstimate([leg("a","over-2.5"),leg("a","over-2.5")],[a]).p,pa);
  close(couponEstimate([leg("a","home"),leg("a","away")],[a]).p,0);
  const joint=couponEstimate([leg("a","home"),leg("a","btts")],[a]).p;
  assert.ok(joint<=eventProbability(a,["home"])&&joint<=eventProbability(a,["btts"]));
});

test("market references and player percentages respond to their actual inputs",()=>{
  for (const odds of [[1.6,4.1,5.5],[3,3,3],[10,4,1.3]]) {
    const reference=shin(odds);
    triple(reference);
    triple(marketLens(reference));
  }
  assert.notDeepEqual(marketLens(shin([1.6,4.1,5.5])),marketLens(shin([10,4,1.3])));
  const summary=shots=>({header:{competitions:[{status:{type:{name:"STATUS_FULL_TIME"}}}]},
    rosters:[{team:{id:"t"},roster:[{athlete:{id:"p",displayName:"Player"},starter:true,
      position:{abbreviation:"F"},stats:[{name:"shotsOnTarget",value:shots}]},
      ...Array.from({length:10},(_,i)=>({athlete:{id:"padding-"+i,displayName:"Synthetic defender "+i},starter:true,
        position:{abbreviation:i===0?"G":"D"},stats:[{name:"shotsOnTarget",value:0}]}))]}]});
  const low=playerForecasts([summary(0),summary(1),summary(1),summary(0),summary(1)],{},"t").predictions[0];
  const high=playerForecasts([summary(2),summary(2),summary(3),summary(1),summary(2)],{},"t").predictions[0];
  for (const row of [low,high]) {
    probability(row.atLeastOne);probability(row.atLeastTwo);
    assert.ok(row.atLeastOne>row.atLeastTwo);
    close(row.atLeastOne,1-Math.exp(-row.expected));
  }
  assert.ok(high.atLeastOne>low.atLeastOne);
});

test("display never rounds an uncertain event to zero or one hundred percent",()=>{
  assert.equal(formatProbability(0),"%0,0");
  assert.equal(formatProbability(1),"%100,0");
  assert.equal(formatProbability(.0004),"%0,1’den az");
  assert.equal(formatProbability(.9996),"%99,9’dan fazla");
  assert.equal(formatProbability(.5024),"%50,2");
  assert.equal(formatProbability(.50249),"%50,2");
  for (const value of [undefined,null,NaN,Infinity,-.1,1.1]) assert.equal(formatProbability(value),"—");
});

test("independent StatsBomb historical replay agrees with the production first-half count formula",()=>{
  const report=JSON.parse(readFileSync(new URL("public/statsbomb-card-audit.json",root),"utf8"));
  assert.equal(report.eligiblePredictions,report.predictions.length);
  assert.equal(report.verifiedFirstHalfCounts+report.missingCounts.length,report.matches);
  for (const row of report.predictions) {
    close(poissonCountOver(row.lambda,1.5),row.over15);
    close((row.over15-Number(row.actualOver15))**2,row.brier);
    for (const ids of row.historyIds) {
      assert.equal(ids.length,5);
      assert.equal(new Set(ids).size,5);
      assert.ok(!ids.includes(row.id));
    }
  }
});
