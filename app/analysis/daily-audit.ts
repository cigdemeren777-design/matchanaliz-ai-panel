import {evaluateVerifiedAccuracyMarket} from "./accuracy";
import {dailyEvidence} from "./daily-outcome";
import {resultDelay} from "./tracking";
import type {DailySeries} from "./daily-series";

export const dailyAuditAt = "2026-11-29T23:29:09Z";
export const dailyAuditThroughDay = "2026-11-29";

function buildDailyAuditRows(series: DailySeries, asOf: number, throughDay: string) {
  return series.matches.filter(match => match.day <= throughDay).map(match => {
    const evidence = dailyEvidence(match.id, asOf);
    const outcome = evidence?.outcome;
    const status = evidence?.record.status ?? (Date.parse(match.kickoff) + resultDelay > asOf ? "pending" as const : "unverified" as const);
    const selections = match.selections.map(selection => ({
      ...selection,
      day: match.day,
      rescheduled: Boolean(evidence?.record.playedOnUtc),
      status: outcome ? evaluateVerifiedAccuracyMarket(selection.market, outcome) : status === "verified" ? "unverified" : status,
    }));
    return {match, evidence, status, selections};
  });
}

export function buildDailyAudit(series: DailySeries, asOf: number, throughDay: string) {
  const rows = buildDailyAuditRows(series, asOf, throughDay);
  const selections = rows.flatMap(row => row.selections);
  const scored = selections.filter(selection => selection.status === "correct" || selection.status === "incorrect")
    .map(selection => ({...selection, hit: selection.status === "correct"}));
  const summaries = [...new Map(selections.map(selection => [selection.market, selection.label]))].map(([market, label]) => {
    const outcomes = scored.filter(selection => selection.market === market);
    return {market, label, scheduled: selections.filter(selection => selection.market === market).length, ...metrics(outcomes)};
  }).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  const highConfidence = ["over-1.5","x2"].map(market => {
    const estimate = ([home,away]: readonly [number,number]) => market === "x2" ? away-home : home+away;
    const picks = rows.flatMap(({match,selections,evidence}) => {
      const score = evidence?.outcome?.score;
      const selection = selections.find(row => row.market === market && isScored(row.status));
      return selection && score ? [{p:selection.p, hit:selection.status === "correct",
        expected:estimate(match.expectedGoals), observed:estimate(score)}] : [];
    });
    const summarize = (group: typeof picks) => ({
      ...metrics(group),
      expectedGoals: group.length ? group.reduce((sum,row)=>sum+row.expected,0)/group.length : null,
      observedGoals: group.length ? group.reduce((sum,row)=>sum+row.observed,0)/group.length : null,
    });
    return {market, standard:summarize(picks.filter(row=>row.p<.8)), high:summarize(picks.filter(row=>row.p>=.8))};
  });
  const {comparisons, trials} = replayCalibratedSelections(rows);
  const experiments = summaries.flatMap(({market, label}) => {
    const marketTrials = trials.filter(trial => trial.market === market);
    return marketTrials.length ? [{market, label, days: new Set(marketTrials.map(row => row.day)).size,
      ...compareCalibration(marketTrials)}] : [];
  });
  const matches = {verified: 0, postponed: 0, conflict: 0, pending: 0, unverified: 0};
  for (const row of rows) matches[row.status]++;
  const checks=rows.flatMap(({evidence})=>[evidence?.record.checkedAt,evidence?.record.detailCheckedAt,evidence?.record.periodCheckedAt])
    .filter((stamp):stamp is string=>typeof stamp==="string"&&Date.parse(stamp)<=asOf)
    .sort((a,b)=>Date.parse(b)-Date.parse(a));
  return {rows, matches, checkedAt:checks[0], selections: selections.length, total: metrics(scored), summaries, highConfidence, experiments, calibration: compareCalibration(trials), firstPick: summarizeFirstPick(comparisons)};
}

function metrics(rows: {p: number; hit: boolean}[]) {
  const n = rows.length;
  const hits = rows.filter(row => row.hit).length;
  return {
    n, hits, hitRate: n ? hits / n : null,
    meanProbability: n ? rows.reduce((total, row) => total + row.p, 0) / n : null,
    brier: n ? rows.reduce((total, row) => total + (row.p - Number(row.hit)) ** 2, 0) / n : null,
    logLoss: n ? rows.reduce((total, row) => total - Math.log(Math.max(1e-12, row.hit ? row.p : 1 - row.p)), 0) / n : null,
  };
}

// Results used for a correction must have been verified before that kickoff.
function replayCalibratedSelections(rows: ReturnType<typeof buildDailyAuditRows>) {
  const trials: CalibrationTrial[] = [];
  const comparisons = rows.flatMap(row => {
    if (row.status !== "verified" || row.selections.some(selection => selection.rescheduled)) return [];
    const kickoff = Date.parse(row.match.kickoff);
    const history = rows.flatMap(previous => {
      if (Date.parse(previous.match.kickoff) + resultDelay >= kickoff || previous.selections.some(selection => selection.rescheduled)) return [];
      const outcome = dailyEvidence(previous.match.id, kickoff - 1)?.outcome;
      if (!outcome) return [];
      return previous.selections.map(selection => ({
        ...selection, status: evaluateVerifiedAccuracyMarket(selection.market, outcome),
      })).filter(selection => isScored(selection.status));
    });
    const candidates = row.selections.map(selection => {
      const prior = history.filter(previous => previous.market === selection.market);
      const residual = prior.reduce((sum, previous) => sum + Number(previous.status === "correct") - previous.p, 0);
      const adjustment = prior.length >= 15 ? residual / (30 + prior.length) : 0;
      const adjusted = adjustment === 0 ? selection.p : Math.min(.99, Math.max(.01, selection.p + adjustment));
      if (prior.length >= 15 && isScored(selection.status)) {
        const pastRate = (prior.filter(previous => previous.status === "correct").length + 1) / (prior.length + 2);
        trials.push({...selection, hit: selection.status === "correct", adjusted, pastRate});
      }
      return {selection, adjusted, adjustment};
    });
    if (!candidates.some(candidate => candidate.adjustment !== 0)) return [];
    const original = candidates.reduce((best, candidate) => best.selection.p >= candidate.selection.p ? best : candidate);
    const revised = candidates.reduce((best, candidate) => best.adjusted >= candidate.adjusted ? best : candidate);
    return [{original: original.selection, revised: revised.selection}];
  });
  return {comparisons, trials};
}

type CalibrationTrial = {market: string; day: string; hit: boolean; p: number; adjusted: number; pastRate: number};

function compareCalibration(trials: CalibrationTrial[]) {
  return {
    baseline: metrics(trials),
    candidate: metrics(trials.map(row => ({...row, p: row.adjusted}))),
    historicalRate: metrics(trials.map(row => ({...row, p: row.pastRate}))),
  };
}

function summarizeFirstPick(tests: ReturnType<typeof replayCalibratedSelections>["comparisons"]) {
  const paired = tests.filter(({original, revised}) => isScored(original.status) && isScored(revised.status));
  return {
    eligible: tests.length,
    paired: paired.length,
    originalHits: paired.filter(({original}) => original.status === "correct").length,
    revisedHits: paired.filter(({revised}) => revised.status === "correct").length,
    improved: paired.filter(({original, revised}) => original.status === "incorrect" && revised.status === "correct").length,
    worsened: paired.filter(({original, revised}) => original.status === "correct" && revised.status === "incorrect").length,
    unscoredSwitches: tests.filter(({original, revised}) => original.market !== revised.market &&
      (!isScored(original.status) || !isScored(revised.status))).length,
  };
}

function isScored(status: string) {
  return status === "correct" || status === "incorrect";
}
