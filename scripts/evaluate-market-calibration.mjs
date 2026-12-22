// Run from the checkout with the directory containing 2425-E0.csv etc.
// Fit on 2024/25, then measure the same rule separately in two later seasons.
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {build} from "esbuild";
import Papa from "papaparse";

const {outputFiles} = await build({
  stdin: {resolveDir: process.cwd(), contents: `
    export {calculateForecast, goalForecast, eventProbability, marketAvailable} from "./app/analysis/model";
    export {parseOpenMatchday} from "./app/analysis/feed-source";
    export {leagues} from "./app/analysis/league-catalog";
    export {teamKey} from "./app/analysis/fixtures";
    export {marketById} from "./app/analysis/score-markets";
  `},
  bundle:true, platform:"node", format:"esm", write:false,
});
const {calculateForecast,goalForecast,eventProbability,marketAvailable,leagues,parseOpenMatchday,marketById,teamKey} =
  await import("data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64"));

const codes = {E0:"ENG_1_premier-league", D1:"GER_1_bundesliga", I1:"ITA_1_serie-a",
  SP1:"ESP_1_la-liga", F1:"FRA_1_ligue-1", T1:"TUR_1_super-lig"};
const allMarkets = ["over-1.5","over-2.5","over-3.5","under-1.5","under-2.5","under-3.5",
  "btts","no-btts","home","draw","away","1x","x2","12",
  "iy-over-0.5","iy-over-1.5","iy-under-0.5","iy-under-1.5","iy-btts","iy-no-btts",
  "iy-home","iy-draw","iy-away","iy-1x","iy-x2","iy-12"];
const pair = (h,a) => /^\d{1,2}$/.test(h) && /^\d{1,2}$/.test(a) ? [Number(h),Number(a)] : null;

function read(season, code, league) {
  const csv = readFileSync(resolve(process.argv[2], season + "-" + code + ".csv"),"utf8").replace(/^\uFEFF/,"");
  if (season === "2627") return parseOpenMatchday("gw,date,time,home,away",csv,league,2026)
    .filter(fixture => fixture.score && fixture.kickoff < "2026-11-24");
  return Papa.parse(csv,{header:true,skipEmptyLines:true}).data.flatMap((row,index) => {
    const score = pair(row.FTHG,row.FTAG);
    if (!score || !row.HomeTeam || !row.AwayTeam || row.HomeTeam === row.AwayTeam) return [];
    const [d,m,y] = row.Date.split("/").map(Number);
    const date = new Date(Date.UTC(y < 100 ? y + 2000 : y,m - 1,d));
    if (date.getUTCDate() !== d || date.getUTCMonth() !== m - 1) throw new Error("Invalid match date");
    const [home,away] = score;
    if (row.FTR !== (home > away ? "H" : home < away ? "A" : "D")) throw new Error("Invalid final result");
    return [{id:code+"-"+index, home:row.HomeTeam, away:row.AwayTeam, kickoff:date.toISOString(), score,
      halfScore:pair(row.HTHG,row.HTAG) ?? undefined, shots:pair(row.HST,row.AST) ?? undefined}];
  });
}

function collect(season, sensitivity = false, opponentForm = false) {
  const forecasts = [];
  for (const [code,slug] of Object.entries(codes)) {
    const league = leagues.find(item => item.slug === slug);
    const seasonFixtures = read(season,code,league).sort((a,b) => a.kickoff.localeCompare(b.kickoff));
    const matchKeys = seasonFixtures.map(fixture => JSON.stringify([fixture.kickoff.slice(0,10),fixture.home,fixture.away]));
    if (new Set(matchKeys).size !== matchKeys.length) throw new Error("Duplicate fixture in "+code);
    const priorForecasts = [];
    for (const fixture of seasonFixtures) {
      const date = fixture.kickoff.slice(0,10);
      const earlier = seasonFixtures.filter(previous => previous.kickoff.slice(0,10) < date);
      const {id,home,away,kickoff} = fixture;
      const target = {id,home,away,kickoff,score:null};
      const feed = {league,season:2000+Number(season.slice(0,2)),fixtures:[...earlier,target],
        source:{name:"Historical match results",url:"https://www.football-data.co.uk/"}};
      const {forecast} = calculateForecast({fixture:target,feed},Date.parse(kickoff)-1);
      if (!forecast) continue;
      if (sensitivity) {
        const [home,away] = earlier.reduce(([h,a],row) => [h + row.score[0],a + row.score[1]],[0,0])
          .map(sum => sum / earlier.length);
        const residual = (team, kind) => {
          const history = priorForecasts.filter(row => row.date < date && (row.home === team || row.away === team)).slice(-8);
          if (history.length < 4) return 1;
          const [actual,expected] = history.reduce(([actual,expected],row) => {
            const position = row.home === team ? 0 : 1;
            const side = kind === "attack" ? position : 1-position;
            return [actual+row.score[side],expected+row.rates[side]];
          },[8,8]);
          return Math.max(.7,Math.min(1.3,actual/expected));
        };
        const hKey=teamKey(fixture.home), aKey=teamKey(fixture.away);
        const form=opponentForm ? [
          residual(hKey,"attack")*residual(aKey,"defence"),
          residual(aKey,"attack")*residual(hKey,"defence"),
        ] : undefined;
        if(opponentForm)priorForecasts.push({date,home:hKey,away:aKey,score:fixture.score,rates:[forecast.homeGoals,forecast.awayGoals]});
        forecasts.push({code,date,form,forecast:{homeGoals:forecast.homeGoals,awayGoals:forecast.awayGoals,rho:forecast.rho,distribution:forecast.distribution},leagueRates:[home,away],score:fixture.score});
        continue;
      }
      for (const market of allMarkets) {
        const rule = marketById.get(market);
        const score = rule.segment === "full" ? fixture.score : fixture.halfScore;
        if (!score || !marketAvailable(forecast,market)) continue;
        const p = eventProbability(forecast,[market]);
        if (!(p > 0 && p < 1)) continue;
        forecasts.push({id:code+"|"+id,date,code,market,p,hit:Number(rule.test(score))});
      }
    }
  }
  return forecasts;
}

const logit = p => Math.log(p/(1-p));
const adjusted = (p,offset) => 1/(1+Math.exp(-logit(p)-offset));
function fit(rows) {
  let offset = 0;
  for (let i=0;i<12;i++) {
    let residual = -40 * offset, curvature = 40;
    for (const row of rows) {
      const p = adjusted(row.p,offset);
      residual += row.hit - p;
      curvature += p * (1-p);
    }
    offset += residual / curvature;
  }
  return Number(offset.toFixed(4));
}
function report(rows,offset) {
  const n = rows.length;
  let brier = 0, after = 0, log = 0, logAfter = 0;
  const logLoss = (p,y) => -Math.log(Math.max(1e-8,y ? p : 1-p));
  for (const row of rows) {
    const p = adjusted(row.p,offset);
    brier += (row.p-row.hit)**2;
    after += (p-row.hit)**2;
    log += logLoss(row.p,row.hit);
    logAfter += logLoss(p,row.hit);
  }
  return {n,brier:brier/n,adjustedBrier:after/n,log:log/n,adjustedLog:logAfter/n};
}

if (process.argv.includes("--rates")) {
  const {evaluateRateCandidates} = await import("./evaluate-rate-candidates.mjs");
  const seasons = ["2223","2324","2425","2526","2627"];
  const next = process.argv.includes("--next");
  const dataset = Object.fromEntries(seasons.map(season => [season,collect(season,true,next)]));
  console.log(JSON.stringify(evaluateRateCandidates(dataset,goalForecast,process.argv.includes("--band"),next),null,2));
  process.exit(0);
}
const [train,validation,recent] = ["2425","2526","2627"].map(season => collect(season));
const forecasts = [train,validation,recent];
const compare = (trainFilter, testFilter) => Object.fromEntries(allMarkets.map(market => {
  const rowsFor = (split,filter) => split.filter(row => row.market === market && filter(row));
  const training = rowsFor(train,trainFilter);
  const offset = training.length >= 50 ? fit(training) : 0;
  const byLeague = Object.fromEntries(Object.keys(codes).map(code => [
    code,report(rowsFor(recent,testFilter).filter(row => row.code === code),offset),
  ]));
  return [market,{offset,train:training.length,validation:report(rowsFor(validation,testFilter),offset),
    recent:report(rowsFor(recent,testFilter),offset),byLeague}];
}));
const general = compare(() => true, () => true);
const high = compare(row => row.p >= .60, row => row.p >= .60);
const ranks = forecasts.slice(1).map(split => {
  const byMatch = new Map();
  for (const row of split) {
    if (row.p < .60) continue;
    const rows = byMatch.get(row.id) ?? [];
    rows.push(row);
    byMatch.set(row.id,rows);
  }
  const candidate = Object.fromEntries(Object.entries(high).filter(([,row]) =>
    row.train >= 50 && row.validation.n >= 60 && row.recent.n >= 30 &&
    row.validation.adjustedBrier < row.validation.brier && row.validation.adjustedLog < row.validation.log &&
    row.recent.adjustedBrier < row.recent.brier && row.recent.adjustedLog < row.recent.log
  ).map(([market,row]) => [market,row.offset]));
  const compareRanks = offsets => {
    let baseline = 0, revised = 0, switched = 0;
    for (const rows of byMatch.values()) {
      const score = row => adjusted(row.p,offsets[row.market] ?? 0);
      const original = rows.reduce((a,b) => a.p >= b.p ? a : b);
      const reranked = rows.reduce((a,b) => score(a) >= score(b) ? a : b);
      baseline += original.hit;
      revised += reranked.hit;
      switched += Number(original.market !== reranked.market);
    }
    return {n:byMatch.size,baseline,revised,switched};
  };
  return {all:compareRanks(Object.fromEntries(Object.entries(high).map(([market,row]) => [market,row.offset]))),
    selected:compareRanks(candidate),candidate};
});
console.log(JSON.stringify({general,high,ranks},null,2));
