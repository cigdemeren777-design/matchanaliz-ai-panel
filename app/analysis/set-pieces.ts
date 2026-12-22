// Corner and card forecasts from the league's result file (open-matchday columns).
// Team rates pool home and away matches, are scaled by the league's home/away level and pulled
// towards the league mean; counts follow a negative binomial (overdispersed Poisson).
// Backtest on 14 leagues, 2026-27 up to 9 Nov: corners slightly beat the league base rate
// (Brier 0.2251 vs 0.2271 at 8.5, 0.2451 vs 0.2493 at 9.5); cards are on par with it.
import {sameTeam} from "./fixtures";
import {readCountPair,readFirstHalfCorners} from "./count-source-fields";

type Row = {date:string; time:string; home:string; away:string; [field:string]:string};
type Pair = [number, number];
export type CountForecast = {home:number; away:number; total:number[]; homeDist:number[]; awayDist:number[];
  strengthBaseline?:number[];
  comparison?:CountComparison;
  sample?:{league:number;home:number;away:number}};
export type CountComparison = {home:number;draw:number;away:number};
export type SetPieceForecast = {
  corners: CountForecast | null;
  cornersFirstHalf: CountForecast | null;
  cards: CountForecast | null;
  redCard: number | null;
  sample: {league:number; home:number; away:number};
};

const maxCount = 40;

// Six-league, three-season holdout: a 20-match prior improved full-time
// corner Brier from 0.20920 to 0.20872 over 3,939 completed fixtures.
const validatedCornerLeagues = new Set([
  "ENG_1_premier-league", "GER_1_bundesliga", "ITA_1_serie-a",
  "ESP_1_la-liga", "FRA_1_ligue-1", "TUR_1_super-lig",
]);
const validatedHalfCornerLeagues = new Set([
  ...validatedCornerLeagues,"BEL_1_pro-league","ENG_2_championship","ENG_3_league-one","ENG_4_league-two",
  "GRE_1_super-league","NED_1_eredivisie","POR_1_primeira-liga",
]);

// Paired display replay: the league distribution beat the recent Poisson
// blend at matched corner lines. Keep the recent model for data gaps.
export function preferLeagueCornerTotals(slug:string,firstHalf:boolean) {
  return (firstHalf?validatedHalfCornerLeagues:validatedCornerLeagues).has(slug);
}

export function fullCornerPrior(slug:string) {
  return validatedCornerLeagues.has(slug)?20:30;
}

const value = (row:Readonly<Record<string,string>>, field:string) => {
  const raw = (row[field] ?? "").trim();
  return /^\d{1,2}$/.test(raw) ? Number(raw) : null;
};

function negativeBinomial(mean: number, size: number) {
  const p = size / (size + mean);
  const out: number[] = [];
  for (let k = 0; k < maxCount; k++) {
    out.push(Math.exp(lgamma(k + size) - lgamma(size) - lgamma(k + 1) + size * Math.log(p) + k * Math.log(1 - p)));
  }
  const sum = out.reduce((a, b) => a + b, 0);
  return out.map(v => v / sum);
}

function lgamma(x: number): number {
  // Lanczos approximation
  const g = 7, c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lgamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

function convolve(a: number[], b: number[]) {
  const out = new Array(maxCount * 2).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; }));
  return out;
}

/** Allocate the existing total mass between the two teams using their adjusted rates. */
export function allocateCornerTotal(base:CountForecast,homeMean:number,awayMean:number,size=15) {
  const home=negativeBinomial(homeMean,size),away=negativeBinomial(awayMean,size);
  const adjustedTotal=convolve(home,away);
  const homeDist=home.map(()=>0),awayDist=away.map(()=>0);
  const comparison:CountComparison={home:0,draw:0,away:0};
  home.forEach((p,i)=>away.forEach((q,j)=>{
    const mass=adjustedTotal[i+j];
    if(!mass)return;
    const joint=p*q*(base.total[i+j]/mass);
    homeDist[i]+=joint;
    awayDist[j]+=joint;
    comparison[i>j?"home":i===j?"draw":"away"]+=joint;
  }));
  const mean=(dist:number[])=>dist.reduce((sum,p,i)=>sum+i*p,0);
  return {...base,home:mean(homeDist),away:mean(awayDist),homeDist,awayDist,comparison};
}

function countModel(rows: Row[], home: string, away: string, read: (row: Row) => Pair | null, shrink: number, size: number) {
  const data = rows.map(row => ({row, pair: read(row)})).filter((x): x is {row: Row; pair: Pair} => x.pair !== null);
  if (data.length < 30) return null;
  const lh = data.reduce((s, x) => s + x.pair[0], 0) / data.length;
  const la = data.reduce((s, x) => s + x.pair[1], 0) / data.length;
  if (lh <= 0 || la <= 0) return null;
  const lm = (lh + la) / 2;
  const team = (name: string) => {
    const made: number[] = [], allowed: number[] = [];
    for (const {row, pair} of data) {
      if (sameTeam(row.home, name)) { made.push(pair[0] / lh * lm); allowed.push(pair[1] / la * lm); }
      else if (sameTeam(row.away, name)) { made.push(pair[1] / la * lm); allowed.push(pair[0] / lh * lm); }
    }
    return {made, allowed};
  };
  const h = team(home), a = team(away);
  if (h.made.length < 5 || a.made.length < 5) return null;
  const pulled = (values: number[]) => (values.reduce((s, v) => s + v, 0) + shrink * lm) / (values.length + shrink);
  const homeMean = lh * pulled(h.made) / lm * pulled(a.allowed) / lm;
  const awayMean = la * pulled(a.made) / lm * pulled(h.allowed) / lm;
  const homeDist = negativeBinomial(homeMean, size), awayDist = negativeBinomial(awayMean, size);
  return {forecast: {home: homeMean, away: awayMean, total: convolve(homeDist, awayDist), homeDist, awayDist,
      sample:{league:data.length,home:h.made.length,away:a.made.length}},
    league: data.length, homeSample: h.made.length, awaySample: a.made.length};
}

export const cardPair = (row: Readonly<Record<string,string>>): Pair | null => {
  const hy = value(row, "home_yellow"), ay = value(row, "away_yellow");
  const hr = value(row, "home_red"), ar = value(row, "away_red");
  if (hy === null || ay === null || hr === null || ar === null) return null;
  return [hy + hr, ay + ar];
};

function fullTimeCorners(rows:Row[],home:string,away:string,slug:string,prior=fullCornerPrior(slug)) {
  return countModel(rows,home,away,row=>readCountPair(row,"corners"),prior,15);
}

function fullTimeCards(rows:Row[],home:string,away:string) {
  return countModel(rows,home,away,cardPair,20,10);
}

// The caller supplies only eligible, completed fixtures from previous UTC days.
export function historicalCornerBaseline(rows:Row[],home:string,away:string,slug:string,prior?:number) {
  return fullTimeCorners(rows,home,away,slug,prior)?.forecast??null;
}

export function historicalCardBaseline(rows:Row[],home:string,away:string) {
  return fullTimeCards(rows,home,away)?.forecast??null;
}

export function setPieceForecast(rows: Row[], home: string, away: string, kickoff: string, leagueSlug = ""): SetPieceForecast | null {
  const day = kickoff.slice(0, 10);
  const cutoff = Date.parse(kickoff);
  const past = rows.filter(row => {
    // calculateForecast supplies normalized UTC timestamps, already limited to
    // information available at the prediction time. Keep completed earlier
    // matches on the same UTC day instead of dropping the entire day.
    if (row.kickoff !== undefined) {
      const time = Date.parse(row.kickoff);
      return Number.isFinite(time) && Number.isFinite(cutoff) && time + 120 * 60_000 <= cutoff;
    }
    // Raw CSV date/time conventions differ; a date-only caller cannot establish
    // same-day completion, so retain the conservative previous-day boundary.
    return row.date < day;
  });
  const corners = fullTimeCorners(past,home,away,leagueSlug);
  const cornersFirstHalf = countModel(past, home, away, readFirstHalfCorners, 30, 15);
  const cards = fullTimeCards(past,home,away);
  const base = corners ?? cornersFirstHalf ?? cards;
  if (!base) return null;
  const withCards = past.filter(row => cardPair(row) !== null);
  const redMatches = withCards.filter(row => (value(row, "home_red") ?? 0) + (value(row, "away_red") ?? 0) > 0).length;
  return {
    corners: corners?.forecast ?? null,
    cornersFirstHalf: cornersFirstHalf?.forecast ?? null,
    cards: cards?.forecast ?? null,
    redCard: withCards.length >= 30 ? (redMatches + 2) / (withCards.length + 10) : null,
    sample: {league: base.league, home: base.homeSample, away: base.awaySample},
  };
}

export const over = (dist: number[], line: number) => dist.slice(Math.floor(line) + 1).reduce((a, b) => a + b, 0);
export function moreThan(f: CountForecast) {
  // Product of independent marginals. Callers with a joint allocation use its stored comparison.
  let home = 0, draw = 0, away = 0;
  f.homeDist.forEach((x, i) => f.awayDist.forEach((y, j) => { if (i > j) home += x * y; else if (i === j) draw += x * y; else away += x * y; }));
  return {home, draw, away};
}
