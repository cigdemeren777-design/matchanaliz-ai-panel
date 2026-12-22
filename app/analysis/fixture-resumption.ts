// Verified competition announcements for interrupted fixtures. Results here
// are display-only, never new fixtures, forecasts or prediction settlements.
import {normalize} from "./fixtures";
import {istanbulDay} from "./upcoming-fixtures";
import type {FixtureView} from "./upcoming-fixtures";

export const resumptionLeague="UKR_1_premier-league";
const dayMs=86_400_000;
const notices=[
 {id:"upl-15975",home:"Kharkiv",away:"Karpaty",scheduledAt:"2026-12-09T13:00:00+02:00",
   source:"https://upl.ua/en/report/view/15975",announcement:"https://upl.ua/ua/news/view/12374"},
 {id:"upl-15940",home:"Obolon",away:"Kryvbas",scheduledAt:"2026-12-09T13:00:00+02:00",
   source:"https://upl.ua/en/report/view/15940",announcement:"https://www.upl.ua/ua/news/view/12276?id=12276"},
] as const;
const finalResults:Partial<Record<(typeof notices)[number]["id"],{confirmedAt:string;goals:readonly [number,number]}>>={
 "upl-15975":{confirmedAt:"2026-12-09T13:11:00Z",goals:[1,2]},
 "upl-15940":{confirmedAt:"2026-12-09T13:11:00Z",goals:[2,0]},
};

export function officialResumptionNotices(now:number,view:FixtureView,leagueSlug:string|null,query:string,day:string) {
 if((leagueSlug&&leagueSlug!==resumptionLeague)||view==="tonight")return [];
 const words=normalize(query).split(" ").filter(Boolean);
 return notices.filter(row=>{
   const time=Date.parse(row.scheduledAt),matchDay=istanbulDay(time);
   const visible=view==="week"?time>=now&&time<=now+7*dayMs:matchDay===istanbulDay(now-(view==="yesterday"?dayMs:0));
   const teams=normalize(row.home+" "+row.away);
   return visible&&(!day||day===matchDay)&&words.every(word=>teams.includes(word));
 }).map(row=>{
  const final=finalResults[row.id];
  return {...row,final:final&&Date.parse(final.confirmedAt)<=now?final.goals:undefined};
 });
}
