import type {Score} from "./fixtures";

export const leagueGoalCalibrationName = "Takım gücü Dixon–Coles · gol dengesi v121";
const availableFrom = Date.parse("2026-11-30T00:00:00Z");
const testedLeagues = new Set([
  "ENG_1_premier-league","GER_1_bundesliga","ITA_1_serie-a",
  "ESP_1_la-liga","FRA_1_ligue-1","TUR_1_super-lig",
]);

// Joint 1X2 and goal-total log-loss fit on 2022/23–2023/24. Applying the
// change to the rates keeps related market probabilities on one score grid.
export function calibratedLeagueRates(league: string, cutoff: number, home: number, away: number): Score | null {
  if (!(cutoff>=availableFrom) || !testedLeagues.has(league) || !(home>0 && away>0)) return null;
  const total=home+away;
  const updatedTotal=Math.exp(Math.log(total)+0.020009862134363825-0.1892169805709845*Math.log(total/2.6));
  const homeShare=1/(1+Math.exp(-(0.007524561949526656+1.1383362756074526*Math.log(home/away))));
  return [updatedTotal*homeShare,updatedTotal*(1-homeShare)];
}
