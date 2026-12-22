export const pilotCompetitions: Readonly<Record<string, string>> = {
  en: "ENG_1_premier-league",
  es: "ESP_1_la-liga",
  de: "GER_1_bundesliga",
  tr: "TUR_1_super-lig",
};
export const pilotWindow = 48 * 60 * 60_000;
export const pilotInterval = 5 * 60_000;

export type PilotProvider = "iddaa" | "draftkings";
export type PilotMarket = "1x2" | "goals-2.5";
export type PilotReadStatus = "recorded" | "not-listed" | "no-complete-market" | "unavailable";
export type PilotQuote = {
  provider: PilotProvider;
  eventId: string;
  market: PilotMarket;
  observedAt: number;
  odds: number[];
};

export type PilotCoverage = {
  status: "waiting" | "collecting" | "closed";
  attempts: number;
  providers: Record<PilotProvider, {latest: PilotReadStatus | null; quotes: number; lastObservedAt: number | null}>;
  pairedWindows: number;
  shadowReady: boolean;
};

export function impliedShares(odds: number[], market: PilotMarket) {
  const expected = market === "1x2" ? 3 : 2;
  if (!Array.isArray(odds) || odds.length !== expected ||
      !odds.every(value => Number.isFinite(value) && value > 1 && value <= 100_000)) return null;
  const inverse = odds.map(value => 1 / value);
  const total = inverse.reduce((sum, value) => sum + value, 0);
  return inverse.map(value => value / total);
}

export function comparablePair(quotes: PilotQuote[], cutoff: number) {
  const nearest = (provider: PilotProvider) => quotes
    .filter(quote => quote.provider === provider && quote.market === "1x2" &&
      quote.observedAt <= cutoff && quote.observedAt > cutoff - pilotInterval)
    .sort((a, b) => b.observedAt - a.observedAt)[0];
  const first = nearest("iddaa"), second = nearest("draftkings");
  if (!first || !second || Math.abs(first.observedAt - second.observedAt) > 2 * 60_000) return null;
  const a = impliedShares(first.odds, "1x2"), b = impliedShares(second.odds, "1x2");
  return a && b ? {first, second, shares: [a, b]} : null;
}

/** Fixed pre-match checkpoints for offline evaluation. No public risk alert or probability. */
export function shadowMovement(quotes: PilotQuote[], kickoff: number) {
  const before = comparablePair(quotes, kickoff - 90 * 60_000);
  const after = comparablePair(quotes, kickoff - 60 * 60_000);
  if (!before || !after || before.first.eventId !== after.first.eventId ||
      before.second.eventId !== after.second.eventId) return null;
  return ["home", "draw", "away"].map((outcome, i) => ({
    outcome,
    iddaaDelta: after.shares[0][i] - before.shares[0][i],
    draftkingsDelta: after.shares[1][i] - before.shares[1][i],
  }));
}
