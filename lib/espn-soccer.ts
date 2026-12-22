import type {DetailSourceIssue, DetailSourceStage} from "../app/analysis/detail-source";
import {readStoredSource,SourceReadError,sourceFailure} from "./source-store";
import {sourceContext} from "./source-context";

class EspnHttpError extends SourceReadError {constructor(status:number){super("http",status);}}
class EspnResponseError extends SourceReadError {constructor(){super("invalid-response");}}

const base="https://site.api.espn.com/apis/site/v2/sports/soccer/";
type Schedule = <T>(task: () => Promise<T>) => Promise<T>;
type CacheEntry = {expires:number;data:unknown;revision:number;observedAt:number};
const cache=new Map<string,CacheEntry>();
let revision=0;

// A queue belongs to one API request, so another request's queued work is never
// started from this request's execution context. Keep slots until bodies finish.
function requestQueue(): Schedule {
  let active = 0;
  const waiting: Array<() => void> = [];
  return async <T>(task: () => Promise<T>) => {
    await new Promise<void>(resolve => {
      const start = () => { active++; resolve(); };
      if (active < 4) start();
      else waiting.push(start);
    });
    try { return await task(); }
    finally { active--; waiting.shift()?.(); }
  };
}

export function espn<T>(path:string,ttl:number,refresh=false,schedule:Schedule=task=>task(),observe?:(at:number)=>void) {
  const now=Date.now(), prior=cache.get(path);
  if (!refresh&&prior&&prior.expires>now){observe?.(prior.observedAt);const context=sourceContext();if(context)context.usage.memoryHits++;return Promise.resolve(prior.data as T);}
  const readRevision=++revision;
  return readStoredSource(path,ttl,refresh,()=>schedule(async()=>{
    // Waiting for a slot must not consume the upstream network timeout.
    const response=await fetch(base+path,{signal:AbortSignal.timeout(11_000)});
    if (!response.ok) {
      try { await response.body?.cancel(); } catch {}
      throw new EspnHttpError(response.status);
    }
    let data: unknown;
    try { data = await response.json(); }
    catch (error) {
      if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) throw error;
      throw new EspnResponseError();
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new EspnResponseError();
    // Empty calendars can omit events. A present non-array is never a calendar.
    if (/(?:scoreboard|schedule)\?/.test(path) && "events" in data && !Array.isArray(data.events)) throw new EspnResponseError();
    return data as T;
  })).then(({data,observedAt,expiresAt,origin})=>{
    observe?.(observedAt);
    if (origin==="stale"||(cache.get(path)?.revision??0)>readRevision) return data;
    if (cache.size>=160&&!cache.has(path)) cache.delete(cache.keys().next().value!);
    // Only fully parsed, non-I/O values cross Worker request contexts. Active
    // fetch/body promises belong to the session that started them.
    cache.set(path,{expires:expiresAt,data,revision:readRevision,observedAt});
    return data;
  });
}

// Only bounded, public failure categories cross the API boundary. Provider
// bodies, request headers and arbitrary exception messages stay server-side.
export function espnReadSession(refresh = false) {
  const issues: DetailSourceIssue[] = [];
  const schedule = requestQueue();
  const pending = new Map<string, Promise<unknown>>();
  const observations=new Map<string,number>();
  function read<T>(path: string, ttl: number, stage: DetailSourceStage): Promise<T> {
    const prior = pending.get(path);
    if (prior) return prior as Promise<T>;
    const operation = espn<T>(path, ttl, refresh, schedule,at=>observations.set(path,at)).catch(error => {
      const {reason,status}=sourceFailure(error);
      const prior = issues.find(issue => issue.stage === stage && issue.reason === reason && issue.status === status);
      if (prior) prior.requests++;
      else issues.push({stage, reason, ...(status === undefined ? {} : {status}), requests: 1});
      throw error;
    }).finally(() => { if (pending.get(path) === operation) pending.delete(path); });
    pending.set(path, operation);
    return operation;
  }
  return {read, issues,observedAt:(path:string)=>observations.get(path)};
}
