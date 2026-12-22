export const championsLeagueSlug = "UEFA_1_champions-league";
export const championsLeaguePhaseModel = "Şampiyonlar Ligi lig aşaması Poisson · deneysel";
export const championsLeagueAllVenueModel = "Şampiyonlar Ligi Poisson · iç ve dış saha · deneysel";

// UEFA's published 2026/27 league-phase calendar. Qualifying and knockout
// rounds can reuse round numbers, so the date and matchday must both agree.
// https://www.uefa.com/uefachampionsleague/news/02a8-2174c9e9019d-f909a77bd77a-1000--2026-27-champions-league-all-the-league-phase-fixtures-a/
const phaseDays: Readonly<Record<string, readonly string[]>> = {
  "1": ["2026-09-08", "2026-09-09", "2026-09-10"],
  "2": ["2026-10-13", "2026-10-14"],
  "3": ["2026-10-20", "2026-10-21"],
  "4": ["2026-11-03", "2026-11-04"],
  "5": ["2026-11-24", "2026-11-25"],
  "6": ["2026-12-08", "2026-12-09"],
  "7": ["2027-01-19", "2027-01-20"],
  "8": ["2027-01-27"],
};
export const championsLeaguePhaseCalendar=Object.values(phaseDays);

export function isChampionsLeaguePhaseDay(date: string, matchday?: string) {
  return matchday === undefined ? Object.values(phaseDays).some(days=>days.includes(date)) :
    Object.hasOwn(phaseDays,matchday) && phaseDays[matchday].includes(date);
}
