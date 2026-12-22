import { integrityCases } from "../data/match-integrity-cases";
import type { IntegrityArchiveFixture, IntegrityCase } from "../data/match-integrity-cases";
import { isWomensTeam, normalize, sameTeam, womensTeamName } from "./fixtures";
import type { Candidate } from "./fixtures";

const dayMs = 86_400_000;
const istanbulDay = (time: number) => new Date(time + 3 * 3_600_000).toISOString().slice(0, 10);
const archivePrefix = "integrity-archive:";

export const integrityStageLabels = {
  alleged: "Resmî iddia yayımlandı",
  sanction: "Resmî yaptırım kararı",
  attempt: "Teşebbüs nedeniyle yaptırım",
  "not-proven": "İddia kanıtlanmadı",
  upheld: "Yaptırım onandı",
  revoked: "İlk karar kaldırıldı",
};

const matchesSide = (team: string, name: string, aliases: readonly string[] = []) =>
  sameTeam(name, team) || aliases.some(alias => sameTeam(alias, team));

export function integrityNotices(candidate: Candidate, now: number) {
  const kickoff = Date.parse(candidate.fixture.kickoff);
  if (!Number.isFinite(kickoff) || !Number.isFinite(now)) return [];
  const {fixture, feed} = candidate;
  const day = istanbulDay(kickoff);
  const matching = integrityCases.filter(entry => entry.slug === feed.league.slug && entry.fixtures.some(match =>
    match.day === day && matchesSide(fixture.home, match.home, match.homeAliases) &&
    matchesSide(fixture.away, match.away, match.awayAliases),
  ));
  // A date-only notice becomes eligible after the publication day has elapsed.
  return matching.flatMap(entry => entry.notices)
    .filter(notice => Date.parse(notice.publishedOn) + dayMs <= now)
    .sort((a, b) => b.publishedOn.localeCompare(a.publishedOn));
}

const datePattern = /\b(?:\d{4}-\d{2}-\d{2}|\d{2}[./]\d{2}[./]\d{4})\b/g;
function archiveCandidate(entry: IntegrityCase, match: IntegrityArchiveFixture): Candidate {
  const fixture = {
    id: archivePrefix + match.id,
    home: match.home,
    away: match.away,
    kickoff: match.day + "T12:00:00Z",
    dateOnly: true,
    score: match.score,
  };
  const [year, month] = match.day.split("-").map(Number);
  const feed = {
    league: {id: entry.slug.toLowerCase(), slug: entry.slug, name: entry.competition, country: "Arşiv", cup: true},
    season: year - Number(!entry.slug.startsWith("INTL_") && month < 7),
    fixtures: [fixture],
    source: {name:"Maç kaydı", url:match.resultSource},
    fetchedAt: "",
  };
  return {fixture, feed};
}

export const isIntegrityArchiveCandidate = (candidate: Candidate) => candidate.fixture.id.startsWith(archivePrefix);

/** Selected cases can be opened with both team names and an explicit match day. */
export function searchIntegrityArchive(query: string, now: number, slug?: string): Candidate | null {
  const dates = query.match(datePattern);
  if (dates?.length !== 1 || !Number.isFinite(now)) return null;
  const date = dates[0];
  const day = date.includes("-") ? date : date.split(/[./]/).reverse().join("-");
  if (!Number.isFinite(Date.parse(day)) || day >= istanbulDay(now)) return null;
  const names = query.replace(date, " ").replace(/\(\s*[kw]\s*\)/giu, " kadın ");
  const words = normalize(names).split(" ").filter(word => word && !["vs", "v", "ile"].includes(word));
  function matchesPair({home, away, homeAliases, awayAliases}: IntegrityArchiveFixture) {
    if (!isWomensTeam(home) && isWomensTeam(names)) return false;
    const same = (input: string, team: string, aliases?: readonly string[]) =>
      matchesSide(isWomensTeam(team) ? womensTeamName(input) : input, team, aliases);
    return words.some((_, split) => {
      if (!split) return false;
      const first = words.slice(0, split).join(" ");
      const second = words.slice(split).join(" ");
      return (same(first, home, homeAliases) && same(second, away, awayAliases)) ||
        (same(second, home, homeAliases) && same(first, away, awayAliases));
    });
  }
  const candidates = integrityCases.flatMap(entry =>
    slug && slug !== entry.slug ? [] : entry.fixtures
      .filter(match => match.score && match.day === day && matchesPair(match))
      .map(match => archiveCandidate(entry, match)),
  );
  return candidates.length === 1 ? candidates[0] : null;
}

export function officialIntegrityResource(candidate: Candidate) {
  const {slug} = candidate.feed.league;
  if (slug.startsWith("UEFA_")) return {label:"UEFA disiplin duyuruları", url:"https://disciplinary.uefa.com/"};
  if (slug.startsWith("TUR_")) return {label:"TFF Tahkim Kurulu kararları", url:"https://www.tff.org/Default.aspx?pageId=1527"};
  if (slug.startsWith("ENG_")) return {label:"İngiltere Futbol Federasyonu disiplin duyuruları", url:"https://www.thefa.com/football-rules-governance/discipline"};
  if (slug.startsWith("AFC_")) return {label:"AFC disiplin kararları", url:"https://www.the-afc.com/en/more/disciplinary_matters.html"};
  return {label:"FIFA maç bütünlüğü kaynakları", url:"https://inside.fifa.com/en/legal/integrity/match-manipulation"};
}
