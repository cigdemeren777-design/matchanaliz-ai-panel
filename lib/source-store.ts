import type {DetailSourceIssue} from "../app/analysis/detail-source";
import {sourceContext} from "./source-context";
export type FailureReason=DetailSourceIssue["reason"];
export class SourceReadError extends Error {
 constructor(readonly reason:FailureReason,readonly status?:number,readonly retryAt?:number){super("Provider read failed");}
}
export function sourceFailure(error:unknown):{reason:FailureReason;status?:number}{
 return error instanceof SourceReadError?{reason:error.reason,status:error.status}:
  {reason:error instanceof Error&&["AbortError","TimeoutError"].includes(error.name)?"timeout":"network"};
}
export function sourceKind(path:string){return path.includes("/summary?")?"summary":path.includes("/schedule?")?"history":"fixture";}
export function validSourcePath(path:string){return /^[a-z0-9.]+\/(?:scoreboard\?dates=\d{8}(?:-\d{8})?(?:&limit=\d{1,4})?|teams\/\d{1,12}\/schedule\?season=\d{4}|summary\?event=\d{1,12})$/.test(path);}
const own=(value:unknown)=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const fields=(value:unknown,keys:string[])=>Object.fromEntries(keys.filter(key=>own(value)[key]!==undefined).map(key=>[key,own(value)[key]]));
const arr=(value:unknown)=>Array.isArray(value)?value:[];
function team(value:unknown){return fields(value,["id","displayName","shortDisplayName","name"]);}
function competition(value:unknown){const c=own(value);return {...fields(c,["date","status","neutralSite"]),competitors:arr(c.competitors).map(side=>({...fields(side,["homeAway","score"]),
  ...(Array.isArray(own(side).linescores)?{linescores:arr(own(side).linescores).slice(0,5).map(line=>fields(line,["period","value"]))}:{}),team:team(own(side).team)}))};}
function play(value:unknown){const p=own(value);return {...fields(p,["id","type","period","text","clock"]),...(p.team?{team:team(p.team)}:{}),...(p.participants?{participants:arr(p.participants).map(row=>({athlete:fields(own(row).athlete,["id"])}))}:{})};}
/** Minimize public provider snapshots without manufacturing missing fields. */
export function compactSource(path:string,value:unknown):unknown {
 const d=own(value);
 if(sourceKind(path)!=="summary")return {...fields(d,["leagues"]),events:arr(d.events).map(e=>({...fields(e,["id","date","league"]),competitions:arr(own(e).competitions).map(competition)}))};
 const h=own(d.header),box=own(d.boxscore);
 return {...(d.header?{header:{...fields(h,["id"]),competitions:arr(h.competitions).map(competition)}}:{}),
  ...(d.boxscore?{boxscore:{teams:arr(box.teams).map(t=>({...fields(t,["homeAway","statistics"]),team:team(own(t).team)}))}}:{}),
  ...(d.rosters?{rosters:arr(d.rosters).map(t=>({...fields(t,["homeAway"]),team:team(own(t).team),roster:arr(own(t).roster).map(p=>({...fields(p,["starter","active","subbedIn","subbedOut","position","stats","plays"]),athlete:fields(own(p).athlete,["id","displayName"])}))}))}:{}),
  ...(d.keyEvents?{keyEvents:arr(d.keyEvents).map(play)}:{}),...(d.commentary?{commentary:arr(d.commentary).map(row=>({...fields(row,["text"]),...(own(row).play?{play:play(own(row).play)}:{})}))}:{}),
  // Betting prices are deliberately not persisted or revived from storage.
  };
}
export function completedSnapshot(path:string,value:unknown,now:number){
 if(sourceKind(path)!=="summary")return false;
 const d=own(value),h=own(d.header),cs=arr(h.competitions);if(cs.length!==1||h.id!==new URLSearchParams(path.split("?")[1]).get("event"))return false;
 const c=own(cs[0]),time=Date.parse(String(c.date??""));
 return ["STATUS_FULL_TIME","STATUS_FINAL_AET","STATUS_FINAL_PEN"].includes(String(own(own(c.status).type).name))&&Number.isFinite(time)&&time+3*3600000<=now;
}
type Snapshot={payload:string;observed_at:number;expires_at:number;completed:number};
export type SourceResult<T>={data:T;observedAt:number;expiresAt:number;origin:"network"|"persistent"|"stale"};
export async function readStoredSource<T>(path:string,ttl:number,refresh:boolean,load:()=>Promise<T>):Promise<SourceResult<T>>{
 const context=sourceContext(),db=context?.db,now=Date.now(),competition=path.split("/")[0],kind=sourceKind(path);
 let saved:Snapshot|null=null;
 const persistenceError=()=>{if(context)context.usage.persistenceFailures++;};
 if(db&&validSourcePath(path))try{saved=await db.prepare("SELECT payload, observed_at, expires_at, completed FROM matchanaliz_source_snapshots WHERE key=? AND retained_until>?").bind(path,now).first<Snapshot>();}catch{persistenceError();}
 const reuse=(row:Snapshot,stale=false):SourceResult<T>=>{
  const data=JSON.parse(row.payload) as T;
  if(context){context.usage.persistentHits++;if(stale)context.usage.staleUses++;context.usage.oldestSnapshotAt=Math.min(context.usage.oldestSnapshotAt??Infinity,row.observed_at);}
  return {data,observedAt:row.observed_at,expiresAt:row.expires_at,origin:stale?"stale":"persistent"};
 };
 if(saved&&!refresh&&saved.expires_at>now)try{return reuse(saved);}catch{saved=null;persistenceError();}
 let blocked:SourceReadError|undefined;
 if(db&&validSourcePath(path))try{
  const f=await db.prepare("SELECT reason,status,retry_at FROM matchanaliz_source_failures WHERE key=? AND retry_at>?").bind(path,now).first<{reason:FailureReason;status:number|null;retry_at:number}>();
  if(f){blocked=new SourceReadError(f.reason,f.status??undefined,f.retry_at);if(context)context.usage.backoffSkips++;}
 }catch{persistenceError();}
 try{
  if(blocked)throw blocked;
  if(context)context.usage.networkReads++;
  const data=await load(),finished=Date.now();
  if(db&&validSourcePath(path))try{
   const compact=compactSource(path,data),payload=JSON.stringify(compact),bytes=new TextEncoder().encode(payload).length;
   if(bytes<=750000){
    const result=await db.prepare(`INSERT INTO matchanaliz_source_snapshots(key,competition,kind,payload,bytes,observed_at,expires_at,retained_until,completed) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload,bytes=excluded.bytes,observed_at=excluded.observed_at,expires_at=excluded.expires_at,retained_until=excluded.retained_until,completed=excluded.completed WHERE excluded.observed_at>=matchanaliz_source_snapshots.observed_at`).bind(path,competition,kind,payload,bytes,now,finished+ttl,finished+90*86400000,Number(completedSnapshot(path,data,finished))).run();
    if(context&&result.meta.changes)context.usage.stored++;
   }
   await db.prepare("DELETE FROM matchanaliz_source_failures WHERE key=? AND attempted_at<=?").bind(path,now).run();
   // Bounded cleanup; no user tables are touched. Cache bytes are kept near 50MB.
   await db.prepare("DELETE FROM matchanaliz_source_snapshots WHERE key IN (SELECT key FROM matchanaliz_source_snapshots WHERE retained_until<? ORDER BY retained_until LIMIT 20)").bind(finished).run();
   await db.prepare("DELETE FROM matchanaliz_source_snapshots WHERE key IN (SELECT key FROM matchanaliz_source_snapshots ORDER BY observed_at LIMIT 20) AND (SELECT COALESCE(SUM(bytes),0) FROM matchanaliz_source_snapshots)>50000000").run();
  }catch{persistenceError();}
  return {data,observedAt:now,expiresAt:finished+ttl,origin:"network"};
 }catch(error){
  if(db&&!blocked&&validSourcePath(path))try{
   const failure=sourceFailure(error);
   await db.prepare(`INSERT INTO matchanaliz_source_failures(key,competition,kind,failures,reason,status,attempted_at,retry_at) VALUES(?,?,?,1,?,?,?,?) ON CONFLICT(key) DO UPDATE SET failures=MIN(matchanaliz_source_failures.failures+1,6),reason=excluded.reason,status=excluded.status,attempted_at=excluded.attempted_at,retry_at=excluded.attempted_at+MIN(900000,30000*(1<<MIN(matchanaliz_source_failures.failures,5))) WHERE excluded.attempted_at>=matchanaliz_source_failures.attempted_at`).bind(path,competition,kind,failure.reason,failure.status??null,now,now+30000).run();
   await db.prepare("DELETE FROM matchanaliz_source_failures WHERE key IN (SELECT key FROM matchanaliz_source_failures WHERE attempted_at<? LIMIT 100)").bind(now-7*86400000).run();
  }catch{persistenceError();}
  // Never use stale schedules/lineups/prices to infer the current last-five window.
  if(saved?.completed&&kind==="summary")try{return reuse(saved,true);}catch{persistenceError();}
  throw error;
 }
}
