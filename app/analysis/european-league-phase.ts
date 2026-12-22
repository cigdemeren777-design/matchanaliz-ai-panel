import {championsLeaguePhaseCalendar,championsLeagueSlug} from "./champions-league";

type LeaguePhase = {
  name: string;
  calendar: string;
  halfTimeSource: string;
  matchdays: readonly (readonly string[])[];
};

// UEFA publishes separate calendars for each league phase. The same round
// numbers can occur in qualifying or knockouts, so both date and round matter.
const phases: Readonly<Record<string, LeaguePhase>> = Object.freeze({
  "UEFA_1_europa-league": {
    name: "Avrupa Ligi",
    calendar: "https://www.uefa.com/uefaeuropaleague/news/02a8-2174cafa5bb6-82bbc20c9b92-1000--2026-27-europa-league-all-the-league-phase-fixtures-and-re/",
    halfTimeSource: "https://goalkhabar.com/europa-league/results/",
    matchdays: [["2026-09-16","2026-09-17"],["2026-10-15"],["2026-10-22"],
      ["2026-11-04","2026-11-05"],["2026-11-26"],["2026-12-10"],["2027-01-21"],["2027-01-28"]],
  },
  "UEFA_1_conference-league": {
    name: "Konferans Ligi",
    calendar: "https://www.uefa.com/uefaconferenceleague/news/02a8-2174cb200f25-b94693ddff4e-1000--2026-27-conference-league-all-the-league-phase-fixtures/",
    halfTimeSource: "https://www.footballpyramids.com/europe/conference-league/",
    matchdays: [["2026-10-15"],["2026-10-22"],["2026-11-05"],["2026-11-26"],["2026-12-10"],["2026-12-17"]],
  },
});

export function europeanLeaguePhaseFor(slug: string): LeaguePhase | undefined {
  return Object.hasOwn(phases, slug) ? phases[slug] : undefined;
}

export function isEuropeanLeaguePhaseDay(slug: string, season: number, date: string, matchday: string) {
  if (season !== 2026 || !/^[1-8]$/.test(matchday)) return false;
  return europeanLeaguePhaseFor(slug)?.matchdays[Number(matchday)-1]?.includes(date) === true;
}

/** The previous scheduled round can legitimately be several weeks old. */
export function hasPreviousEuropeanRound(slug:string, previousKickoff:string, targetKickoff:string) {
  const calendar=slug===championsLeagueSlug?championsLeaguePhaseCalendar:europeanLeaguePhaseFor(slug)?.matchdays;
  const next=calendar?.findIndex(days=>days.includes(targetKickoff.slice(0,10)))??-1;
  return next>0&&calendar![next-1].includes(previousKickoff.slice(0,10));
}
