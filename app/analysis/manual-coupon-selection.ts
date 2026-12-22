import {fixtureStatus,searchFixtures} from "./fixtures";
import type {Candidate,Feed} from "./fixtures";
import {inNightWindow,nightWindow} from "./night-window";

export function manualMatchSearch(query:string,feeds:Feed[],now:number) {
  // Every match is explicitly selected, even when the general search offers auto.
  const future=feeds.map(feed=>({...feed,fixtures:feed.fixtures.filter(f=>fixtureStatus(f,now)==="upcoming")}));
  return searchFixtures(query,future,now).matches;
}

export function nightMatchSearch(query:string,feeds:Feed[],now:number) {
 const night=feeds.map(feed=>({...feed,fixtures:feed.fixtures.filter(f=>fixtureStatus(f,now)==="upcoming"&&inNightWindow(Date.parse(f.kickoff),now))}));
 const matches=query.trim()?searchFixtures(query,night,now).matches:night.flatMap(feed=>feed.fixtures.map(fixture=>({fixture,feed})));
 // Searching filters fixture visibility, never the history used by the model.
 return matches.map(candidate=>({...candidate,feed:feeds.find(feed=>feed.league.id===candidate.feed.league.id&&feed.season===candidate.feed.season)!}));
}

export function updateManualMatches(current:Candidate[],action:{type:"add";candidate:Candidate}|{type:"remove";id:string}|{type:"clear"}) {
  if(action.type==="clear")return [];
  if(action.type==="remove")return current.filter(row=>row.fixture.id!==action.id);
  return [...current.filter(row=>row.fixture.id!==action.candidate.fixture.id),action.candidate];
}

export function manualSelectionKey(rows:Candidate[]) {
  return rows.map(row=>[row.fixture.id,row.fixture.kickoff,row.feed.fetchedAt].join(":")).sort().join("|");
}

export function generationContextKey(mode:"today"|"manual"|"tonight",now:number,rows:Candidate[]) {
  if(mode==="tonight")return "tonight:"+(nightWindow(now)?.day??"invalid");
  return mode==="manual"?"manual:"+manualSelectionKey(rows):"today:"+new Date(now+3*3_600_000).toISOString().slice(0,10);
}

export function resolveManualMatches(selected:Candidate[],feeds:Feed[]) {
  const found:Candidate[]=[],missing:Candidate[]=[];
  for(const candidate of selected){
    const feed=feeds.find(feed=>feed.league.id===candidate.feed.league.id&&feed.season===candidate.feed.season);
    const fixture=feed?.fixtures.find(f=>f.id===candidate.fixture.id&&f.kickoff===candidate.fixture.kickoff&&f.home===candidate.fixture.home&&f.away===candidate.fixture.away);
    if(feed&&fixture)found.push({fixture,feed});else missing.push(candidate);
  }
  return {found,missing};
}
