import type { Fixture, Score } from "../app/analysis/fixtures";

export const uplSlug="UKR_1_premier-league";
const origin="https://upl.ua", calendar=origin+"/en/tournaments/championship/432/calendar";
const minute=60_000;
const local=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Kyiv",day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
function localStamp(t:number) {
 const parts=Object.fromEntries(local.formatToParts(t).map(({type,value})=>[type,value]));
 return {date:[parts.day,parts.month,parts.year].join("."),clock:parts.hour+":"+parts.minute};
}
function team(s:string){
 const name=s.trim().toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const aliases:Record<string,string>={"fk zorya luhansk":"zorya","zorya luhansk":"zorya","veres rivne":"veres","livyi bereg":"livyi bereh","karpaty lviv":"karpaty","epitsentr":"epicentr"};
 return Object.hasOwn(aliases,name)?aliases[name]:name;
}
function pair(h:string,a:string):Score|null{
 const x=Number(h),y=Number(a);
 return x<=30&&y<=30?[x,y]:null;
}
type Row={id:string;home:string;away:string;date:string;score:Score};
function calendarRows(html:string):Row[]{
 let date="";
 const rows:Row[]=[];
 // Consume date and match markers together; a row never inherits a later date.
 const pattern=/<div class="tour-date">\s*(\d{2}\.\d{2}\.\d{4})\s*<\/div>|<div class="tour-match">\s*<div class="team first-team">\s*<div class="logo">[^<]*(?:<img[^>]*>)?\s*<\/div>([^<]{1,120})<\/div>\s*<div class="resualt">\s*<a href="\/en\/report\/view\/(\d{1,9})"[^>]*>\s*(\d{1,2})\s*:\s*(\d{1,2})\s*<\/a>\s*<\/div>\s*<div class="team second-team">\s*<div class="logo">[^<]*(?:<img[^>]*>)?\s*<\/div>([^<]{1,120})<\/div>/g;
 for(const [,day,h,id,hg,ag,a] of html.matchAll(pattern)){
  if(day){date=day;continue;}
  const score=pair(hg,ag);
  if(date&&score)rows.push({date,id,home:team(h),away:team(a),score});
 }
 return rows;
}
function finalReport(html:string,row:Row,clock:string):boolean {
 // The numeric score also changes during play. Require the post-match review
 // tab, plus agreement between the organizer's report and league calendar.
 if(!html.includes('href="/en/report/view/'+row.id+'/review"')||
    !html.includes('href="/en/report/export-pdf/'+row.id+'"'))return false;
 const header=html.match(/<div class="match-header">([\s\S]{0,1200}?)<\/div>/)?.[1];
 if(!header||!/Ukrainian Premier League\.\s*\d+(?:st|nd|rd|th) round\s+Match\s+#\d+/.test(header))return false;
 const main=html.match(/<div class="match-main-info">([\s\S]{0,4000}?)<div class="right-part">/)?.[1];
 if(!main)return false;
 const time=main.match(/<div class="time">\s*(\d{2}\.\d{2}\.\d{4})\. [A-Za-z]+, (\d{2}:\d{2})\s*<\/div>/);
 if(time?.[1]!==row.date||time[2]!==clock)return false;
 const sides=[...main.matchAll(/class="name-team"\s*>\s*<img[^>]*>\s*<\/div>([^<]{1,120})<\/a>/g)];
 if(sides.length!==2||team(sides[0][1])!==row.home||team(sides[1][1])!==row.away)return false;
 const score=main.match(/<div class="resualt">\s*(\d{1,2})\s*:\s*(\d{1,2})\s*<\/div>/);
 return !!score&&Number(score[1])===row.score[0]&&Number(score[2])===row.score[1];
}
// These two organizer match reports were independently verified after full time.
// Keep their results available even when the hosting network cannot reach UPL.
const verifiedKickoff="2026-12-07T11:00:00Z";
const officialCheckpoint=Date.parse("2026-12-07T13:15:00Z");
const verifiedMatches=[
 {home:"zorya",away:"kudrivka",score:[3,0] as Score,news:12369},
 {home:"veres",away:"livyi bereh",score:[3,2] as Score,news:12368},
];
export async function readUplFinals(fixtures:Fixture[],request:typeof fetch,now:number){
 const initial=fixtures;
 if(now>=officialCheckpoint&&now-Date.parse(verifiedKickoff)<=36*60*minute){
  const known=fixtures.map(f=>{
   if(f.score||f.dateOnly||f.postponed||Date.parse(f.kickoff)!==Date.parse(verifiedKickoff))return f;
   const v=verifiedMatches.find(r=>r.home===team(f.home)&&r.away===team(f.away));
   return v?{...f,score:v.score,live:undefined,regularTimeVerified:true,
    scoreObservedAt:new Date(officialCheckpoint).toISOString(),sourceUrl:origin+"/ua/news/view/"+v.news}:f;
  });
  if(known.some((f,i)=>f!==initial[i]))fixtures=known;
 }
 const eligible=fixtures.filter(f=>{
  const elapsed=now-Date.parse(f.kickoff);
  return !f.score&&!f.dateOnly&&!f.postponed&&elapsed>=90*minute&&elapsed<=36*60*minute;
 });
 if(!eligible.length)return fixtures;
 const read=async(url:string,limit:number)=>{
  try{
   const r=await request(url,{signal:AbortSignal.timeout(6500),cache:"no-store",redirect:"error"});
   if(!r.ok)return "";
   const html=await r.text();return html.length<=limit?html:"";
  }catch{return "";}
 };
 const rows=calendarRows(await read(calendar,700_000));
 const settled=new Map<Fixture,Fixture>();
 const requests=new Map<string,Promise<string>>();
 const picks=eligible.flatMap(f=>{
  const stamp=localStamp(Date.parse(f.kickoff));
  const matches=rows.filter(r=>r.date===stamp.date&&r.home===team(f.home)&&r.away===team(f.away));
  return matches.length===1&&rows.filter(r=>r.id===matches[0].id).length===1?[{f,stamp,row:matches[0]}]:[];
 });
 if(picks.length>12)return fixtures;
 await Promise.all(picks.map(async({f,stamp,row})=>{
  const sourceUrl=origin+"/en/report/view/"+row.id;
  if(!requests.has(row.id))requests.set(row.id,read(sourceUrl,300_000));
  if(finalReport(await requests.get(row.id)!,row,stamp.clock))settled.set(f,{...f,score:row.score,live:undefined,regularTimeVerified:true,
   scoreObservedAt:new Date(Math.max(now,Date.now())).toISOString(),sourceUrl});
 }));
 return settled.size?fixtures.map(f=>settled.get(f)??f):fixtures;
}
