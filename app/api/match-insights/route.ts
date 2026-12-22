import {espnReadSession} from "../../../lib/espn-soccer";
import {sourceStorageUsage} from "../../../lib/source-context";
import {completedMatchSummary,saveVerifiedSummary} from "../../../lib/source-match-records";
import {isWomensLeague} from "../../analysis/womens-catalog";
import {espnFixtureDates,espnHistoryIdentity,espnLeagues,historyCompetitionCodes,matchEspnEvent,playerForecasts,providerOdds,reconcileEspnHistory,summaryMatchesEspnEvent} from "../../analysis/match-insights";
import type {EspnEvent,EspnSummary,MatchInsights} from "../../analysis/match-insights";

export const dynamic="force-dynamic";
const result=(data:MatchInsights,status=200)=>Response.json({...data,sourceStorage:sourceStorageUsage()},{status,headers:{"Cache-Control":"no-store"}});
const eventId=(id:unknown)=>typeof id==="string"&&/^\d{5,12}$/.test(id);

export async function GET(request:Request) {
  const query=new URL(request.url).searchParams;
  const slug=query.get("league")??"";
  const league=Object.hasOwn(espnLeagues,slug)?espnLeagues[slug]:"";
  const kickoff=Date.parse(query.get("kickoff")??"");
  const home=query.get("home")?.trim()??"", away=query.get("away")?.trim()??"";
  const now=Date.now();
  const {read, issues,observedAt:sourceObservedAt} = espnReadSession(query.get("refresh")==="1");
  if (!league||!Number.isFinite(kickoff)||!home||!away||home===away||home.length>100||away.length>100
      ||kickoff<now-180*86_400_000||kickoff>now+40*86_400_000) return result({status:"unmatched"});
  const day=espnFixtureDates(kickoff);
  try {
    const scoreboard=await read<{events?:EspnEvent[]}>(league+"/scoreboard?dates="+day,5*60_000,"fixture");
    const match=matchEspnEvent(scoreboard.events??[],home,away,kickoff,isWomensLeague(slug));
    if (!match||!eventId(match.event.id)||!match.teams.every(eventIdOrTeam)) return result({status:"unmatched"});
    const summary=(id:string,ttl:number,competition=league)=>read<EspnSummary>(competition+"/summary?event="+id,ttl,"summary");
    const cutoff=Math.min(now,kickoff,Date.parse(match.event.date)),year=new Date(cutoff).getUTCFullYear();
    const current=await Promise.allSettled([summary(match.event.id,2*60_000)]).then(rows=>rows[0]);
    const histories=await Promise.all(match.teams.map(async team=>{
      const competitions=historyCompetitionCodes(league);
      const reads=await Promise.allSettled(competitions.flatMap(code=>[year,year-1].map(async season=>{
        const data=await read<{events?:EspnEvent[]}>(code+"/teams/"+team+"/schedule?season="+season,15*60_000,"history");
        return (data.events??[]).flatMap(event=>{
          const status=event.competitions?.[0]?.status?.type?.name;
          const competition=code==="all"?event.league?.slug:code;
          return eventId(event.id)&&["STATUS_FULL_TIME","STATUS_FINAL_AET","STATUS_FINAL_PEN"].includes(status??"")&&
            Date.parse(event.date)+3*60*60_000<=cutoff&&Date.parse(event.date)>=cutoff-730*86_400_000&&
            event.competitions?.[0]?.competitors?.some(side=>side.team?.id===team)&&competition&&/^[a-z0-9.]+$/.test(competition)?[{event,competition}]:[];
        });
      })));
      return reconcileEspnHistory(reads.flatMap(item=>item.status==="fulfilled"?item.value:[]),5);
    }));
    const currentValue=current.status==="fulfilled"?current.value:null;
    const currentData=currentValue&&summaryMatchesEspnEvent(match.event,currentValue)?currentValue:{};
    const summaries=new Map<string,EspnSummary>();
    const keys=[...new Map(histories.flat().filter(row=>!row.conflict).map(row=>[espnHistoryIdentity(row.event),row])).values()];
    await Promise.all(keys.map(async ({event,competition})=>{
      const resolved=await completedMatchSummary(event,()=>summary(event.id,60*60_000,competition));
      if(!resolved)return;
      summaries.set(espnHistoryIdentity(event),resolved.data);
      if(!resolved.stored)await saveVerifiedSummary(event,resolved.data,competition,sourceObservedAt(competition+"/summary?event="+event.id)??Date.now());
    }));
    const output=match.teams.map((team,index)=>playerForecasts(histories[index].map(({event,conflict})=>{
      return conflict?null:summaries.get(espnHistoryIdentity(event))??null;
    }),currentData,team));
    const market=currentData.header?.id===match.event.id?providerOdds(currentData,sourceObservedAt(league+"/summary?event="+match.event.id)??Date.now(),Math.min(kickoff,Date.parse(match.event.date))):undefined;
    return result({status:"ready",sourceIssues:issues,source:"https://www.espn.com/soccer/match/_/gameId/"+match.event.id,
      squads:[output[0].squad,output[1].squad],lineup:[output[0].confirmed,output[1].confirmed],players:[output[0].predictions,output[1].predictions],
      playerWindows:output.map(item=>({matches:item.matches,available:item.available,leader:item.leader})) as MatchInsights["playerWindows"],market});
  } catch {
    return result({status:"unavailable",sourceIssues:issues},503);
  }
}

function eventIdOrTeam(id:string) { return /^\d{1,12}$/.test(id); }
