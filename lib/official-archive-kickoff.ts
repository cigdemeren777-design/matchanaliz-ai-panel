import {normalize} from "../app/analysis/fixtures";
import type {Feed,Fixture} from "../app/analysis/fixtures";

// Archive-only corrections backed by the competition organiser. The old time
// and final score identify the exact bad row; this is not a blanket time shift.
const evidence=[
 {slug:"TUR_1_super-lig",home:"Galatasaray",away:"Çaykur Rizespor",old:"2026-12-04T16:00:00Z",time:"2026-12-04T17:00:00Z",score:[3,2],
  url:"https://www.tff.org/Default.aspx?macID=317907&pageID=29"},
 {slug:"ITA_1_serie-a",home:"Fiorentina",away:"Cagliari",old:"2026-12-07T18:45:00Z",time:"2026-12-07T19:45:00Z",score:[3,1],
  url:"https://www.legaseriea.it/serie-a/match/02ab5aab91de48e7a248a1faecb44527/fiorentina-vs-cagliari/commentary"},
] as const;
const checked=Date.parse("2026-12-10T00:12:02Z");

export function applyOfficialArchiveKickoff(feed:Feed,now:number):Feed{
 if(feed.season!==2026||!Number.isFinite(now)||now<checked)return feed;
 const replacements=new Map<Fixture,Fixture>();
 for(const r of evidence){
  if(r.slug!==feed.league.slug)continue;
  const old=Date.parse(r.old),correct=Date.parse(r.time);
  const same=(f:Fixture)=>normalize(f.home)===normalize(r.home)&&normalize(f.away)===normalize(r.away);
  const candidates=feed.fixtures.filter(f=>same(f)&&[old,correct].includes(Date.parse(f.kickoff)));
  const f=candidates[0];
  if(candidates.length!==1||Date.parse(f.kickoff)!==old||f.postponed||f.dateOnly||f.live||
    f.regularTimeVerified===false||f.score?.[0]!==r.score[0]||f.score?.[1]!==r.score[1])continue;
  replacements.set(f,{...f,kickoff:new Date(correct).toISOString(),sourceUrl:r.url});
 }
 return replacements.size?{...feed,fixtures:feed.fixtures.map(f=>replacements.get(f)??f)}:feed;
}
