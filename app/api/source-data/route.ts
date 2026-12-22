import {sourceContext} from "../../../lib/source-context";
import type {SourceDataOverview} from "../../analysis/source-data-types";
export const dynamic="force-dynamic";
export async function GET(){
 const checkedAt=Date.now(),db=sourceContext()?.db;
 const reply=(data:SourceDataOverview,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
 if(!db)return reply({status:"unavailable",checkedAt},503);
 try{
  const competitions=await db.prepare(`SELECT competition,COUNT(*) AS matches,SUM(cards IS NOT NULL) AS withCards,SUM(corners IS NOT NULL) AS withCorners,SUM(first_half_cards IS NOT NULL) AS withFirstHalfCards,SUM(first_half_corners IS NOT NULL) AS withFirstHalfCorners,SUM(player_count>0) AS withPlayers,SUM(player_count) AS playerObservations,MAX(observed_at) AS lastObservedAt FROM matchanaliz_source_matches GROUP BY competition ORDER BY competition LIMIT 100`).all();
  const snapshots=await db.prepare("SELECT COUNT(*) AS count,COALESCE(SUM(bytes),0) AS bytes FROM matchanaliz_source_snapshots WHERE retained_until>?").bind(checkedAt).first<{count:number;bytes:number}>();
  const failures=await db.prepare("SELECT SUM(retry_at>?) AS pending,MAX(attempted_at) AS lastAttempt FROM matchanaliz_source_failures").bind(checkedAt).first<{pending:number|null;lastAttempt:number|null}>();
  return reply({status:"ready",checkedAt,competitions:competitions.results as NonNullable<SourceDataOverview["competitions"]>,snapshots:snapshots?.count??0,bytes:snapshots?.bytes??0,pendingRetries:failures?.pending??0,lastAttemptAt:failures?.lastAttempt??null});
 }catch{return reply({status:"unavailable",checkedAt},503);}
}
