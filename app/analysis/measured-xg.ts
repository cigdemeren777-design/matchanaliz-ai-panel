import extra from "../data/matched-xg-20261211.json";
import snapshot from "../data/measured-xg-december.json";
import {sameTeam} from "./fixtures";
import type {Candidate,Score} from "./fixtures";

type MatchRow={home:string;away:string;kickoff:string;sourceKickoff?:string;score:number[];xg:number[]};
const archive:Readonly<Record<string,{source:string;rows:MatchRow[]}>>=snapshot.leagues;

const additional:Readonly<Record<string,{observedAt:string;source:string;rows:MatchRow[]}>>=extra;

function archiveMatch({fixture,feed}:Candidate,now:number) {
  const kickoff=Date.parse(fixture.kickoff);
  const slug=feed.league.slug;
  const base=Object.hasOwn(archive,slug)?archive[slug]:undefined;
  const extension=Object.hasOwn(additional,slug)?additional[slug]:undefined;
  const entries=[base,extension&&Date.parse(extension.observedAt)<=now?extension:undefined];
  const score=fixture.score;
  if(feed.season!==snapshot.season||feed.league.cup||!score||fixture.dateOnly||fixture.postponed||
     fixture.neutral||fixture.promotionPlayoff||fixture.knockoutStage||fixture.regularTimeVerified===false||
     !Number.isFinite(now)||!(kickoff+2*3_600_000<=now)||
     (fixture.scoreObservedAt&&!(Date.parse(fixture.scoreObservedAt)<=now)))return null;
  const hits=entries.flatMap(part=>part?part.rows.filter(row=>(Date.parse(row.kickoff)===kickoff||Date.parse(row.sourceKickoff??"")===kickoff)&&
    sameTeam(row.home,fixture.home)&&sameTeam(row.away,fixture.away)).map(match=>({match,source:part.source})):[]);
  if(hits.length!==1||!hits[0].match.score.every((n,i)=>n===score[i]))return null;
  return hits[0];
}

export function measuredMatchXg(candidate:Candidate,now:number) {
  const result=archiveMatch(candidate,now);
  return result?{values:result.match.xg as Score,source:result.source}:null;
}

export function corroboratedResultClock(candidate:Candidate,otherKickoff:number,now:number) {
  const evidence=archiveMatch(candidate,now);
  if(!evidence?.match.sourceKickoff)return false;
  const times=[Date.parse(evidence.match.kickoff),Date.parse(evidence.match.sourceKickoff)];
  return times.includes(otherKickoff)&&Math.abs(Date.parse(candidate.fixture.kickoff)-otherKickoff)===3_600_000&&
    Math.max(...times)+2*3_600_000<=now;
}
