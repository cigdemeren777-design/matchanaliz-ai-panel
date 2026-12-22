import evidence from "../app/data/official-score-evidence.json";
import {normalize} from "../app/analysis/fixtures";
import type {Feed,Fixture,Score} from "../app/analysis/fixtures";

type FinalEvidence={league:string;fixtureId?:string;kickoff:string;home:string;away:string;score:number[];checkedAt:string;url:string;replaces?:number[];corroborationUrl?:string};
const min=60_000;
const sourceHost=(url:string|undefined)=>url?.match(/^https:\/\/([a-z0-9.-]+)\/[^\s]+$/i)?.[1].toLowerCase();
const validScore=(score:number[])=>score.length===2&&score.every(n=>Number.isInteger(n)&&n>=0&&n<=30);
const key=(row:Pick<Fixture,"kickoff"|"home"|"away">)=>[
 Date.parse(row.kickoff),normalize(row.home),normalize(row.away)
].join("|");

export function applyOfficialScoreEvidence(feed:Feed,now:number,records:readonly FinalEvidence[]=evidence):Feed{
 const indexed=new Map<string,FinalEvidence[]>();
 for(const r of records){
  if(r.league!==feed.league.slug||!r.home||!r.away||normalize(r.home)===normalize(r.away))continue;
  const kickoff=Date.parse(r.kickoff),checked=Date.parse(r.checkedAt);
  if(!Number.isFinite(kickoff)||!(checked>=kickoff+90*min&&checked<=now)||
   !sourceHost(r.url)||!validScore(r.score))continue;
  if(r.replaces&&(!validScore(r.replaces)||!sourceHost(r.corroborationUrl)||
   sourceHost(r.corroborationUrl)===sourceHost(r.url)))continue;
  const k=key(r);
  const group=indexed.get(k)??[];
  group.push(r);indexed.set(k,group);
 }
 if(!indexed.size)return feed;
 const counts=new Map<string,number>();
 for(const row of feed.fixtures){const k=key(row);if(indexed.has(k))counts.set(k,(counts.get(k)??0)+1);}
 let changed=false;
 const fixtures=feed.fixtures.map(f=>{
  if(f.postponed||f.dateOnly)return f;
  const k=key(f),matches=indexed.get(k);
  if(counts.get(k)!==1||matches?.length!==1||matches[0].fixtureId!==undefined&&matches[0].fixtureId!==f.id)return f;
  const row=matches[0];
  // Only replace the specific unverified score known to be wrong. Never
  // overwrite a separately verified final or a different conflicting result.
  if(f.score&&(f.regularTimeVerified||!row.replaces||
   f.score[0]!==row.replaces[0]||f.score[1]!==row.replaces[1]))return f;
  changed=true;
  return {...f,score:[row.score[0],row.score[1]] as Score,live:undefined,regularTimeVerified:true,
   scoreObservedAt:row.checkedAt,sourceUrl:row.url};
 });
 return changed?{...feed,fixtures}:feed;
}
