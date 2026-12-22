import {countKinds,validEspnId} from "./count-history";
import type {CountHistory,FinalCountTotals} from "./count-history";
import {readCountPair,readFirstHalfCorners} from "./count-source-fields";
import {sameTeam} from "./fixtures";
import type {Candidate,Fixture,Score} from "./fixtures";

type Kind=keyof FinalCountTotals;
type CountResult={value:number|null;sources:string[]};
const valid=(value:unknown):value is number=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=0;
const sum=(pair:Score|null)=>pair?pair[0]+pair[1]:null;
const elapsed=2*3_600_000;

export function conflictingFinalSource(fixture:Fixture,history:CountHistory|null,now:number) {
  const report=history?.finalScore;
  const stamp=Date.parse(report?.kickoff??"");
  return report&&fixture.score&&validEspnId(report.id)&&Math.abs(stamp-Date.parse(fixture.kickoff))<=5*60_000&&
    stamp+elapsed<=now&&fixture.score.some((goals,side)=>goals!==report.score[side])
    ? "https://www.espn.com/soccer/match/_/gameId/"+report.id : null;
}

export function finalMatchCounts({fixture,feed}:Candidate,now:number,history:CountHistory|null) {
  const kickoff=Date.parse(fixture.kickoff);
  if (fixture.dateOnly||fixture.live||fixture.postponed||fixture.regularTimeVerified===false||!(kickoff+elapsed<=now)) return null;
  const reports:{source:string;totals:FinalCountTotals}[]=[];
  const disputed=conflictingFinalSource(fixture,history,now);
  const espn=history?.finalCounts;
  if (espn&&validEspnId(espn.id)&&Math.abs(Date.parse(espn.kickoff)-kickoff)<=5*60_000&&Date.parse(espn.kickoff)+elapsed<=now) {
    reports.push({source:"https://www.espn.com/soccer/match/_/gameId/"+espn.id,totals:espn.totals});
  }
  const collect=(row:Fixture,fallback?:string)=>{
    if (!row.score||row.dateOnly||row.statisticsObservedAt&&row.statisticsObservedAt>now||row.live||row.postponed||row.regularTimeVerified===false||
        ((feed.league.cup||fixture.knockoutStage||fixture.promotionPlayoff||row.knockoutStage||row.promotionPlayoff)&&row.regularTimeVerified!==true)||
        (row.scoreObservedAt&&!(Date.parse(row.scoreObservedAt)<=now))) return;
    const fields=row.counts??{};
    const yellow=sum(readCountPair(fields,"yellow"));
    const red=sum(readCountPair(fields,"red"));
    const source=row.statisticsSourceUrl??row.sourceUrl??fallback;
    if (!source) return;
    const first=(!row.periodObservedAt||row.periodObservedAt<=now)?row.firstHalfCardTotal??null:null;
    if(row.periodSourceUrl&&first!==null)reports.push({source:row.periodSourceUrl,
      totals:{corners:null,cornersFirstHalf:null,cards:null,cardsFirstHalf:first}});
    reports.push({source,totals:{
      corners:sum(readCountPair(fields,"corners")),cornersFirstHalf:sum(readFirstHalfCorners(fields)),
      cards:yellow!==null&&red!==null?yellow+red:null,cardsFirstHalf:row.periodSourceUrl?null:first,
    }});
  };
  collect(fixture,feed.source?.url);
  if (feed.shotHistory) for (const row of feed.shotHistory.fixtures) {
    if (Date.parse(row.kickoff)===kickoff&&sameTeam(row.home,fixture.home)&&sameTeam(row.away,fixture.away)&&
        (!fixture.score||fixture.score.every((goals,side)=>goals===row.score?.[side]))) collect(row,feed.shotHistory.source);
  }
  const result:Partial<Record<Kind,CountResult>>={};
  for (const kind of countKinds) {
    const available=reports.filter(report=>valid(report.totals[kind]));
    const first=available[0]?.totals[kind];
    if (first===undefined) continue;
    const bit=kind==="corners"?16:kind==="cards"||kind==="cardsFirstHalf"?32:0;
    const disagreement=!!((fixture.disputedFields??0)&bit);
    result[kind]={value:!disputed&&!disagreement&&available.every(report=>report.totals[kind]===first)?first:null,
      sources:[...new Set([...available.map(report=>report.source),...(disputed?[disputed]:[])])]};
  }
  for (const [first,full] of [["cardsFirstHalf","cards"],["cornersFirstHalf","corners"]] as const) {
    const half=result[first],total=result[full];
    if (half&&total&&half.value!==null&&total.value!==null&&half.value>total.value) {
      result[first]={value:null,sources:[...new Set([...half.sources,...total.sources])]};
    }
  }
  return Object.keys(result).length?result:null;
}
