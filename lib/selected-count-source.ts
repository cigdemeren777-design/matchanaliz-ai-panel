import {espnPeriodScore} from "../app/analysis/period-scores";
import {countMatchTotal,readCountMatch,validEspnId} from "../app/analysis/count-history";
import type {CountHistory} from "../app/analysis/count-history";
import {espnFixtureDates,espnLeagues,matchEspnEvent,summaryMatchesEspnEvent} from "../app/analysis/match-insights";
import type {EspnEvent,EspnSummary} from "../app/analysis/match-insights";
import {isWomensLeague} from "../app/analysis/womens-catalog";
import {espnReadSession} from "./espn-soccer";
import {completedMatchSummary,saveVerifiedSummary} from "./source-match-records";
import {sourceContext} from "./source-context";

const resultDelay=2*3_600_000;

function regulationScore(competition:NonNullable<EspnEvent["competitions"]>[number]|undefined) {
  if(competition?.status?.type?.name!=="STATUS_FULL_TIME"||competition.competitors?.length!==2)return null;
  const goals=["home","away"].map(side=>competition.competitors?.find(row=>row.homeAway===side)?.score);
  return goals.every(value=>/^\d{1,2}$/.test(String(value))&&Number(value)<=30)?goals.map(Number) as [number,number]:null;
}

export function countReport(event:EspnEvent,summary:EspnSummary,league:string):CountHistory["finalCounts"] {
  if(!validEspnId(event.id)||event.competitions?.[0]?.status?.type?.name!=="STATUS_FULL_TIME"||
     summary.header?.competitions?.[0]?.status?.type?.name!=="STATUS_FULL_TIME")return undefined;
  const row=readCountMatch(event,summary,league);
  if(!row)return undefined;
  const totals={
    cards:countMatchTotal(row,"cards"),cardsFirstHalf:countMatchTotal(row,"cardsFirstHalf"),
    corners:countMatchTotal(row,"corners"),cornersFirstHalf:countMatchTotal(row,"cornersFirstHalf"),
  };
  return Object.values(totals).some(value=>value!==null)?{id:event.id,kickoff:event.date,totals}:undefined;
}

export function selectedFinalReport(event:EspnEvent,summary:EspnSummary,league:string):CountHistory|undefined {
  const scheduled=event.competitions?.[0],played=summary.header?.competitions?.[0];
  if(!validEspnId(event.id)||scheduled?.status?.type?.name!=="STATUS_FULL_TIME"||
    played?.status?.type?.name!=="STATUS_FULL_TIME"||!summaryMatchesEspnEvent(event,summary))return undefined;
  const score=regulationScore(played),boardScore=regulationScore(scheduled);
  if(score&&boardScore&&score.some((goals,side)=>goals!==boardScore[side]))return undefined;
  const row=readCountMatch(event,summary,league),shots=row?.shotsOnTarget,finalCounts=countReport(event,summary,league);
  if(!finalCounts&&!shots&&!score)return undefined;
  const details=score?espnPeriodScore(played,score,summary):{};
  const board=score?espnPeriodScore(scheduled,score):{};
  const half=details.halfConflict||board.halfConflict||board.halfScore&&details.halfScore?.some((n,i)=>n!==board.halfScore![i])
    ?{halfConflict:true as const}:details.halfScore?details:board;
  return {status:"ready",finalCounts,
    ...(shots?{finalShots:{id:event.id,counts:shots}}:{}),...(score?{finalScore:{id:event.id,kickoff:event.date,score,...half}}:{})};
}

/** A compact verified match report can outlive a failing scoreboard. */
export async function readSavedFinalCountReport(slug:string,home:string,away:string,kickoff:number,now:number,expectedEvent?:string) {
  const context=sourceContext(),db=context?.db;
  if(!db||!Object.hasOwn(espnLeagues,slug)||!(kickoff+resultDelay<=now))return undefined;
  const league=espnLeagues[slug];
  const bound=(minutes:number)=>new Date(kickoff+minutes*60_000).toISOString().slice(0,16);
  try {
    const {results}=await db.prepare(`SELECT m.event_id,m.kickoff,m.home_id,m.away_id,s.payload,s.observed_at,s.expires_at
      FROM matchanaliz_source_matches m JOIN matchanaliz_source_snapshots s ON s.key=m.competition||'/summary?event='||m.event_id
      WHERE m.competition=? AND m.kickoff>=? AND m.kickoff<? AND m.observed_at<=? AND s.observed_at<=?
        AND s.retained_until>? AND s.completed=1 LIMIT 17`)
      .bind(league,bound(-5),bound(6),now,now,now).all<{event_id:string;kickoff:string;home_id:string;away_id:string;payload:string;observed_at:number;expires_at:number}>();
    if(results.length>16)return undefined;
    const matched=results.flatMap(row=>{
      if(!validEspnId(row.event_id)||expectedEvent&&row.event_id!==expectedEvent||!(Date.parse(row.kickoff)+resultDelay<=now)||
        !(Date.parse(row.kickoff)+resultDelay<=row.observed_at))return [];
      let summary:EspnSummary;try{summary=JSON.parse(row.payload);}catch{return [];}
      const event={id:row.event_id,date:row.kickoff,competitions:summary.header?.competitions};
      const selection=matchEspnEvent([event],home,away,kickoff,isWomensLeague(slug));
      if(!selection||selection.teams[0]!==row.home_id||selection.teams[1]!==row.away_id)return [];
      return [{row,report:selectedFinalReport(event,summary,league)}];
    });
    if(matched.length!==1)return undefined;
    const [{row,report}]=matched;
    if(!report?.finalScore)return undefined;
    context!.usage.persistentHits++;
    if(row.expires_at<=now)context!.usage.staleUses++;
    context!.usage.oldestSnapshotAt=Math.min(context!.usage.oldestSnapshotAt??Infinity,row.observed_at);
    return {...report,partial:true,sourceLabel:"ESPN · kayıtlı maç raporu"};
  }catch{context!.usage.persistenceFailures++;return undefined;}
}

export async function fetchFinalCountReport(slug:string,home:string,away:string,kickoff:number,now:number):Promise<CountHistory|undefined> {
  if(!Object.hasOwn(espnLeagues,slug)||!(kickoff+resultDelay<=now))return undefined;
  const league=espnLeagues[slug],{read,observedAt}=espnReadSession(false);
  const board=await read<{events?:EspnEvent[]}>(league+"/scoreboard?dates="+espnFixtureDates(kickoff),300_000,"fixture").catch(()=>null);
  if(!board)return readSavedFinalCountReport(slug,home,away,kickoff,now);
  const match=matchEspnEvent(board.events??[],home,away,kickoff,isWomensLeague(slug));
  if(!match||match.event.competitions?.[0]?.status?.type?.name!=="STATUS_FULL_TIME"||
      !(Date.parse(match.event.date)+resultDelay<=now))return undefined;
  const path=league+"/summary?event="+match.event.id;
  const final=await completedMatchSummary(match.event,()=>read<EspnSummary>(path,6*3_600_000,"summary"));
  if(!final)return readSavedFinalCountReport(slug,home,away,kickoff,now,match.event.id);
  const report=selectedFinalReport(match.event,final.data,league);
  if(report&&!final.stored)await saveVerifiedSummary(match.event,final.data,league,observedAt(path)??now);
  return report;
}
