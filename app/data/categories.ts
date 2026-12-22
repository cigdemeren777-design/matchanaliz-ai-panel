import importedCategories from "./category-predictions.json";
import { Match, scorePair, settled, statistics } from "./records";

type CategoryPrediction = [score: string, ...probabilities: number[]];
const predictions = importedCategories as unknown as Record<string, CategoryPrediction>;

export const categories = [
  "Maç sonucu (1X2)", "En olası skor", "1X · Ev veya beraberlik", "X2 · Beraberlik veya deplasman",
  "12 · Beraberlik olmaz", "Toplam gol 0,5 üst", "Toplam gol 1,5 üst", "Toplam gol 2,5 üst",
  "Toplam gol 3,5 üst", "Toplam gol 4,5 üst", "Karşılıklı gol var", "Ev sahibi en az 1 gol",
  "Deplasman en az 1 gol", "Ev sahibi en az 2 gol", "Deplasman en az 2 gol",
];

export function categoryMatches(rows: Match[], index: number): Match[] {
  if (index === 0) return rows;
  return rows.flatMap(match => {
    const forecast = predictions[match.id];
    if (!forecast) return [];
    const score = scorePair(match.result?.score ?? "");
    const expectedScore = forecast[0];
    const confidence = forecast[index] as number;
    const eventPick = confidence >= .5;
    let hit: boolean | null = null;
    if (score) {
      const [h, a] = score;
      const outcomes = [
        expectedScore === `${h}-${a}`, h >= a, h <= a, h !== a, h + a >= 1, h + a >= 2,
        h + a >= 3, h + a >= 4, h + a >= 5, h > 0 && a > 0, h >= 1, a >= 1, h >= 2, a >= 2,
      ];
      hit = index === 1 ? outcomes[0] : eventPick === outcomes[index - 1];
    }
    return [{
      ...match,
      market: categories[index],
      prob: undefined,
      pick: index === 1 ? expectedScore : eventPick ? "Olur" : "Olmaz",
      confidence: index === 1 || eventPick ? confidence : 1 - confidence,
      result: match.result && {...match.result, hit},
    }];
  });
}

export function categoryStatistics(rows: Match[], index: number, includeReported: boolean) {
  if (index === 0) return statistics(rows, 0, includeReported);
  const bins = Array.from({length:5}, () => ({n:0, p:0, observed:0}));
  let brier = 0, logLoss = 0, hits = 0, n = 0;
  for (const match of rows) {
    if (!settled(match.result, includeReported) || match.result?.hit == null) continue;
    const p = predictions[match.id][index] as number;
    const observed = Number(match.pick === "Olmaz" ? !match.result.hit : match.result.hit);
    brier += (p - observed) ** 2;
    logLoss -= Math.log(Math.max(1e-15, observed ? p : 1 - p));
    hits += Number(match.result.hit);
    n++;
    const bucket = bins[Math.min(4, Math.floor(p * 5))];
    bucket.n++;
    bucket.p += p;
    bucket.observed += observed;
  }
  if (!n) return null;
  return {
    n, brier: brier / n, logLoss: logLoss / n, hit: hits / n,
    calibration: bins.map((b,bin) => ({bin, n:b.n, p:b.n ? b.p/b.n : null, observed:b.n ? b.observed/b.n : null})),
  };
}
