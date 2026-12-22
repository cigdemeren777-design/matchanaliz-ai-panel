import {sourceContext} from "./source-context";
import {readCountMatch,countMatchTotal} from "../app/analysis/count-history";
import {readPlayerAppearances,summaryMatchesEspnEvent} from "../app/analysis/match-insights";
import type {EspnEvent,EspnSummary} from "../app/analysis/match-insights";
const parserVersion="espn-detail-v59";
const completed=(data:EspnSummary)=>["STATUS_FULL_TIME","STATUS_FINAL_AET","STATUS_FINAL_PEN"].includes(data.header?.competitions?.[0]?.status?.type?.name??"");

export async function completedMatchSummary(event:EspnEvent,load:()=>Promise<EspnSummary>) {
 const valid=(data:EspnSummary)=>completed(data)&&summaryMatchesEspnEvent(event,data);
 try {
  const data=await load();
  if(valid(data))return {data,stored:false};
 }catch{}
 // The provider can list a historical match under another competition path.
 // Reuse only a completed snapshot linked to a verified public match record.
 const context=sourceContext(),db=context?.db;
 if(!db||!/^\d{1,12}$/.test(event.id))return null;
 try {
  const now=Date.now();
  const row=await db.prepare(`SELECT s.payload,s.observed_at,s.expires_at FROM matchanaliz_source_matches m
   JOIN matchanaliz_source_snapshots s ON s.key=m.competition||'/summary?event='||m.event_id
   WHERE m.key=? AND m.parser_version=? AND s.completed=1 AND s.retained_until>?`)
   .bind(`espn:${event.id}`,parserVersion,now).first<{payload:string;observed_at:number;expires_at:number}>();
  if(!row)return null;
  const data=JSON.parse(row.payload) as EspnSummary;
  if(!valid(data))return null;
  context.usage.persistentHits++;
  if(row.expires_at<=now)context.usage.staleUses++;
  context.usage.oldestSnapshotAt=Math.min(context.usage.oldestSnapshotAt??Infinity,row.observed_at);
  return {data,stored:true};
 }catch{context.usage.persistenceFailures++;return null;}
}
/** Store only source/schedule identity-checked, completed public match evidence.
 * Null fields remain null; this is not a complete-statistics guarantee. */
export async function saveVerifiedSummary(event:EspnEvent,data:EspnSummary,competition:string,observedAt:number){
 const context=sourceContext(),db=context?.db;if(!db)return;
 const c=data.header?.competitions?.[0],scheduled=event.competitions?.[0];
 if(data.header?.id!==event.id||!/^\d{1,12}$/.test(event.id)||!c||data.header?.competitions?.length!==1||event.competitions?.length!==1||Date.parse(c.date??"")!==Date.parse(event.date)||
  !["STATUS_FULL_TIME","STATUS_FINAL_AET","STATUS_FINAL_PEN"].includes(c.status?.type?.name??"")||
  Date.parse(event.date)+3*3600000>Date.now()||!/^[a-z0-9.]+$/.test(competition))return;
 const sides=["home","away"].map(side=>{
  const source=c.competitors?.filter(t=>t.homeAway===side)??[],expected=scheduled?.competitors?.filter(t=>t.homeAway===side)??[];
  return source.length===1&&expected.length===1&&source[0].team?.id===expected[0].team?.id?source[0].team?.id:null;
 });
 if(sides.some(id=>!id||!/^\d{1,12}$/.test(id))||sides[0]===sides[1])return;
 const counts=readCountMatch(event,data,competition),players=sides.map(id=>readPlayerAppearances(data,id!));
 try{
  await db.prepare(`INSERT INTO matchanaliz_source_matches(key,competition,event_id,kickoff,home_id,away_id,counts,players,player_count,cards,corners,first_half_cards,first_half_corners,parser_version,observed_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET competition=excluded.competition,kickoff=excluded.kickoff,home_id=excluded.home_id,away_id=excluded.away_id,counts=excluded.counts,players=excluded.players,player_count=excluded.player_count,cards=excluded.cards,corners=excluded.corners,first_half_cards=excluded.first_half_cards,first_half_corners=excluded.first_half_corners,parser_version=excluded.parser_version,observed_at=excluded.observed_at WHERE excluded.observed_at>=matchanaliz_source_matches.observed_at`).bind(`espn:${event.id}`,competition,event.id,event.date,sides[0],sides[1],counts?JSON.stringify(counts):null,JSON.stringify(players),players.flat().length,counts?countMatchTotal(counts,"cards"):null,counts?countMatchTotal(counts,"corners"):null,counts?countMatchTotal(counts,"cardsFirstHalf"):null,counts?countMatchTotal(counts,"cornersFirstHalf"):null,parserVersion,observedAt).run();
  await db.prepare("DELETE FROM matchanaliz_source_matches WHERE key IN (SELECT key FROM matchanaliz_source_matches ORDER BY observed_at DESC LIMIT 50 OFFSET 10000)").run();
 }catch{context!.usage.persistenceFailures++;}
}
