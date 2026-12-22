// MarketLens v0.2.2 ml15/piyasa.py and ml15/tahmin.py, using the frozen v0.1.9 parameters.
import parameters from "./piyasa_modeli_v019.json";
export type Triple = [number, number, number];

export function shin(odds: Triple): Triple {
  if (odds.length !== 3 || odds.some(o => !Number.isFinite(o) || o <= 1)) throw new Error("Üç geçerli 1X2 oranı gerekli.");
  const q = odds.map(o => 1 / o);
  const total = q.reduce((sum, p) => sum + p, 0);
  if (total <= 1) return q.map(p => p / total) as Triple;
  const squared = q.map(p => p * (p / total));
  let lo = 0, hi = 1, p: number[] = [];
  for (let i = 0; i < 60; i++) {
    const z = (lo + hi) / 2;
    p = squared.map(v => 2 * v / (Math.sqrt(z*z + 4*(1-z)*v) + z));
    if (p.reduce((sum, value) => sum + value, 0) > 1) lo = z;
    else hi = z;
  }
  const sum = p.reduce((total, value) => total + value, 0);
  return p.map(value => value / sum) as Triple;
}

export function marketLens(probabilities: Triple): Triple {
  const logs = probabilities.map(p => Math.log(Math.max(1e-15, Math.min(1, p))));
  const logits = parameters.katsayilar.map((row, i) =>
    row.reduce((sum, weight, j) => sum + weight * logs[j], parameters.sabitler[i]));
  const max = Math.max(...logits);
  const exp = logits.map(v => Math.exp(v - max));
  const sum = exp.reduce((total, value) => total + value, 0);
  return exp.map(value => value / sum) as Triple;
}
