import {espnPeriodScore} from "../app/analysis/period-scores";
import {applyOfficialScoreEvidence} from "./official-score-evidence";
import {applyOfficialArchiveKickoff} from "./official-archive-kickoff";
import {applyOfficialKickoffRevision} from "./official-kickoff-revision";
import {northernPremierSlug,readNorthernPremierFinals} from "./northern-premier-score";
import {polandILigaSlug,readPolandILigaFinals} from "./poland-i-liga-score";
import {cyprusSlug,readCyprusFinals} from "./cyprus-score";
import {hnlSlug,readHnlFinals} from "./hnl-score";
import {romaniaSlug,readRomaniaScores} from "./romania-score";
import {uplSlug,readUplFinals} from "./upl-score";
import {jLeagueSlug,readJLeagueFinals} from "./jleague-score";
import {ekstraklasaSlug,readEkstraklasaScores} from "./ekstraklasa-score";
import {liveState,normalize,sameTeam} from "../app/analysis/fixtures";
import type {Feed,Fixture,Score} from "../app/analysis/fixtures";
import {espnLeagues,matchEspnEvent} from "../app/analysis/match-insights";
import type {EspnEvent} from "../app/analysis/match-insights";

const minute=60_000, day=24*60*minute;
type Status={clock?:number;displayClock?:string;period?:number;type?:{name?:string;state?:string;completed?:boolean;shortDetail?:string}};
type Competition=NonNullable<EspnEvent["competitions"]>[number];
type ScoreEvent=Omit<EspnEvent,"competitions">&{status?:Status;competitions?:(Omit<Competition,"status"|"competitors">&{status?:Status;
  competitors?:(NonNullable<Competition["competitors"]>[number]&{score?:unknown})[]})[]};
// ESPN’s MLS, A-League and J1 daily calendars use Eastern dates, even after UTC midnight.
function providerDateInZone(timeZone:string){
 const formatter=new Intl.DateTimeFormat("en-US",{timeZone,year:"numeric",month:"2-digit",day:"2-digit"});
 return (t:number)=>{
  const parts=formatter.formatToParts(t);
  return ["year","month","day"].map(key=>parts.find(part=>part.type===key)?.value).join("");
 };
}
const easternDate=providerDateInZone("America/New_York");
// Argentina's scoreboard groups evening fixtures under their local kickoff date.
const argentinaDate=providerDateInZone("America/Argentina/Buenos_Aires");
// Liga MX evening fixtures can kick off the next day in UTC.
const mexicoDate=providerDateInZone("America/Mexico_City");
// Confirmed scoreboard APIs that accept a single UTC match date but reject
// ranges. A range only appeared after midnight UTC, hiding settled scores.
const nationalLeagueSlug="ENG_5_national-league";
const singleUtcScoreboardDay=new Set([
 "ger.2","eng.1","eng.2","eng.5","ita.1","ita.2","eng.fa","esp.copa_del_rey","esp.1","ned.1","ned.2",
 "gre.1","den.1","por.1","fra.2","sco.2","uefa.champions","uefa.europa","uefa.europa.conf",
]);
const inPlay=new Set(["STATUS_IN_PROGRESS","STATUS_HALFTIME","STATUS_FIRST_HALF","STATUS_SECOND_HALF"]);

function pair(event:ScoreEvent):Score|null {
 const teams=event.competitions?.[0]?.competitors;
 if(teams?.length!==2)return null;
 const values=["home","away"].map(side=>teams.find(team=>team.homeAway===side)?.score);
 if(!values.every(value=>((typeof value==="number"&&Number.isInteger(value)&&value>=0)||
   (typeof value==="string"&&/^\d{1,2}$/.test(value)))&&Number(value)<=30))return null;
 return [Number(values[0]),Number(values[1])];
}

const validScoreEvent=(e:ScoreEvent)=>e&&typeof e.date==="string"&&typeof e.id==="string"&&/^\d{1,12}$/.test(e.id)&&
    Array.isArray(e.competitions)&&e.competitions.length===1&&Array.isArray(e.competitions[0]?.competitors)&&
    e.competitions[0]?.competitors?.every(team=>team&&team.team&&[team.team.name,team.team.shortDisplayName,team.team.displayName].every(x=>x===undefined||typeof x==="string"));

// One confirmed match-day revision. Keep strict kickoff matching for other fixtures.
// Club statement: https://www.manutd.com/en/news/club-statement-united-v-coventry-city
const unitedCoventryDelay={
 original:Date.parse("2026-12-05T15:00:00Z"),
 revised:Date.parse("2026-12-05T16:35:00Z"),
 eventId:"401879210",
};
function applyConfirmedPremierLeagueDelay(fixtures:Fixture[],data:unknown):Fixture[]{
 const {original,revised,eventId}=unitedCoventryDelay;
 const events=(data as {events?:ScoreEvent[]}|null)?.events;
 if(!Array.isArray(events)||events.length>250)return fixtures;
 const candidates=events.filter(e=>e?.id===eventId&&typeof e.date==="string"&&Date.parse(e.date)===revised);
 if(candidates.length!==1)return fixtures;
 const event=candidates[0];
 if(!validScoreEvent(event))return fixtures;
 // This match-day change must not rewrite an unrelated fixture or settled record.
 return fixtures.map(f=>!f.score&&!f.dateOnly&&Date.parse(f.kickoff)===original&&
  sameTeam(f.home,"Manchester United")&&sameTeam(f.away,"Coventry City")&&
  matchEspnEvent(candidates,f.home,f.away,revised)
   ?{...f,kickoff:new Date(revised).toISOString(),live:undefined,
      sourceUrl:"https://www.espn.com/soccer/match/_/gameId/"+event.id}:f);
}

// Provider spellings only: keep aliases out of the forecast model's identity rules.
const danishScoreName=(s:string)=>/^(Sonderjyske|Sønderjyske)( Fodbold)?$/i.test(s)?"Sonderjyske":s;

const identity=(s:string)=>s;
const uefaEuropaScoreNames=new Map([
 ["nk celje","Celje"],["hapoel beer","H. Beer-Sheva"],
 ["stade rennais","Rennes"],["dinamo zagreb","GNK Dinamo"],
 ["lillestrom","Lillestrom"],["rb salzburg","Salzburg"],["sparta prague","Sparta Praha"],
]);
const uefaConferenceScoreNames=new Map([
 ["f c kobenhavn","Copenhagen"],["inter descaldes","Inter Escaldes"],
 ["iberia 1999","Iberia Tbilisi"],["red star belgrade","Crvena Zvezda"],["kaa gent","Gent"],
]);
const ligueTwoScoreNames=new Map([
 ["stade lavallois mfc","Stade Laval"],["usl dunkerque","Dunkerque"],
 ["red star fc 93","Red Star FC"],["grenoble foot 38","Grenoble"],
]);
const eredivisieScoreNames=new Map([["az alkmaar","AZ"]]);
const portugalScoreNames=new Map([
 ["c d nacional","CD Nacional"],["nacional","CD Nacional"],
 ["estrela","Estrela Amadora"],["maritimo","Marítimo M."],
]);
function scoreboardNames(code:string|undefined){
 const aliases=code==="uefa.europa"?uefaEuropaScoreNames:code==="uefa.europa.conf"?uefaConferenceScoreNames:code==="fra.2"?ligueTwoScoreNames:code==="ned.1"?eredivisieScoreNames:code==="por.1"?portugalScoreNames:undefined;
 return aliases?(s:string)=>aliases.get(normalize(s.replace(/[øØ]/g,"o")))??s:code==="den.1"?danishScoreName:undefined;
}

export function reconcileEspnScores(fixtures:Fixture[],data:unknown,now:number,observedAt=now,name=identity) {
 const events=(data as {events?:ScoreEvent[]}|null)?.events;
 if(!Array.isArray(events)||events.length>250)return fixtures;
 const raw=events.filter(validScoreEvent);
 const valid=name===identity?raw:raw.map(event=>({...event,competitions:event.competitions!.map(comp=>({...comp,
  competitors:comp.competitors!.map(side=>({...side,team:{...side.team,
   name:side.team?.name&&name(side.team.name),shortDisplayName:side.team?.shortDisplayName&&name(side.team.shortDisplayName),
   displayName:side.team?.displayName&&name(side.team.displayName)}}))}))}));
 return fixtures.map((fixture):Fixture=>{
  const kickoff=Date.parse(fixture.kickoff);
  if(fixture.score||fixture.dateOnly||!Number.isFinite(kickoff)||kickoff>now||now-kickoff>36*60*minute)return fixture;
  const match=matchEspnEvent(valid,name(fixture.home),name(fixture.away),kickoff)?.event as ScoreEvent|undefined;
  if(!match)return fixture;
  const comp=match.competitions![0], status=comp.status??match.status, type=status?.type;
  if(!status||!type||Date.parse(match.date)>now)return fixture;
  const url="https://www.espn.com/soccer/match/_/gameId/"+match.id;
  if(type.name==="STATUS_POSTPONED"&&type.state==="post"&&type.completed===false) {
    return {...fixture,postponed:true,live:undefined,sourceUrl:url};
  }
  const score=pair(match);
  if(!score)return fixture;
  if(type.state==="post"&&type.completed===true&&status.period===2&&
    (type.name==="STATUS_FULL_TIME"||type.name==="STATUS_FINAL"&&type.shortDetail==="FT")&&now-kickoff>=90*minute) {
    const {halfScore}=espnPeriodScore({...comp,status},score);
    return {...fixture,score,...(halfScore?{halfScore}:{}),postponed:undefined,live:undefined,regularTimeVerified:true,scoreObservedAt:new Date(observedAt).toISOString(),sourceUrl:url};
  }
  if(type.state!=="in"||type.completed!==false||!inPlay.has(type.name??"")||![1,2].includes(status.period??0)||
    now-kickoff>125*minute||liveState(fixture,observedAt))return fixture;
  const parsed=status.displayClock?.match(/^(\d{1,3})['’](?:\+\d{1,2}['’]?)?$/);
  const elapsed=type.name==="STATUS_HALFTIME"?45:parsed?Number(parsed[1]):
   typeof status.clock==="number"&&Number.isFinite(status.clock)?Math.floor(status.clock/60):NaN;
  // Do not display or model an impossible clock, or run live forecasts in stoppage time.
  if(!Number.isInteger(elapsed)||elapsed<0||elapsed>120||elapsed>Math.floor((now-kickoff)/minute)+2)return fixture;
  const halfTime=type.name==="STATUS_HALFTIME"?score:undefined;
  return {...fixture,postponed:undefined,sourceUrl:url,live:{score,minute:elapsed,displayClock:halfTime?"Devre arası":parsed?status.displayClock:undefined,
     ...(halfTime?{halfTime}:{}),source:"ESPN" as const,observedAt}};
 });
}

export async function enrichRecentScores(feed:Feed,request:typeof fetch,now:number):Promise<Feed>{
 feed=applyOfficialKickoffRevision(feed,now);
 feed=applyOfficialArchiveKickoff(applyOfficialScoreEvidence(feed,now),now);
 const slug=feed.league.slug, russianSlug="RUS_1_premier-liga";
 if(slug===northernPremierSlug){
  const fixtures=await readNorthernPremierFinals(feed.fixtures,request,now);
  return fixtures===feed.fixtures?feed:{...feed,fixtures};
 }
 if(slug===polandILigaSlug){
  const fixtures=await readPolandILigaFinals(feed.fixtures,request,now);
  return fixtures===feed.fixtures?feed:{...feed,fixtures};
 }
 if(slug===cyprusSlug){
  const fixtures=await readCyprusFinals(feed.fixtures,request,now,feed.season);
  return fixtures===feed.fixtures?feed:{...feed,fixtures};
 }
 if(slug===hnlSlug){
  const fixtures=await readHnlFinals(feed.fixtures,request,now);
  return fixtures===feed.fixtures?feed:{...feed,fixtures};
 }
 if(slug===romaniaSlug){
  const fixtures=await readRomaniaScores(feed.fixtures,request,now);
  return fixtures===feed.fixtures?feed:{...feed,fixtures};
 }
 if(slug===uplSlug){
  const fixtures=await readUplFinals(feed.fixtures,request,now);
  return fixtures===feed.fixtures?feed:{...feed,fixtures};
 }
 const code=slug===jLeagueSlug?"jpn.1":slug===nationalLeagueSlug?"eng.5":slug===russianSlug?"rus.1":slug==="ENG_CUP_fa-cup"?"eng.fa":slug==="AUT_1_bundesliga"?"aut.1":slug==="GRE_1_super-league"?"gre.1":slug==="SCO_2_championship"?"sco.2":slug==="ESP_CUP_copa-del-rey"?"esp.copa_del_rey":
   Object.hasOwn(espnLeagues,slug)?espnLeagues[slug]:undefined;
 if(slug!==ekstraklasaSlug&&!code)return feed;
 const pending=feed.fixtures.filter(f=>!f.score&&!f.dateOnly&&Date.parse(f.kickoff)<=now&&Date.parse(f.kickoff)>=now-36*60*minute);
 if(!pending.length)return feed;
 if(slug===ekstraklasaSlug){
  try{
   const fixtures=await readEkstraklasaScores(feed.fixtures,request,now);
   return fixtures.some((item,i)=>item!==feed.fixtures[i])?{...feed,fixtures}:feed;
  }catch{return feed;}
 }
 const jLeagueFinals=slug===jLeagueSlug&&pending.some(f=>now-Date.parse(f.kickoff)>=90*minute)
  ?readJLeagueFinals(feed.fixtures,request,now).catch(()=>feed.fixtures):Promise.resolve(feed.fixtures);
 const stamp=(t:number)=>new Date(t).toISOString().slice(0,10).replaceAll("-","");
 const earliest=Math.min(...pending.map(f=>Date.parse(f.kickoff)));
 const start=stamp(earliest-5*minute),end=stamp(Math.min(earliest+2*day,now+5*minute));
 // These competitions reject date ranges. Request each relevant provider day.
 const usesUtcProviderDay=slug===russianSlug||!!code&&singleUtcScoreboardDay.has(code);
 const providerDay=usesUtcProviderDay?stamp:(code==="usa.1"||code==="aus.1"||slug===jLeagueSlug)?easternDate:code==="arg.1"?argentinaDate:code==="mex.1"?mexicoDate:undefined;
 let boardDay=providerDay;
 const days=(key:(time:number)=>string)=>[...new Set(pending.map(f=>key(Date.parse(f.kickoff))))];
 let dates=boardDay?days(boardDay):[start===end?start:start+"-"+end];
 const rejectedRange=Symbol("scoreboard rejected date range");
 const espn=async(date:string)=>{
  const url=`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${date}&limit=250`;
  try{
   const response=await request(url,{signal:AbortSignal.timeout(4500),cache:"no-store"});
   if(!response.ok){
    // Only fall back on an explicit bad range. Do not retry outages or rate limits.
    if(response.status===400&&date.includes("-"))return rejectedRange;
    return null;
   }
   const raw=await response.text();return raw.length<=2_500_000?JSON.parse(raw):null;
  }catch{return null;}
 };
 let boards=await Promise.all(dates.map(espn));
 if(!boardDay&&boards.length===1&&boards[0]===rejectedRange){
  boardDay=stamp;dates=days(boardDay);boards=await Promise.all(dates.map(espn));
 }
 const official=await jLeagueFinals;
 const key=boardDay;
 const data=key?{events:boards.flatMap((board,i)=>Array.isArray(board?.events)&&board.events.length<=250
  ?board.events.filter((e:ScoreEvent)=>e&&typeof e.date==="string"&&Number.isFinite(Date.parse(e.date))&&key(Date.parse(e.date))===dates[i]):[])}:boards[0];
 // The organizer settles known finals; the broadcaster fills the remaining
 // live states and any finals missing from the organizer's rolling calendar.
 const schedule=slug==="ENG_1_premier-league"?applyConfirmedPremierLeagueDelay(official,data):official;
 const fixtures=reconcileEspnScores(schedule,data,now,Math.max(now,Date.now()),scoreboardNames(code));
 return fixtures.some((item,i)=>item!==feed.fixtures[i])?{...feed,fixtures}:feed;
}
