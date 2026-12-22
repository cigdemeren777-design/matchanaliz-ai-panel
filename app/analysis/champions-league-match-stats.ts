import archive from "./champions-league-match-stats.json";
import type {Fixture,Score} from "./fixtures";

type PhaseStats = {
  kickoff:string;
  source:string;
  score:number[];
  corners:number[];
  firstHalfCorners:number[];
  shots:number[];
  yellow?:number[];
  red?:number[];
  firstCards?:number;
  cardCorroboration?:string;
};

// Official full-time reports are attached only to an exact, completed
// league-stage fixture. The feed retains precedence on any conflicting field.
const reports: Readonly<Record<string,PhaseStats>> = archive;
function samePair(first:readonly number[],second:readonly number[]) {
  return first.length===2 && second.length===2 && first.every((value,i)=>value===second[i]);
}
const valid=(pair:readonly number[])=>pair.length===2&&pair.every(n=>Number.isInteger(n)&&n>=0&&n<=99);

export function attachChampionsLeagueStats(fixture:Fixture):Fixture {
  if (!fixture.championsLeaguePhase || fixture.regularTimeVerified!==true || !fixture.score) return fixture;
  const key=[fixture.kickoff.slice(0,10),fixture.home,fixture.away].join("|");
  const report=reports[key];
  if (!report || Date.parse(report.kickoff)!==Date.parse(fixture.kickoff) || !samePair(report.score,fixture.score)) return fixture;

  const counts={...fixture.counts};
  const pairs = {corners:report.corners,corners_1h:report.firstHalfCorners,yellow:report.yellow,red:report.red};
  if (fixture.shots && !samePair(fixture.shots,report.shots)) return fixture;
  for (const [kind,pair] of Object.entries(pairs)) {
    if (!pair || !valid(pair) || (kind==="corners_1h" && pair.some((n,i)=>n>report.corners[i]))) continue;
    const keys=["home_"+kind,"away_"+kind];
    if (keys.some((key,i)=>counts[key] && counts[key]!==String(pair[i]))) return fixture;
    keys.forEach((key,i)=>{counts[key]=String(pair[i]);});
  }
  return {...fixture,counts,shots:fixture.shots??(valid(report.shots)?report.shots as Score:undefined),
    ...(Number.isInteger(report.firstCards)&&report.firstCards!>=0&&report.firstCards!<=30 ?
      {firstHalfCardTotal:report.firstCards} : {}),statisticsSourceUrl:report.source,statisticsCorroborationUrl:report.cardCorroboration};
}
