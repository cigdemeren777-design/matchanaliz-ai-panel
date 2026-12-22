import {championsLeagueSlug,isChampionsLeaguePhaseDay} from "./champions-league";
import {sameTeam} from "./fixtures";
import type {Candidate,Score} from "./fixtures";

type PhaseCardMatch = {
  home:string;
  away:string;
  kickoff:string;
  score:Score;
  firstHalf:Score;
  secondHalf:Score;
  yellow:Score;
  sources:readonly [string,string];
};

// The two halves were checked against match totals. The sources explicitly
// report zero red cards in these fixtures, including no second-yellow send-offs.
const reviewed:readonly PhaseCardMatch[] = [
  {home:"Club Brugge",away:"Aston Villa",kickoff:"2026-09-08T16:45:00Z",score:[2,3],firstHalf:[0,1],secondHalf:[3,2],yellow:[3,3],sources:[
    "https://www.laliga.com/en-ES/match/temporada-2026-2027-champions-league-club-brujas-a-villa-1",
    "https://www.footballcritic.com/uefa-champions-league-club-brugge-kv-aston-villa-fc/match-stats/4495740"]},
  {home:"Sporting CP",away:"Galatasaray",kickoff:"2026-09-09T19:00:00Z",score:[3,1],firstHalf:[2,0],secondHalf:[0,3],yellow:[2,3],sources:[
    "https://www.laliga.com/en-ES/match/temporada-2026-2027-champions-league-sporting-portugal-galatasaray-1",
    "https://www.footballcritic.com/uefa-champions-league-sporting-cp-galatasaray-sk/match-stats/4495747"]},
  {home:"Galatasaray",away:"Barcelona",kickoff:"2026-10-13T19:00:00Z",score:[1,4],firstHalf:[0,0],secondHalf:[2,0],yellow:[2,0],sources:[
    "https://www.laliga.com/en-AR/match/temporada-2026-2027-champions-league-galatasaray-fc-barcelona-2",
    "https://www.footballcritic.com/uefa-champions-league-galatasaray-sk-fc-barcelona/match-stats/4495760"]},
  {home:"Aston Villa",away:"Fenerbahçe",kickoff:"2026-10-14T19:00:00Z",score:[6,0],firstHalf:[0,1],secondHalf:[0,1],yellow:[0,2],sources:[
    "https://www.laliga.com/en-ES/match/temporada-2026-2027-champions-league-a-villa-fenerbahce-2",
    "https://www.footballcritic.com/uefa-champions-league-aston-villa-fc-fenerbahce-sk/match-stats/4495768"]},
  {home:"Lille",away:"Galatasaray",kickoff:"2026-10-21T16:45:00Z",score:[2,4],firstHalf:[1,0],secondHalf:[2,1],yellow:[3,1],sources:[
    "https://www.skysports.com/football/lille-vs-galatasaray/live/577647",
    "https://www.footballcritic.com/uefa-champions-league-lille-osc-galatasaray-sk/match-stats/4495784"]},
  {home:"Aston Villa",away:"Viking",kickoff:"2026-10-21T19:00:00Z",score:[3,1],firstHalf:[0,0],secondHalf:[0,0],yellow:[0,0],sources:[
    "https://www.skysports.com/football/aston-villa-vs-viking/stats/577642",
    "https://www.footballcritic.com/uefa-champions-league-aston-villa-fc-viking-fk/match-stats/4495787"]},
  {home:"Galatasaray",away:"Stuttgart",kickoff:"2026-11-03T17:45:00Z",score:[2,0],firstHalf:[1,3],secondHalf:[2,2],yellow:[3,5],sources:[
    "https://www.laliga.com/en-ES/match/temporada-2026-2027-champions-league-galatasaray-vfb-stuttgart-4",
    "https://www.footballcritic.com/uefa-champions-league-galatasaray-sk-vfb-stuttgart/match-stats/4495793"]},
  {home:"Barcelona",away:"Aston Villa",kickoff:"2026-11-03T20:00:00Z",score:[3,0],firstHalf:[1,3],secondHalf:[0,0],yellow:[1,3],sources:[
    "https://www.laliga.com/en-CA/match/temporada-2026-2027-champions-league-fc-barcelona-a-villa-4",
    "https://dave.sport/football/champions-league/2026-27/match/barcelona-vs-aston-villa/"]},
];

export type PhaseCardEvidence = PhaseCardMatch & {id:string;total:number};

export function samePhaseCardFixture(card:PhaseCardMatch,match:{kickoff:string;home:string;away:string}) {
  return Date.parse(card.kickoff)===Date.parse(match.kickoff) && sameTeam(card.home,match.home) && sameTeam(card.away,match.away);
}

export function championsLeagueCardHistory({fixture,feed}:Candidate,now:number):PhaseCardEvidence[] {
  const kickoff=Date.parse(fixture.kickoff);
  if (feed.league.slug!==championsLeagueSlug || !fixture.championsLeaguePhase || !Number.isFinite(kickoff) ||
      !Number.isFinite(now) || !isChampionsLeaguePhaseDay(fixture.kickoff.slice(0,10))) return [];

  const cutoff=Math.min(now,kickoff);
  const teams=[fixture.home,fixture.away];
  return reviewed.flatMap(card=>{
    if (Date.parse(card.kickoff)+2*3_600_000>cutoff ||
        !teams.some(team=>sameTeam(card.home,team)||sameTeam(card.away,team)) ||
        !card.yellow.every((value,side)=>card.firstHalf[side]+card.secondHalf[side]===value)) return [];
    const matched=feed.fixtures.filter(row=>samePhaseCardFixture(card,row));
    const row=matched[0];
    if (matched.length!==1 || !row.championsLeaguePhase || !row.regularTimeVerified ||
        row.score?.[0]!==card.score[0] || row.score[1]!==card.score[1]) return [];
    return [{...card,id:row.id,total:card.firstHalf[0]+card.firstHalf[1]}];
  }).reverse();
}
