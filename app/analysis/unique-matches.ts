import {teamKey} from "./fixtures";
import type {Candidate} from "./fixtures";

// Source IDs and aliases may differ for one physical fixture. Keep home/away
// orientation and exact kickoff so reverse fixtures and later dates stay separate.
export function firstMatchOccurrences(rows:(Candidate|null)[]) {
  const seen=new Set<string>();
  return rows.map(candidate=>{
    if(!candidate)return false;
    const f=candidate.fixture,time=Date.parse(f.kickoff);
    if(!Number.isFinite(time))return true;
    const key=JSON.stringify([time,teamKey(f.home),teamKey(f.away)]);
    const repeated=seen.has(key);
    seen.add(key);
    return !repeated;
  });
}
