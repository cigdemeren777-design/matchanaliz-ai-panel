import fit from "./scenarios.json";

// Each column describes a final winner. Rows are exclusive within each market.
export type Pair = [number, number];
export type Scenarios = {
  half: [Pair, Pair, Pair]; // home leading, tied, away leading at the half
  margin: [Pair, Pair]; // 1–10 points, 11+ points
  total: [Pair, Pair]; // under, over 220.5
};

const DAY = 86_400_000;
const anchors = [...fit.anchors].reverse();

export function leagueReference(now: number, tipoff: number) {
  // No newer league observation is substituted into historical forecasts.
  const anchor = anchors.find(([epoch]) => epoch <= now);
  return anchor && tipoff > now && tipoff - anchor[0] <= 42 * DAY
    ? anchor[2] / anchor[1]
    : 228; // original prior of 114 per team
}

function conditional(coefs: number[][], edge: number) {
  const logits = coefs.map(([bias, slope]) => bias + slope * edge);
  const peak = Math.max(...logits);
  const masses = logits.map(value => Math.exp(value - peak));
  const sum = masses.reduce((a, b) => a + b, 0);
  return masses.map(m => m / sum);
}

// Fit the 2x2 table to its odds ratio while keeping both panel marginals.
// 1.65 approximates the standardized gap in scores above vs below the line.
function homeAndOver(home: number, over: number, edge: number) {
  const oddsRatio = Math.exp(1.65 * fit.link * edge);
  let low = Math.max(0, home + over - 1);
  let high = Math.min(home, over);
  for (let i = 0; i < 48; i++) {
    const joint = (low + high) / 2;
    if (joint * (1 - home - over + joint) < oddsRatio * (home - joint) * (over - joint)) {
      low = joint;
    } else {
      high = joint;
    }
  }
  return (low + high) / 2;
}

export function jointForecast(home: number, over: number, homeBySix: number, edge: number): Scenarios {
  const away = 1 - home;
  const h = conditional(fit.ht, edge);
  const a = conditional(fit.ht, -edge);
  const homeWide = Math.min(homeBySix, home * conditional(fit.spread, edge)[2]);
  const awayWide = away * conditional(fit.spread, -edge)[2];
  const both = Math.min(home, over, homeAndOver(home, over, edge));
  const awayOver = Math.min(away, over - both);
  return {
    half: [[home * h[0], away * a[2]], [home * h[1], away * a[1]], [home * h[2], away * a[0]]],
    margin: [[home - homeWide, away - awayWide], [homeWide, awayWide]],
    total: [[home - both, away - awayOver], [both, awayOver]],
  };
}
