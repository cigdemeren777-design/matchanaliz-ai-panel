import { predictionCutoff, sameTeam, teamKey } from "./fixtures";
import type { Candidate, Fixture, Score } from "./fixtures";
import { resultDelay } from "./tracking";

type FinalFixture = Fixture & {score: Score};
const validScore = (score: unknown): score is Score =>
  Array.isArray(score) && score.length === 2 &&
  score.every(value => Number.isSafeInteger(value) && value >= 0 && value <= 99);

function summarize(matches: FinalFixture[]) {
  let largeMargin = 0;
  let highScoring = 0;
  let halfTimeKnown = 0;
  let comebackWins = 0;
  for (const {score, halfScore} of matches) {
    const [home, away] = score;
    if (Math.abs(home - away) >= 4) largeMargin++;
    if (home + away >= 6) highScoring++;
    if (!validScore(halfScore) || halfScore[0] > home || halfScore[1] > away) continue;
    halfTimeKnown++;
    const [halfHome, halfAway] = halfScore;
    if ((halfHome < halfAway && home > away) || (halfHome > halfAway && home < away)) comebackWins++;
  }
  return {matches: matches.length, largeMargin, highScoring, halfTimeKnown, comebackWins};
}

/** Descriptive score history. The counters do not estimate match manipulation. */
export function matchIntegrityHistory({fixture, feed}: Candidate, now: number) {
  const kickoff = Date.parse(fixture.kickoff);
  const cutoff = predictionCutoff(fixture,now);
  const key = (row: Fixture) => JSON.stringify([
    new Date(row.kickoff).toISOString().slice(0, 10), row.division ?? "", teamKey(row.home), teamKey(row.away),
  ]);
  const selectedKey = Number.isFinite(kickoff) ? key(fixture) : null;
  const unique = new Map<string, FinalFixture>();
  const conflicting = new Set<string>();
  for (const row of feed.fixtures) {
    const start = Date.parse(row.kickoff);
    if (!Number.isFinite(cutoff) || !Number.isFinite(start) || row.id === fixture.id ||
        start + (row.dateOnly ? 2 * 86_400_000 : resultDelay) > cutoff ||
        (fixture.division ?? "") !== (row.division ?? "") || !validScore(row.score) ||
        row.regularTimeVerified === false || ((feed.league.cup || feed.league.forecastUnsupported) && row.regularTimeVerified !== true)) continue;
    const identity = key(row);
    if (identity === selectedKey) continue;
    const current = {...row, score: row.score};
    const previous = unique.get(identity);
    if (previous && previous.score.join() !== current.score.join()) conflicting.add(identity);
    else if (!previous) unique.set(identity, current);
    else if (JSON.stringify(previous.halfScore) !== JSON.stringify(current.halfScore)) {
      unique.set(identity, {...previous, halfScore: undefined});
    }
  }
  const history = [...unique].filter(([id]) => !conflicting.has(id)).map(([, row]) => row)
    .sort((a, b) => Date.parse(b.kickoff) - Date.parse(a.kickoff));
  const recent = (team: string) =>
    summarize(history.filter(row => sameTeam(row.home, team) || sameTeam(row.away, team)).slice(0, 10));
  return {league: summarize(history), home: recent(fixture.home), away: recent(fixture.away)};
}
