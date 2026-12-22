import {attachMatchDetails} from "./matched-history";
import {enrichStrength,readPriceFile,resultTeamName} from "./past-strength-source";
import Papa from "papaparse";
import {championsLeagueSlug,isChampionsLeaguePhaseDay} from "./champions-league";
import {attachChampionsLeagueStats} from "./champions-league-match-stats";
import phaseHalfScores from "./champions-league-half-scores.json";
import europeanHalfScores from "./european-league-half-scores.json";
import {isEuropeanLeaguePhaseDay} from "./european-league-phase";
import {normalizeArgentinePlayoffScore} from "./regulation-scores";
import {espnLeagues} from "./match-insights";
import {internationalCodes} from "./international-catalog";
import {readInternationalLeague} from "./international-source";
import {attachNationalHistory} from "./national-history";
import {isWomensLeague} from "./womens-catalog";
import {readWomensChampions} from "./womens-source";
import {nationsEdition,nationsLeagueId,readNationsLeague} from "./nations-source";
import {leagues, liveWindow, normalize, sameTeam} from "./fixtures";
import type {Candidate, Feed, Fixture, League, LiveState, Score} from "./fixtures";

function scorePair(home: unknown, away: unknown): Score | null {
  if (typeof home !== "number" || typeof away !== "number") return null;
  return Number.isInteger(home) && Number.isInteger(away) && home >= 0 && away >= 0 && home <= 30 && away <= 30
    ? [home,away] : null;
}
function object(value: unknown): Record<string,unknown> {
  return value && typeof value === "object" ? value as Record<string,unknown> : {};
}
function text(value: unknown) {
  return typeof value === "string" && value.length <= 100 ? value.trim() : "";
}
function validTime(value: string, season: number) {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const date = new Date(time);
  return date.getUTCFullYear() >= season && date.getUTCFullYear() <= season+1 ? date.toISOString() : null;
}

export function seasonStart(now: Date) {
  return now.getUTCFullYear() - Number(now.getUTCMonth() < 6);
}

const germanClock=new Intl.DateTimeFormat("sv-SE",{
  timeZone:"Europe/Berlin",year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",
});

function updateTime(row:Record<string,unknown>) {
  const raw=text(row.lastUpdateDateTime);
  const match=raw.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})?$/);
  if (!match) return NaN;
  if (match[3]) return Date.parse(raw);
  // OpenLigaDB may omit the offset. Only use the named German clock convention;
  // reject ambiguous wall-clock times during the autumn clock change.
  if (row.timeZoneID!=="W. Europe Standard Time") return NaN;
  const wall=Date.parse(raw+"Z");
  if (!Number.isFinite(wall)) return NaN;
  const candidates=[wall-3_600_000,wall-7_200_000].filter(time=>
    germanClock.format(time).replace(" ","T")===match[1]);
  return candidates.length===1?candidates[0]:NaN;
}

function progress(row:Record<string,unknown>,kickoff:string,now:number):LiveState|undefined {
  const start=Date.parse(kickoff);
  const sinceKickoff=now-start;
  if (row.matchIsFinished!==false||sinceKickoff<0||sinceKickoff>=110*60_000||sinceKickoff>liveWindow) return;
  const observedAt=updateTime(row);
  if (!Number.isFinite(observedAt)||observedAt<start||observedAt>now) return;
  const elapsed=Math.floor((observedAt-start)/60_000);
  const results=Array.isArray(row.matchResults)?row.matchResults.map(object):[];
  const half=results.find(item=>item.resultTypeKind==="HalfTime"||item.resultTypeID===1);
  const partial=results.find(item=>item.resultTypeKind==="After90Minutes"||item.resultTypeID===2);
  const halfTime=elapsed>=45?scorePair(half?.pointsTeam1,half?.pointsTeam2):null;
  const goals=Array.isArray(row.goals)?row.goals.map(object):[];
  const valid=goals.flatMap(goal=>{
    const score=scorePair(goal.scoreTeam1,goal.scoreTeam2);
    return score?[{score,minute:typeof goal.matchMinute==="number"?goal.matchMinute:0}]:[];
  }).sort((a,b)=>b.score[0]+b.score[1]-a.score[0]-a.score[1]);
  const top=valid[0];
  const reported=scorePair(partial?.pointsTeam1,partial?.pointsTeam2);
  if (!reported&&!top&&elapsed>60) return;
  if (reported&&top&&(top.score[0]>reported[0]||top.score[1]>reported[1])) return;
  const score=reported??top?.score??halfTime;
  if (!score||halfTime&&(halfTime[0]>score[0]||halfTime[1]>score[1])) return;
  const approx=elapsed<=45?elapsed:Math.max(45,elapsed-15);
  const minute=Math.min(89,Math.max(1,approx,top?.minute??0));
  return {score,minute,halfTime:halfTime??undefined,source:"OpenLigaDB",observedAt};
}

export function parseOpenLiga(data: unknown, league: League, season: number, now=Date.now()): Fixture[] {
  if (!Array.isArray(data) || data.length > 1_500) throw new Error("Beklenmeyen fikstür biçimi");
  const matches = new Map<string,Fixture>();
  const conflicts = new Set<string>();
  for (const item of data) {
    const row = object(item);
    const home = text(object(row.team1).teamName);
    const away = text(object(row.team2).teamName);
    const raw = text(row.matchDateTimeUTC);
    const kickoff = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(raw) ? validTime(raw,season) : null;
    if (!home || !away || home === away || !kickoff || typeof row.matchID !== "number" || !Number.isInteger(row.matchID)) continue;
    const results = row.matchIsFinished === true && Array.isArray(row.matchResults) ? row.matchResults.map(object) : [];
    const finals=results.filter(result=>result.resultTypeID===2);
    const halves=results.filter(result=>result.resultTypeID===1);
    const score=finals.length===1?scorePair(finals[0].pointsTeam1,finals[0].pointsTeam2):null;
    const half=halves.length===1?scorePair(halves[0].pointsTeam1,halves[0].pointsTeam2):null;
    const halfScore=score&&half&&half.every((goals,side)=>goals<=score[side])?half:undefined;
    const id = [league.id,season,row.matchID].join("-");
    const fixture = {id,home,away,kickoff,score,...(halfScore?{halfScore}:{}),live:progress(row,kickoff,now)};
    const previous = matches.get(id);
    if (previous && JSON.stringify(previous) !== JSON.stringify(fixture)) conflicts.add(id);
    matches.set(id,fixture);
  }
  return [...matches.values()].filter(match=>!conflicts.has(match.id));
}

type CsvMatch = {gw:string; date:string; time:string; home:string; away:string; ft_home?:string; ft_away?:string; ft_result?:string; source?:string; [field:string]:string|undefined};
const resultProviders = new Set(["openligadb","fixturedl","espn","fd.co.uk","soccerway"]);
const emptyCsv = "gw,date,time,home,away";
const project = "https://github.com/oladeeayo/open-matchday";
const csvOrigins = ["https://raw.githubusercontent.com/oladeeayo/open-matchday/master/data/",
  "https://cdn.jsdelivr.net/gh/oladeeayo/open-matchday@master/data/"] as const;
function csvRows(csv: string) {
  const parsed = Papa.parse<CsvMatch>(csv,{header:true,skipEmptyLines:"greedy"});
  if (!parsed.meta.fields?.includes("date") || parsed.data.length > 1_500 || parsed.errors.some(error=>error.code==="MissingQuotes")) {
    throw new Error("Beklenmeyen CSV biçimi");
  }
  return parsed.data;
}

// RFEF lists one senior tie, while the CSV repeats it with two away spellings
// and different round numbers. Keep this reconciliation scoped to the verified kickoff.
function reconcileMirandesCup(rows:Fixture[],league:League,season:number):Fixture[] {
  if(league.slug!=="ESP_CUP_copa-del-rey"||season!==2026)return rows;
  const matches=(f:Fixture)=>!f.dateOnly&&f.kickoff==="2026-12-16T20:00:00.000Z"&&
    ["mirandes","cd mirandes"].includes(normalize(f.home))&&
    ["dep a coruna","deportivo","rc deportivo","deportivo la coruna","deportivo de la coruna"].includes(normalize(f.away));
  const tie=rows.filter(matches);
  if(tie.length<2||new Set(tie.flatMap(f=>f.score?[f.score.join("-")]:[])).size>1)return rows;
  const first=tie[0], data=tie.find(f=>f.score)??first;
  return rows.flatMap(f=>!matches(f)?[f]:f===first?[{...data,id:first.id,home:"Mirandés",away:"Deportivo",
    sourceUrl:"https://rfef.es/es/noticias/fechas-horarios-y-televisiones-de-los-dieciseisavos-de-copa"}]:[]);
}

// UEFA match 2050412 lists one senior tie under Iberia Tbilisi.
// Do not merge other rounds, dates, reverse legs, or conflicting finals.
function reconcileJablonecConference(rows:Fixture[],league:League,season:number):Fixture[] {
  if(league.slug!=="UEFA_1_conference-league"||season!==2026)return rows;
  const confirmed=(f:Fixture)=>!f.dateOnly&&f.europeanLeaguePhase&&f.kickoff==="2026-12-17T20:00:00.000Z"&&
    normalize(f.home)==="jablonec"&&["iberia tbilisi","iberia 1999"].includes(normalize(f.away));
  const matches=rows.filter(confirmed);
  if(matches.length!==2||new Set(matches.map(f=>normalize(f.away))).size!==2||
     new Set(matches.flatMap(f=>f.score?[f.score.join("-")]:[])).size>1)return rows;
  const official=matches.find(f=>normalize(f.away)==="iberia tbilisi")!;
  const best=official.score?official:matches.find(f=>f.score)??official;
  return rows.flatMap(row=>row===official?[{...best,id:official.id,home:official.home,away:official.away,
    sourceUrl:"https://www.uefa.com/uefaconferenceleague/match/2050412/"}]:confirmed(row)?[]:[row]);
}

export function parseOpenMatchday(fixturesCsv: string, resultsCsv: string, league: League, season: number, asOf=Date.now()): Fixture[] {
  const matches = new Map<string,Fixture>();
  const conflicts = new Set<string>();
  const scheduleConflicts = new Set<string>();
  const merge = (row: CsvMatch, isResult: boolean) => {
    const {date,time} = row;
    // The two Scottish divisions mix FD result names and the full fixture labels.
    const team=(name:string)=>isResult&&row.source==="fd.co.uk"?resultTeamName(league.slug,name):name;
    const home = team(text(row.home));
    const away = team(text(row.away));
    const dateOnly=time?.trim()==="";
    if (!home || !away || home === away || !/^\d{1,3}$/.test(row.gw) || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        !dateOnly && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) return;
    const day = Date.parse(date+"T00:00:00Z");
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0,10)!==date) return;
    // The source gives the UTC date but a fixed UTC+1 clock, including at midnight.
    const [hour,minute] = dateOnly?[1,0]:time.split(":").map(Number);
    const stamp = validTime(new Date(day+(((hour+23)%24)*60+minute)*60_000).toISOString(),season);
    if (!stamp) return;
    const score = isResult && resultProviders.has(row.source??"") && /^\d{1,2}$/.test(row.ft_home??"") && /^\d{1,2}$/.test(row.ft_away??"")
      ? scorePair(Number(row.ft_home),Number(row.ft_away)) : null;
    if (isResult && !score) return;
    if (score && row.ft_result && row.ft_result !== (score[0]>score[1] ? "H" : score[0]<score[1] ? "A" : "D")) return;
    const id = [league.id,season,row.gw,normalize(home),normalize(away)].join("-");
    const previous = matches.get(id);
    // Cup rounds can reuse the same number across phases. A domestic league
    // occurrence with the same round and sides must have a single kickoff.
    if (!league.cup && !isResult && previous && !previous.dateOnly && !dateOnly && previous.kickoff!==stamp) scheduleConflicts.add(id);
    if (previous?.score && score && previous.score.join("-") !== score.join("-")) conflicts.add(id);
    // A confirmed result can have a date but no clock. Preserve the published
    // kickoff only when the result and schedule refer to the same day.
    const hasPublishedTime=dateOnly&&!!previous&&!previous.dateOnly&&!scheduleConflicts.has(id)&&previous.kickoff.slice(0,10)===date;
    const kickoff=hasPublishedTime?previous.kickoff:stamp;
    if (!league.cup && previous?.score && score && !previous.dateOnly && !dateOnly && previous.kickoff!==kickoff) conflicts.add(id);
    const shots=score&&/^\d{1,2}$/.test(row.home_target??"")&&/^\d{1,2}$/.test(row.away_target??"")
      ? [Number(row.home_target),Number(row.away_target)] as Score : undefined;
    const half=score&&/^\d{1,2}$/.test(row.ht_home??"")&&/^\d{1,2}$/.test(row.ht_away??"")
      ? scorePair(Number(row.ht_home),Number(row.ht_away)) : null;
    const championsPhase=league.slug===championsLeagueSlug && season===2026 && isChampionsLeaguePhaseDay(date,row.gw);
    const europeanPhase=isEuropeanLeaguePhaseDay(league.slug,season,date,row.gw);
    const reportedHalf=half&&score&&half[0]<=score[0]&&half[1]<=score[1]?half:undefined;
    // Archived period scores must match the league-phase day, sides and final score.
    const archive=championsPhase ? phaseHalfScores as Record<string,number[]> :
      europeanPhase ? (europeanHalfScores as Record<string,Record<string,number[]>>)[league.slug] : undefined;
    const archived=score ? archive?.[[date,home,away].join("|")] : undefined;
    const archivedHalf=archived&&score?.[0]===archived[0]&&score?.[1]===archived[1] ? scorePair(archived[2],archived[3]) : null;
    const halfScore=reportedHalf&&archivedHalf&&reportedHalf.some((value,i)=>value!==archivedHalf[i]) ? undefined : reportedHalf??archivedHalf??undefined;
    const counts=score?Object.fromEntries(["home","away"].flatMap(side=>["corners","corners_1h","corners_2h","yellow","red","shots","fouls"].map(field=>{
      const key=side+"_"+field;
      return [key,row[key]??""];
    }))):undefined;
    if (!previous || score || previous.dateOnly&&!dateOnly) matches.set(id,{id,home,away,kickoff,score,
      ...(dateOnly&&!hasPublishedTime?{dateOnly:true}:{}),...(shots?{shots}:{}),...(halfScore?{halfScore}:{}),
      ...(counts?{counts}:{}),...(championsPhase?{championsLeaguePhase:true}:{}),
      ...(europeanPhase?{europeanLeaguePhase:true}:{}),...((championsPhase||europeanPhase)&&score?{regularTimeVerified:true}:{})});
  };
  for (const row of csvRows(fixturesCsv)) merge(row,false);
  for (const row of csvRows(resultsCsv)) merge(row,true);
  const clean=[...matches.values()].filter(match=>!conflicts.has(match.id)&&(match.score||!scheduleConflicts.has(match.id)));
  return reconcileJablonecConference(reconcileMirandesCup(clean,league,season),league,season).map(attachChampionsLeagueStats).map(match=>{
    // The NFF identifies this exact fixture as the 2027 promotion play-off,
    // not a regular-season Eliteserien fixture.
    if(league.slug==="NOR_1_eliteserien"&&season===2026&&!match.dateOnly&&
      match.id==="nor_1_eliteserien-2026-16-kongsvinger-hamkam"&&
      match.kickoff==="2026-12-17T17:00:00.000Z"){
      return {...match,promotionPlayoff:true,sourceUrl:"https://www.fotball.no/fotballdata/kamp/?fiksId=9256906"};
    }
    if(league.slug==="SWE_1_allsvenskan"&&season===2026){
      const day=match.kickoff.slice(0,10);
      if(day==="2026-11-28"&&sameTeam(match.home,"Varbergs BoIS")&&sameTeam(match.away,"Östersunds FK")){
        return {...match,promotionPlayoff:true,neutral:true,
          ...(match.dateOnly&&!match.score?{kickoff:"2026-11-28T12:00:00.000Z",dateOnly:undefined}:{}),
          sourceUrl:"https://ifkvarnamo.se/nyheter/2026-11-26-kvalmatch-pa-finnvedsvallen-mellan-varbergs-bois-och-ostersunds-fk."};
      }
      if(day==="2026-11-21"&&sameTeam(match.home,"Östersunds FK")&&sameTeam(match.away,"Varbergs BoIS")){
        return {...match,promotionPlayoff:true,sourceUrl:"https://www.svenskfotboll.se/nyheter/serier/2026/11/allsvenskan-fordel-varberg/"};
      }
    }
    if(league.slug==="ARG_1_liga-profesional"&&season===2026)return normalizeArgentinePlayoffScore(match,asOf);
    if(league.slug!==championsLeagueSlug)return match;
    // The men's UEFA CSV short name identifies PSG. Keep its existing fixture and archive keys.
    const home=match.home==="Paris"?"Paris Saint-Germain":match.home;
    const away=match.away==="Paris"?"Paris Saint-Germain":match.away;
    return home===match.home&&away===match.away?match:{...match,home,away};
  });
}

async function publicFile(url: string, request: typeof fetch, cache:RequestCache="no-store") {
  const response = await request(url,{
    credentials:"omit",referrerPolicy:"no-referrer",cache,signal:AbortSignal.timeout(url.startsWith("/api/")?22_000:10_000),
  });
  if (!response.ok) throw new Error("Kaynak yanıt vermedi");
  const content = await response.text();
  if (content.length > 2_000_000) throw new Error("Fikstür yanıtı beklenenden büyük");
  return content;
}

export function supportsLiveRefresh(league:League) {
  return league.id==="de"||league.slug==="ENG_5_national-league"||league.slug==="ENG_7_northern-premier-league"||league.slug==="POL_1_ekstraklasa"||league.slug==="AUT_1_bundesliga"||league.slug==="ROU_1_liga-1"||league.slug==="GRE_1_super-league"||league.slug==="CRO_1_hnl"||league.slug==="CYP_1_first-division"||
    !Object.hasOwn(internationalCodes,league.slug)&&!isWomensLeague(league.slug)&&league.id!==nationsLeagueId&&Object.hasOwn(espnLeagues,league.slug);
}

export async function readLiveFixture(candidate:Candidate,request:typeof fetch=fetch) {
  const {fixture,feed}=candidate;
  if (!supportsLiveRefresh(feed.league)||fixture.dateOnly||fixture.score) return candidate;
  try {
    const url=`/api/league-fixtures?league=${encodeURIComponent(feed.league.id)}&season=${feed.season}`;
    const current=JSON.parse(await publicFile(url,request,"no-store")) as Feed;
    const found=current.fixtures.filter(row=>row.id===fixture.id&&row.kickoff===fixture.kickoff&&
      sameTeam(row.home,fixture.home)&&sameTeam(row.away,fixture.away));
    if(found.length===1&&(found[0].score||found[0].live&&(!fixture.live||found[0].live!.observedAt>=fixture.live.observedAt)))
      return {fixture:found[0],feed:current};
  }catch(error){
    if(feed.league.id!=="de"||feed.source.name!=="OpenLigaDB")throw error;
  }
  if (feed.league.id!=="de"||feed.source.name!=="OpenLigaDB") return candidate;
  const matchId=fixture.id.match(/^de-\d{4}-(\d+)$/)?.[1];
  if (!matchId) return candidate;
  const raw:unknown=JSON.parse(await publicFile(`https://api.openligadb.de/getmatchdata/${matchId}`,request));
  const updated=parseOpenLiga([raw],feed.league,feed.season)[0];
  if (!updated||updated.id!==fixture.id||updated.kickoff!==fixture.kickoff||
      !sameTeam(fixture.home,updated.home)||!sameTeam(fixture.away,updated.away)) return candidate;
  return {fixture:updated,feed};
}

export async function readLeague(league: League, season: number, request: typeof fetch = fetch, cache:RequestCache="default"): Promise<Feed> {
  if(league.slug==="TUR_2_first-league"&&typeof window==="undefined"){
    const {readFirstLeagueSchedule}=await import("../../lib/tff-first-league");
    return readFirstLeagueSchedule(league,season,request,Date.now());
  }
  if(isWomensLeague(league.slug)){
    if(typeof window==="undefined")return readWomensChampions(league,season,request);
    return JSON.parse(await publicFile(`/api/womens-champions-league?season=${season}`,request,cache)) as Feed;
  }
  if(Object.hasOwn(internationalCodes,league.slug)){
    if(typeof window==="undefined"){const archive=(await import("../data/national-history.json")).default;return attachNationalHistory(await readInternationalLeague(league,season,request),archive,Date.now());}
    return JSON.parse(await publicFile(`/api/international-fixtures?league=${encodeURIComponent(league.slug)}&year=${season}`,request,cache)) as Feed;
  }
  if (league.id===nationsLeagueId) {
    if (typeof window==="undefined") return readNationsLeague(league,season,request);
    return JSON.parse(await publicFile(`/api/nations-league?edition=${season}`,request,cache)) as Feed;
  }
  if (typeof window!=="undefined") {
    try {return JSON.parse(await publicFile(`/api/league-fixtures?league=${encodeURIComponent(league.id)}&season=${season}`,request,cache)) as Feed;}
    catch {
      // The public CSVs have their own CORS-enabled endpoints. A panel-side
      // network outage should not block a fixture the device can still reach.
      return readClubLeague(league,season,request,cache,false);
    }
  }
  const prices=readPriceFile(league.slug,season,request,Date.now());
  const feed=await readClubLeague(league,season,request,cache,true);
  return enrichStrength(attachMatchDetails(feed,Date.now()),prices);
}

async function readClubLeague(league:League,season:number,request:typeof fetch,cache:RequestCache,openLiga:boolean):Promise<Feed> {
  const fetchedAt = new Date().toISOString();
  const code = [season,season+1].map(year=>String(year).slice(-2)).join("");
  const csvSource = {name:"open-matchday",url:`${project}/tree/master/data/${league.slug}`};
  const readCsv=(kind:"fixtures"|"results")=>{
    const path=`${league.slug}/${kind}_${code}.csv`;
    return publicFile(csvOrigins[0]+path,request,cache).catch(()=>publicFile(csvOrigins[1]+path,request,cache));
  };
  const results = readCsv("results");
  if (openLiga&&league.id === "de") {
    const url = `https://api.openligadb.de/getmatchdata/bl1/${season}`;
    const [primary,archive] = await Promise.allSettled([
      publicFile(url,request).then(raw=>parseOpenLiga(JSON.parse(raw),league,season)),
      results.then(csv=>parseOpenMatchday(emptyCsv,csv,league,season)),
    ]);
    if (primary.status==="fulfilled" && primary.value.length) {
      // Keep OpenLigaDB fixture IDs; the league archive adds the statistics.
      const stats=archive.status==="fulfilled" ? archive.value : [];
      return {league,season,fixtures:primary.value,source:{name:"OpenLigaDB",url,license:"https://www.openligadb.de/lizenz"},fetchedAt,
        ...(stats.length ? {shotHistory:{fixtures:stats,source:csvSource.url}} : {})};
    }
  }
  const files = await Promise.allSettled([readCsv("fixtures"),results]);
  const [fixtureCsv,resultCsv] = files.map(file => file.status==="fulfilled" ? file.value : emptyCsv);
  const fixtures = parseOpenMatchday(fixtureCsv,resultCsv,league,season);
  if (!fixtures.length) throw new Error("Tarihi ve saati belirli maç bulunamadı");
  return {league,season,fixtures,source:csvSource,
    fetchedAt,partial:files.some(file=>file.status==="rejected")};
}

const feedCache = new Map<string,{expires:number; value:Promise<Feed>}>();
const calendarLeagues = /^(?:BRA|ARG|MEX|USA|JPN|CHN|SWE|NOR|FIN|KAZ|IRE|INTL)_/;
function cachedLeague(league:League, now:Date, refresh=false) {
  const year = seasonStart(now);
  const season = league.id===nationsLeagueId ? nationsEdition(year) : year;
  const calendarYear = calendarLeagues.test(league.slug) ? now.getUTCFullYear() : season;
  const key = `${league.id}:${season}:${calendarYear}`;
  const cached = feedCache.get(key);
  const time = Date.now();
  if (!refresh && cached && time<cached.expires) return cached.value;
  const ttl = league.id==="de" ? 45_000 : 300_000;
  const value = readLeague(league,calendarYear,fetch,refresh?"no-cache":"default").catch(error => {
    if (calendarYear===season) throw error;
    return readLeague(league,season,fetch,refresh?"no-cache":"default");
  });
  const entry = {expires:time+ttl,value};
  void value.then(feed => {
    if (feed.partial) entry.expires = Date.now()+15_000;
  }, () => { entry.expires = Date.now()+15_000; });
  feedCache.set(key,entry);
  return value;
}

export async function readFixtureBackup(league:League,now:Date,prior?:Feed):Promise<Feed>{
  const season=prior?.season??(calendarLeagues.test(league.slug)?now.getUTCFullYear():seasonStart(now));
  const url=`/api/league-fixtures?league=${encodeURIComponent(league.id)}&season=${season}&verify=1`;
  return JSON.parse(await publicFile(url,fetch)) as Feed;
}

export async function loadFeeds(now = new Date(), selected:readonly League[] = leagues, refresh=false) {
  const results:PromiseSettledResult<Feed>[]=new Array(selected.length);
  let next=0;
  // Refill free slots as providers answer. One slow provider no longer holds up the next batch.
  await Promise.all(Array.from({length:Math.min(12,selected.length)},async()=>{
    while(next<selected.length){
      const index=next++;
      try{results[index]={status:"fulfilled",value:await cachedLeague(selected[index],now,refresh)};}
      catch(reason){results[index]={status:"rejected",reason};}
    }
  }));
  const feeds = results.flatMap(result => result.status === "fulfilled" ? [result.value] : []);
  const missing = selected.filter((_,index)=>results[index].status==="rejected").map(league => league.name);
  const partial = feeds.filter(feed=>feed.partial).map(feed=>feed.league.name);
  return {feeds,missing,partial};
}
