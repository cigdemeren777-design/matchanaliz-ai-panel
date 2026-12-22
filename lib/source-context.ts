import {AsyncLocalStorage} from "node:async_hooks";
import type {SourceStorageUsage} from "../app/analysis/source-data-types";
export type SourceContext={db?:D1Database;usage:SourceStorageUsage};
const contexts=new AsyncLocalStorage<SourceContext>();
export function runWithSourceDatabase<T>(db:D1Database|undefined,run:()=>T):T {
 return contexts.run({db,usage:{enabled:!!db,persistentHits:0,memoryHits:0,networkReads:0,stored:0,staleUses:0,persistenceFailures:0,backoffSkips:0}},run);
}
export const sourceContext=()=>contexts.getStore();
export function sourceStorageUsage(){const usage=sourceContext()?.usage;return usage?{...usage}:undefined;}
