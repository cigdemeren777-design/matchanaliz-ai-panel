import type {Candidate} from "./fixtures";

/** Source IDs alone are insufficient when a provider reschedules or reuses an event. */
export function sameAnalysisFixture(a:Candidate|undefined,b:Candidate|undefined){
  if(!a||!b)return false;
  return a.fixture.id===b.fixture.id&&a.fixture.home===b.fixture.home&&a.fixture.away===b.fixture.away&&
    a.fixture.kickoff===b.fixture.kickoff&&a.feed.league.id===b.feed.league.id&&a.feed.season===b.feed.season;
}

/** Do not overwrite a newer manual/automatic score with an older pending request. */
export function canApplyLiveUpdate(requested:Candidate,current:Candidate|undefined){
  return sameAnalysisFixture(requested,current)&&
    JSON.stringify([requested.fixture.score,requested.fixture.live??null])===JSON.stringify([current!.fixture.score,current!.fixture.live??null]);
}
