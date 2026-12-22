import manifest from "../app/data/accuracy-manifest.json";
import {teamKey} from "../app/analysis/fixtures";
import {quoteFor} from "../app/analysis/iddaa-odds";
import type {IddaaSnapshot} from "../app/analysis/iddaa-odds";
import {espnLeagues, matchEspnEvent, providerOdds} from "../app/analysis/match-insights";
import type {EspnEvent, EspnSummary} from "../app/analysis/match-insights";
import {comparablePair, impliedShares, pilotCompetitions, pilotInterval, pilotWindow, shadowMovement} from "../app/analysis/integrity-market-pilot";
import type {PilotCoverage, PilotMarket, PilotProvider, PilotQuote, PilotReadStatus} from "../app/analysis/integrity-market-pilot";
import {espnReadSession} from "./espn-soccer";
import {readIddaaOdds} from "./iddaa-source";

type PilotFixture = {id: string; slug: string; home: string; away: string; kickoff: number};
export const pilotFixtures: readonly PilotFixture[] = manifest.rows.flatMap(row =>
  "leagueId" in row && row.leagueId && Object.hasOwn(pilotCompetitions, row.leagueId) && row.kickoff ? [{
    id: row.id, slug: pilotCompetitions[row.leagueId], home: row.home, away: row.away, kickoff: Date.parse(row.kickoff),
  }] : [],
);
type ReadResult = {status: PilotReadStatus; quotes: PilotQuote[]};
type PilotReads = Record<PilotProvider, (fixture: PilotFixture, now: number) => Promise<ReadResult>>;

export function pilotFixture(params: URLSearchParams) {
  const slug = params.get("league"), home = params.get("home"), away = params.get("away");
  const kickoff = Date.parse(params.get("kickoff") ?? "");
  if (!slug || !home || !away || home.length > 100 || away.length > 100 || !Number.isFinite(kickoff)) return null;
  const matches = pilotFixtures.filter(row => row.slug === slug && row.kickoff === kickoff &&
    teamKey(row.home) === teamKey(home) && teamKey(row.away) === teamKey(away));
  return matches.length === 1 ? matches[0] : null;
}

const empty = (status: PilotReadStatus): ReadResult => ({status, quotes: []});

function quote(fixture: PilotFixture, provider: PilotProvider, eventId: string, market: PilotMarket,
  observedAt: number, now: number, odds: (number | null)[]): PilotQuote | null {
  const freshness = provider === "iddaa" ? 60_000 : 120_000;
  if (!Number.isSafeInteger(observedAt) || observedAt < fixture.kickoff - pilotWindow ||
      observedAt >= fixture.kickoff || observedAt > now || now - observedAt > freshness ||
      !odds.every((value): value is number => typeof value === "number") ||
      !impliedShares(odds, market)) return null;
  return {provider, eventId, market, observedAt, odds};
}

export function iddaaPilotQuotes(fixture: PilotFixture, snapshot: IddaaSnapshot, now: number): ReadResult {
  if (snapshot.status === "unavailable") return empty("unavailable");
  const event = snapshot.event;
  if (snapshot.mode !== "prematch" || snapshot.status !== "ready" || !event ||
      !Number.isSafeInteger(event.id) || event.id <= 0 || event.id !== snapshot.eventId ||
      Date.parse(event.kickoff) !== fixture.kickoff ||
      teamKey(event.home) !== teamKey(fixture.home) || teamKey(event.away) !== teamKey(fixture.away)) return empty("not-listed");
  const sourceTime = snapshot.fetchedAt ?? NaN;
  const markets: {market: PilotMarket; prefix: string; ids: string[]}[] = [
    {market:"1x2", prefix:"1:1:", ids:["home", "draw", "away"]},
    {market:"goals-2.5", prefix:"2:101:", ids:["over-2.5", "under-2.5"]},
  ];
  const quotes = markets.flatMap(({market, prefix, ids}) => {
    const complete = snapshot.markets.filter(row => row.statusVerified === true && row.key.startsWith(prefix) &&
      row.outcomes.length === ids.length && ids.every(id => row.outcomes.some(outcome => outcome.marketId === id)));
    if (complete.length !== 1) return [];
    const odds = ids.map(id => {
      const price = quoteFor(snapshot, id, now);
      const own = complete[0].outcomes.find(outcome => outcome.marketId === id);
      return price === own?.odd ? price : null;
    });
    const observation = quote(fixture, "iddaa", String(event.id), market, sourceTime, now, odds);
    return observation ? [observation] : [];
  });
  return {status: quotes.length ? "recorded" : "no-complete-market", quotes};
}

export function draftKingsPilotQuotes(fixture: PilotFixture, event: EspnEvent, summary: EspnSummary,
  observedAt: number, now: number): ReadResult {
  if (!Number.isSafeInteger(observedAt)) return empty("no-complete-market");
  const match = summary.header?.competitions?.[0];
  const scoreboardMatch = event.competitions?.[0];
  const eventMatch = matchEspnEvent([event], fixture.home, fixture.away, fixture.kickoff);
  const summaryMatch = match && matchEspnEvent([{id: event.id, date: match.date ?? "", competitions: [match]}],
    fixture.home, fixture.away, fixture.kickoff);
  if (!/^\d{5,12}$/.test(event.id) || summary.header?.id !== event.id ||
      Date.parse(event.date) !== fixture.kickoff || Date.parse(match?.date ?? "") !== fixture.kickoff ||
      !eventMatch || !summaryMatch || scoreboardMatch?.competitors?.length !== 2 ||
      match?.competitors?.length !== 2 || eventMatch.teams.some((id, index) => id !== summaryMatch.teams[index])) return empty("not-listed");
  if (scoreboardMatch.status?.type?.name !== "STATUS_SCHEDULED") return empty("no-complete-market");
  const providers = (summary.pickcenter ?? []).filter(item => item.provider?.name?.trim().toLowerCase() === "draftkings");
  if (providers.length !== 1) return empty("no-complete-market");
  const market = providerOdds({...summary, pickcenter: providers}, observedAt, fixture.kickoff);
  const observation = market && quote(fixture, "draftkings", event.id, "1x2", observedAt, now, market.odds);
  return observation ? {status: "recorded", quotes: [observation]} : empty("no-complete-market");
}

const standardReads: PilotReads = {
  iddaa: async (fixture, now) => {
    const result = await readIddaaOdds(fixture.home, fixture.away, fixture.kickoff, now);
    return iddaaPilotQuotes(fixture, result, Date.now());
  },
  draftkings: async fixture => {
    const league = espnLeagues[fixture.slug];
    const day = new Date(fixture.kickoff).toISOString().slice(0,10).replaceAll("-", "");
    const session = espnReadSession(true);
    const scoreboard = await session.read<{events?: EspnEvent[]}>(league+"/scoreboard?dates="+day, 5*60_000, "fixture");
    const event = matchEspnEvent(scoreboard.events ?? [], fixture.home, fixture.away, fixture.kickoff)?.event;
    if (!event || Date.parse(event.date) !== fixture.kickoff || !/^\d{5,12}$/.test(event.id)) return empty("not-listed");
    const path = league+"/summary?event="+event.id;
    const summary = await session.read<EspnSummary>(path, 2*60_000, "summary");
    return draftKingsPilotQuotes(fixture, event, summary, session.observedAt(path) ?? NaN, Date.now());
  },
};

export async function capturePilotSlot(db: D1Database, fixture: PilotFixture, now = Date.now(), reads = standardReads) {
  if (now < fixture.kickoff - pilotWindow || now >= fixture.kickoff) return;
  const bucket = Math.floor(now / pilotInterval) * pilotInterval;
  const claim = await db.prepare(
    "INSERT INTO matchanaliz_integrity_market_samples(match_id,bucket,kickoff) VALUES (?,?,?) ON CONFLICT(match_id,bucket) DO NOTHING",
  ).bind(fixture.id, bucket, fixture.kickoff).run();
  if (claim.meta.changes !== 1) return;
  const results = await Promise.allSettled([reads.iddaa(fixture, now), reads.draftkings(fixture, now)]);
  const [iddaa, draftkings] = results.map(result => result.status === "fulfilled" ? result.value : empty("unavailable"));
  const finishedAt = Date.now();
  const quotes = [...iddaa.quotes, ...draftkings.quotes].filter(item => item.observedAt < fixture.kickoff);
  await db.prepare(
    "UPDATE matchanaliz_integrity_market_samples SET finished_at=?,iddaa_status=?,draftkings_status=?,quotes=? WHERE match_id=? AND bucket=?",
  ).bind(finishedAt, iddaa.status, draftkings.status, JSON.stringify(quotes), fixture.id, bucket).run();
}

type StoredSlot = {bucket: number; iddaa_status: PilotReadStatus; draftkings_status: PilotReadStatus; quotes: string};
export async function pilotCoverage(db: D1Database, fixture: PilotFixture, now = Date.now()): Promise<PilotCoverage> {
  const {results} = await db.prepare(
    "SELECT bucket,iddaa_status,draftkings_status,quotes FROM matchanaliz_integrity_market_samples WHERE match_id=? AND kickoff=? AND finished_at IS NOT NULL ORDER BY bucket DESC LIMIT 580",
  ).bind(fixture.id, fixture.kickoff).all<StoredSlot>();
  const quotes = [...new Map(results.flatMap(row => JSON.parse(row.quotes) as PilotQuote[])
    .map(row => [JSON.stringify([row.provider,row.market,row.eventId,row.observedAt]),row])).values()];
  const stats = (provider: PilotProvider, latest: PilotReadStatus | null) => {
    const seen = quotes.filter(quote => quote.provider === provider);
    return {latest, quotes: seen.length, lastObservedAt: seen.length ? Math.max(...seen.map(row => row.observedAt)) : null};
  };
  const byWindow = new Map<number, PilotQuote[]>();
  for (const quote of quotes) {
    const bucket = Math.floor(quote.observedAt / pilotInterval) * pilotInterval;
    const window = byWindow.get(bucket) ?? [];
    window.push(quote);
    byWindow.set(bucket, window);
  }
  return {
    status: now < fixture.kickoff - pilotWindow ? "waiting" : now >= fixture.kickoff ? "closed" : "collecting",
    attempts: results.length,
    providers: {iddaa: stats("iddaa", results[0]?.iddaa_status ?? null),
      draftkings: stats("draftkings", results[0]?.draftkings_status ?? null)},
    shadowReady: now >= fixture.kickoff - 60 * 60_000 && shadowMovement(quotes, fixture.kickoff) !== null,
    pairedWindows: [...byWindow].filter(([bucket, window]) => comparablePair(window, bucket + pilotInterval - 1)).length,
  };
}
