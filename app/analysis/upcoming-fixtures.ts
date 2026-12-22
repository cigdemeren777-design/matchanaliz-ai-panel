import {fixtureStatus, normalize, sameTeam} from "./fixtures";
import type {Candidate, Feed} from "./fixtures";
import {firstMatchOccurrences} from "./unique-matches";
import {inNightWindow} from "./night-window";

export type FixtureView = "week" | "today" | "tonight" | "yesterday";
const dayMs = 86_400_000;
const zone = "Europe/Istanbul";
const dayKey = new Intl.DateTimeFormat("en-CA",{timeZone:zone,dateStyle:"short"});
const dayLabel = new Intl.DateTimeFormat("tr-TR",{timeZone:zone,weekday:"long",day:"numeric",month:"long"});
const clock = new Intl.DateTimeFormat("tr-TR",{timeZone:zone,hour:"2-digit",minute:"2-digit"});

export const istanbulDay = (time:number) => dayKey.format(time);
export const fixtureDayLabel = (time:number) => dayLabel.format(time);
export const fixtureClock = (time:number) => clock.format(time);

export function upcomingFixtures(feeds:Feed[],view:FixtureView,now:number) {
  const today = istanbulDay(now);
  const loaded = feeds.flatMap(feed=>feed.fixtures.flatMap(fixture=>{
    const kickoff = Date.parse(fixture.kickoff);
    if (!Number.isFinite(kickoff)) return [];
    const state = fixtureStatus(fixture,now);
    if (state==="inconsistent") return [];
    return [{candidate:{fixture,feed},kickoff,state,day:istanbulDay(kickoff)}];
  })).sort((a,b)=>a.kickoff-b.kickoff);
  const first=firstMatchOccurrences(loaded.map(row=>row.candidate));
  const scheduled=loaded.filter((_,index)=>first[index]);

  if (view==="yesterday") return {rows:scheduled.filter(row=>row.day===istanbulDay(now-dayMs)),showingNext:false};
  if (view==="today") return {rows:scheduled.filter(row=>row.day===today),showingNext:false};
  if (view==="tonight") return {rows:scheduled.filter(row=>row.state==="upcoming"&&inNightWindow(row.kickoff,now)),showingNext:false};
  const future = scheduled.filter(row=>row.state==="upcoming"||row.state==="date-only");
  const week = future.filter(row=>row.kickoff<=now+7*dayMs);
  return {rows:week.length?week:future.slice(0,12),showingNext:!week.length&&future.length>0};
}

export function filterUpcomingFixtures(rows:ReturnType<typeof upcomingFixtures>["rows"],query:string,day:string) {
  const words=normalize(query).split(" ").filter(Boolean);
  return rows.filter(row=>{
    if (day&&row.day!==day) return false;
    const teams=normalize(row.candidate.fixture.home+" "+row.candidate.fixture.away);
    return words.every(word=>teams.includes(word));
  });
}

export function lastMatchRedCards({fixture,feed}:Candidate,team:string,now:number) {
  const cutoff = Math.min(now,Date.parse(fixture.kickoff));
  const last = feed.fixtures.reduce<{row:Feed["fixtures"][number];kickoff:number;home:boolean}|null>((latest,row)=>{
    const kickoff = Date.parse(row.kickoff);
    if (row.id===fixture.id || !row.score || !Number.isFinite(kickoff) ||
        kickoff+(row.dateOnly?2*dayMs:120*60_000)>cutoff || (latest&&kickoff<=latest.kickoff)) return latest;
    const home = sameTeam(row.home,team);
    return home||sameTeam(row.away,team)?{row,kickoff,home}:latest;
  },null);
  if (!last) return null;
  const value = last.row.counts?.[last.home?"home_red":"away_red"]?.trim();
  if (!value || !/^\d{1,2}$/.test(value) || Number(value)===0) return null;
  return {count:Number(value),opponent:last.home?last.row.away:last.row.home,kickoff:last.kickoff};
}
