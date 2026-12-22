import {championsLeagueSlug} from "./champions-league";
import type {CountHistory,CountHistoryMatch,RecentCountMatch} from "./count-history";
import {sameTeam} from "./fixtures";
import type {Candidate,Score} from "./fixtures";

type ReviewedMatch = {
  home:string; away:string; kickoff:string; score:Score; competition?:string;
  corners:Score|null; yellow:Score|null; red:Score|null; sources:[string,string];
};

const matches:ReviewedMatch[] = [
  {home:"Bayern München",away:"Bodø/Glimt",kickoff:"2026-09-10T19:00:00Z",score:[5,0],corners:[6,3],yellow:[0,1],red:[0,1],sources:[
    "https://www.footballcritic.com/uefa-champions-league-fc-bayern-munchen-fk-bodo-glimt/match-stats/4495753",
    "https://www.footballwebpages.co.uk/match/2026-2027/uefa-champions-league/bayern-munich/fk-bodglimt/591975"]},
  // Sky Sports and FootballCritic differ on Dortmund's corners. Keep the agreed cards.
  {home:"Bodø/Glimt",away:"B. Dortmund",kickoff:"2026-10-14T19:00:00Z",score:[1,0],corners:null,yellow:[0,2],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-fk-bodo-glimt-bv-borussia-09-dortmund/match-stats/4495773",
    "https://www.skysports.com/football/bodo-glimt-vs-borussia-dortmund/577625"]},
  {home:"Napoli",away:"Bodø/Glimt",kickoff:"2026-10-20T19:00:00Z",score:[4,3],corners:[2,5],yellow:[3,0],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-ssc-napoli-fk-bodo-glimt/match-stats/4495779",
    "https://www.skysports.com/football/napoli-vs-bodo-glimt/stats/577637"]},
  {home:"Bodø/Glimt",away:"Lille",kickoff:"2026-11-03T20:00:00Z",score:[0,0],corners:[3,4],yellow:[0,1],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-fk-bodo-glimt-lille-osc/match-stats/4495799",
    "https://www.theeditorial.org/match/champions-league/401915384/lille-vs-bodo-glimt"]},
  {home:"Tromsø",away:"Bodø/Glimt",kickoff:"2026-11-08T13:30:00Z",score:[0,2],competition:"Eliteserien",corners:[4,4],yellow:null,red:null,sources:[
    "https://lodiscore.com/football/match/tromso-il-vs-bodo-glimt-2912936/",
    "https://rojadirectaa.app/en/football/matches/2518478/tromso-vs-bodo-glimt"]},
  {home:"Molde",away:"Bodø/Glimt",kickoff:"2026-11-20T18:00:00Z",score:[2,4],competition:"Eliteserien",corners:[7,6],yellow:[2,0],red:[0,0],sources:[
    "https://www.worldsoccerdata.com/stats/norway/eliteserien/matches/molde-vs-bodo-glimt-20-11-2026",
    "https://accamate.com/match/1494808-molde-vs-bodo-glimt"]},
  {home:"AEK Athens",away:"LASK",kickoff:"2026-09-08T16:45:00Z",score:[1,0],corners:[7,3],yellow:[1,2],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-aek-lask-linz/match-stats/4495739",
    "https://www.theeditorial.org/match/champions-league/401915452/lask-linz-vs-aek-athens"]},
  {home:"LASK",away:"Liverpool",kickoff:"2026-10-14T16:45:00Z",score:[3,6],corners:[3,11],yellow:[1,0],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-lask-linz-liverpool-fc/match-stats/4495767",
    "https://www.tntsports.co.uk/football/champions-league/2026-2027/lask-liverpool_mtc21878460/live-stats.shtml"]},
  {home:"Sporting CP",away:"LASK",kickoff:"2026-10-21T19:00:00Z",score:[2,3],corners:[7,4],yellow:[2,5],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-sporting-cp-lask-linz/match-stats/4495786",
    "https://scorix.io/match-details.html?id=1635737"]},
  {home:"LASK",away:"S. Bratislava",kickoff:"2026-11-03T20:00:00Z",score:[4,0],corners:[8,2],yellow:[0,2],red:[0,0],sources:[
    "https://www.footballcritic.com/uefa-champions-league-lask-linz-ck-slovan-bratislava/match-stats/4495798",
    "https://www.footballwebpages.co.uk/match/2026-2027/uefa-champions-league/lask-linz/slovan-bratislava/592022"]},
  {home:"LASK",away:"Hartberg",kickoff:"2026-11-21T16:00:00Z",score:[2,1],competition:"Avusturya Bundesliga",corners:[8,6],yellow:[3,1],red:[0,0],sources:[
    "https://scoremondo.com/en/match/lask-linz-tsv-hartberg-31424911",
    "https://goalsoon.com/austrian-bundesliga-2627-matchday-13.html"]},
];

export function reviewedCountHistory({fixture,feed}:Candidate,cutoff:number):CountHistory|null {
  if (feed.league.slug!==championsLeagueSlug || !fixture.championsLeaguePhase ||
      Date.parse(fixture.kickoff)!==Date.parse("2026-11-24T17:45:00Z") ||
      !sameTeam(fixture.home,"Bodø/Glimt") || !sameTeam(fixture.away,"LASK") ||
      !Number.isFinite(cutoff)) return null;
  const records:CountHistoryMatch[]=matches.flatMap(match=>{
    const kickoff=Date.parse(match.kickoff);
    if (kickoff+7_200_000>Math.min(cutoff,Date.parse(fixture.kickoff))) return [];
    if (!match.competition) {
      const matching=feed.fixtures.filter(row=>Date.parse(row.kickoff)===kickoff && sameTeam(row.home,match.home) && sameTeam(row.away,match.away));
      const [row]=matching;
      if (matching.length!==1 || !row.regularTimeVerified || !row.championsLeaguePhase ||
          row.score?.[0]!==match.score[0] || row.score[1]!==match.score[1]) return [];
    }
    return [{id:"verified:"+match.kickoff,sourceUrl:match.sources[0],corroborationUrl:match.sources[1],
      kickoff:match.kickoff,home:match.home,away:match.away,competition:match.competition??"Şampiyonlar Ligi",
      corners:match.corners,yellow:match.yellow,red:match.red,cornersFirstHalf:null,firstHalfByTeam:null,
      crosses:null,blocks:null,firstHalfBlocks:null,crossChances:[],directCrossCorners:[]}];
  }).sort((a,b)=>Date.parse(b.kickoff)-Date.parse(a.kickoff));
  const forTeam=(team:string)=>records.filter(match=>sameTeam(match.home,team)||sameTeam(match.away,team));
  const home=forTeam(fixture.home),away=forTeam(fixture.away);
  const latest=(rows:CountHistoryMatch[],team:string):RecentCountMatch[]=>rows.slice(0,5).map(stats=>({...stats,stats,
    side:sameTeam(team,stats.home)?0:1}));
  return {status:"ready",sourceLabel:"Doğrulanmış Avrupa ve ulusal lig maçları",teams:[home,away],
    recent:[latest(home,fixture.home),latest(away,fixture.away)]};
}
