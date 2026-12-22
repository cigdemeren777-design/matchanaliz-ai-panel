import {normalize} from "../app/analysis/fixtures";
import type {Feed} from "../app/analysis/fixtures";

const original=Date.parse("2026-12-15T17:30:00Z");
const revised=Date.parse("2026-12-15T17:00:00Z");
const published=Date.parse("2026-12-15T10:58:00Z");
const sourceUrl="https://www.spl.com.sa/en/match/deb0198f6fb1459b92295f0eea4e3508/al-ahli-vs-al-ettifaq";
// SPL revised fixture 144: https://images.spl.com.sa/image/private/fl_attachment/prd/azyhwhq5kay9wqq335vy.pdf
export function applyOfficialKickoffRevision(feed:Feed,now:number):Feed{
 if(feed.season!==2026||feed.league.slug!=="SAU_1_pro-league"||!Number.isFinite(now)||now<published)return feed;
 const candidates=feed.fixtures.filter(f=>normalize(f.home)==="al ahli"&&normalize(f.away)==="al ettifaq"&&
  [original,revised].includes(Date.parse(f.kickoff)));
 const f=candidates[0];
 if(candidates.length!==1||Date.parse(f.kickoff)!==original||f.dateOnly||f.postponed||f.resumeFrom)return feed;
 return {...feed,fixtures:feed.fixtures.map(row=>row===f?{...row,kickoff:new Date(revised).toISOString(),sourceUrl}:row)};
}
