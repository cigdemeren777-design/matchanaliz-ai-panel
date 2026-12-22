import {internationalCodes} from "./international-catalog";
import {sameTeam,womensTeamName} from "./fixtures";
import {womensChampionsSlug,womensChampionsCode} from "./womens-catalog";
import type {Triple} from "./marketlens";
import type {DetailSourceIssue} from "./detail-source";
import type {SourceStorageUsage} from "./source-data-types";

export const espnLeagues: Readonly<Record<string,string>> = {
  [womensChampionsSlug]:womensChampionsCode,
  ...internationalCodes,
  "ENG_1_premier-league":"eng.1", "ENG_2_championship":"eng.2",
  "ENG_3_league-one":"eng.3", "ENG_4_league-two":"eng.4",
  "ESP_1_la-liga":"esp.1", "ESP_2_segunda-division":"esp.2",
  "GER_1_bundesliga":"ger.1", "GER_2_2-bundesliga":"ger.2",
  "ITA_1_serie-a":"ita.1", "ITA_2_serie-b":"ita.2",
  "FRA_CUP_coupe-de-france":"fra.coupe_de_france",
  "FRA_1_ligue-1":"fra.1", "FRA_2_ligue-2":"fra.2",
  "NED_2_eerste-divisie":"ned.2", "DEN_1_superliga":"den.1", "NOR_1_eliteserien":"nor.1",
  "SWE_1_allsvenskan":"swe.1", "AUS_1_a-league":"aus.1",
  "ENG_CUP_efl-cup":"eng.league_cup", "ITA_CUP_coppa-italia":"ita.coppa_italia",
  "POR_CUP_taca-de-portugal":"por.taca.portugal", "SAU_1_pro-league":"ksa.1",
  "NED_1_eredivisie":"ned.1", "POR_1_primeira-liga":"por.1",
  "TUR_1_super-lig":"tur.1", "SCO_1_premiership":"sco.1",
  "BEL_1_pro-league":"bel.1", "USA_1_mls":"usa.1",
  "BRA_1_serie-a":"bra.1", "ARG_1_liga-profesional":"arg.1", "MEX_1_liga-mx":"mex.1",
  "UEFA_1_nations-league":"uefa.nations", "UEFA_1_champions-league":"uefa.champions",
  "UEFA_1_europa-league":"uefa.europa", "UEFA_1_conference-league":"uefa.europa.conf",
};

export function isNationalEspnCompetition(code:string){return code==="uefa.nations"||Object.values(internationalCodes).includes(code);}
export function historyCompetitionCodes(code:string){
 if(!isNationalEspnCompetition(code))return ["all",code];
 const regional=code.includes("concacaf")?["concacaf.nations.league","concacaf.gold","fifa.worldq.concacaf"]:
  code.includes("uefa")?["uefa.nations","uefa.euro","uefa.euroq","fifa.worldq.uefa"]:[];
 return [...new Set(["all",code,"fifa.world","fifa.friendly",...regional])];
}

type Team = {id?:string; displayName?:string; shortDisplayName?:string; name?:string};
type Competition = {date?:string;competitors?:{homeAway?:string; team?:Team;score?:string|number;linescores?:{period?:number;value?:string|number}[]}[]; status?:{type?:{name?:string;shortDetail?:string}}};
export type EspnEvent = {id:string;date:string; league?:{slug?:string;name?:string}; competitions?:Competition[]};
type Stat = {name:string;value?:number;displayValue?:string};
type Play = {clock?:{displayValue?:string};period?:{number?:number};substitution?:boolean;redCard?:boolean};
type Substitution = boolean|{didSub?:boolean;clock?:Play["clock"];period?:Play["period"]};
type Athlete = {athlete?:{id?:string;displayName?:string};starter?:boolean;active?:boolean;subbedIn?:Substitution;subbedOut?:Substitution;
  position?:{abbreviation?:string};stats?:Stat[];plays?:Play[]};
type Roster = {team?:Team;homeAway?:string;roster?:Athlete[]};
type Odds = {provider?:{name?:string}; homeTeamOdds?:{moneyLine?:number}; drawOdds?:{moneyLine?:number}; awayTeamOdds?:{moneyLine?:number}};
export type EspnCommentaryPlay = {
  id?: string; type?: {type?: string;id?:string;text?:string}; period?: {number?: number}; text?: string;
  clock?:{displayValue?:string;value?:number};
  team?: Team; participants?:{athlete?:{id?:string}}[];
};
export type EspnSummary = {keyEvents?:EspnCommentaryPlay[];commentary?:{text?:string;play?:EspnCommentaryPlay}[];header?:{id?:string;competitions?:Competition[]};rosters?:Roster[];pickcenter?:Odds[];boxscore?:{teams?:{team?:Team;homeAway?:string;statistics?:{name?:string;displayValue?:string}[]}[]};
  gameInfo?:{officials?:Parameters<typeof import("./referee-profile").matchReferee>[0]}};
export type PlayerShotRecord={id:string;date:string;match:string;shots:number|null;minutes:number|null};
export type PlayerForecast = {id:string;name:string;minutes:number;games:number;recentShots:number;expected:number;atLeastOne:number;atLeastTwo:number;atLeastThree:number;history:PlayerShotRecord[]};
export type MatchInsights = {
  status:"ready"|"unmatched"|"unavailable"; source?:string; lineup?:[boolean,boolean];
  sourceIssues?: DetailSourceIssue[];
  sourceStorage?: SourceStorageUsage;
  squads?:[{id:string;name:string}[],{id:string;name:string}[]];
  players?:[PlayerForecast[],PlayerForecast[]]; market?:{odds:Triple;provider:string;observedAt:string};
  playerWindows?:[{matches:number;available:number;leader?:{name:string;shots:number}},{matches:number;available:number;leader?:{name:string;shots:number}}];
};

function teamNames(team:Team|undefined) {
  return [team?.displayName,team?.shortDisplayName,team?.name].filter((name):name is string=>!!name);
}

export function matchEspnEvent(events:EspnEvent[],home:string,away:string,kickoff:number,women=false) {
  const matches=events.flatMap(event=>{
    if (Math.abs(Date.parse(event.date)-kickoff)>5*60_000 || !Number.isFinite(Date.parse(event.date))) return [];
    const teams=event.competitions?.[0]?.competitors??[];
    if(event.competitions?.length!==1||teams.length!==2)return [];
    const h=teams.find(side=>side.homeAway==="home")?.team;
    const a=teams.find(side=>side.homeAway==="away")?.team;
    const matches=(team:Team|undefined,target:string)=>teamNames(team).some(name=>sameTeam(women?womensTeamName(name):name,target));
    return h?.id&&a?.id&&h.id!==a.id&&matches(h,home)&&matches(a,away)
      ? [{event,teams:[h.id,a.id] as [string,string]}] : [];
  });
  return matches.length===1?matches[0]:null;
}

export function espnFixtureDates(kickoff:number) {
  const stamp=(time:number)=>new Date(time).toISOString().slice(0,10).replaceAll("-","");
  const first=stamp(kickoff-5*60_000),last=stamp(kickoff+5*60_000);
  return first===last?first:`${first}-${last}`;
}

export function summaryMatchesEspnEvent(event:EspnEvent,data:EspnSummary) {
  if(data.header?.id!==event.id||data.header.competitions?.length!==1||event.competitions?.length!==1)return false;
  const detail=data.header.competitions[0],scheduled=event.competitions[0];
  if(!detail||!scheduled||Date.parse(detail.date??"")!==Date.parse(event.date)||detail.competitors?.length!==2||scheduled.competitors?.length!==2)return false;
  const ids=["home","away"].map(side=>{
    const expected=scheduled.competitors?.find(team=>team.homeAway===side)?.team?.id;
    const actual=detail.competitors?.find(team=>team.homeAway===side)?.team?.id;
    return expected===actual?actual:undefined;
  });
  return ids.every(id=>id&&/^\d{1,12}$/.test(id))&&ids[0]!==ids[1];
}

export function espnHistoryIdentity(event:EspnEvent) {
  const teams=event.competitions?.[0]?.competitors;
  return JSON.stringify([event.id,Date.parse(event.date),...["home","away"].map(side=>teams?.find(team=>team.homeAway===side)?.team?.id)]);
}

export function reconcileEspnHistory<T extends {event:EspnEvent}>(rows:T[],limit:number) {
  const selected=new Map<string,T & {conflict:boolean}>();
  for(const row of [...rows].sort((a,b)=>Date.parse(b.event.date)-Date.parse(a.event.date))) {
    const previous=selected.get(row.event.id);
    if(!previous)selected.set(row.event.id,{...row,conflict:false});
    // Keep the window slot. An older game cannot stand in for a disputed one.
    else if(espnHistoryIdentity(previous.event)!==espnHistoryIdentity(row.event))previous.conflict=true;
  }
  return [...selected.values()].slice(0,limit);
}

function minute(play:Play) {
  const match=play.clock?.displayValue?.trim().match(/^(\d{1,3})'?(?:\+(\d{1,2})'?)?$/);
  if(!match)return null;
  const base=Number(match[1]),added=match[2]===undefined?null:Number(match[2]);
  if(base>90||added!==null&&((base!==45&&base!==90)||added<1||added>30))return null;
  const declared=play.period?.number;
  const inferred=base===45&&added===null?null:base<=45?1:2;
  if(declared!==undefined&&(declared!==1&&declared!==2||inferred!==null&&declared!==inferred))return null;
  return Math.min(90,base+(added??0));
}

function uniqueTeamRoster(summary:EspnSummary,teamId:string) {
  const rows=summary.rosters?.filter(side=>side.team?.id===teamId)??[];
  return rows.length===1?rows[0].roster:undefined;
}

function completeStartingRoster(summary:EspnSummary,teamId:string) {
  const roster=uniqueTeamRoster(summary,teamId);
  const starters=roster?.filter(player=>player.starter===true)??[];
  // A partial player/leader table cannot establish whether an omitted player
  // did not appear. Require the full named starting eleven before using it.
  return starters.length===11&&new Set(starters.map(player=>player.athlete?.id)).size===11&&
    starters.every(player=>!!player.athlete?.id?.trim()&&!!player.athlete.displayName?.trim())?roster:undefined;
}

function substitutionFlag(value:Substitution|undefined):boolean|null {
  if(value===undefined)return false;
  if(typeof value==="boolean")return value;
  return value&&typeof value.didSub==="boolean"?value.didSub:null;
}

function playedState(player:Athlete):boolean|null {
  const entered=substitutionFlag(player.subbedIn),left=substitutionFlag(player.subbedOut);
  if(entered===null||left===null||player.starter&&entered||!player.starter&&!entered&&left)return null;
  return player.starter===true||entered;
}

function playerCount(player:Athlete,name:string):number|null {
  const stats=player.stats?.filter(stat=>stat.name===name)??[];
  if(stats.length!==1)return null;
  const stat=stats[0],values:number[]=[];
  if(stat.value!==undefined){
    if(!Number.isSafeInteger(stat.value)||stat.value<0)return null;
    values.push(stat.value);
  }
  if(stat.displayValue!==undefined){
    if(typeof stat.displayValue!=="string"||!/^\d+$/.test(stat.displayValue.trim()))return null;
    const value=Number(stat.displayValue.trim());
    if(!Number.isSafeInteger(value))return null;
    values.push(value);
  }
  return values.length&&values.every(value=>value===values[0])?values[0]:null;
}

function substitutionMinutes(summary:EspnSummary,roster:Athlete[],teamId:string,player:Athlete):number[]|null {
  const entered=substitutionFlag(player.subbedIn),left=substitutionFlag(player.subbedOut);
  if(entered===null||left===null)return null;
  const flags=[entered,left],sources:[number[],number[]]=[[],[]];
  for(const [index,value] of [player.subbedIn,player.subbedOut].entries()){
    if(typeof value!=="object"||!value||!flags[index]||value.clock===undefined)continue;
    const clock=minute(value);if(clock===null)return null;sources[index].push(clock);
  }
  // Completed summaries can omit roster.plays. ESPN key-event participants are
  // ordered incoming/outgoing; join exact IDs and the declared team, never names.
  const seen=new Map<string,string>(),directions=new Set<number>();
  for(const event of summary.keyEvents??[]){
    if(event.type?.type!=="substitution")continue;
    const ids=event.participants?.map(item=>item.athlete?.id)??[];
    if(!ids.includes(player.athlete?.id))continue;
    if(!event.id||event.team?.id!==teamId||ids.length!==2||!ids[0]||!ids[1]||ids[0]===ids[1]||
      !ids.every(id=>roster.filter(item=>item.athlete?.id===id).length===1)||
      ![1,2].includes(event.period?.number??0))return null;
    const direction=ids[0]===player.athlete?.id?0:1,clock=minute(event);
    const counterpart=roster.find(item=>item.athlete?.id===ids[1-direction])!;
    if(clock===null||!flags[direction]||substitutionFlag(direction===0?counterpart.subbedOut:counterpart.subbedIn)!==true)return null;
    const signature=JSON.stringify([ids,clock,event.period?.number]);
    if(seen.has(event.id)){if(seen.get(event.id)!==signature)return null;continue;}
    if(directions.has(direction))return null;
    seen.set(event.id,signature);directions.add(direction);sources[direction].push(clock);
  }
  const plays=(player.plays??[]).filter(play=>play.substitution).map(minute);
  const required=Number(entered)+Number(left);
  if(plays.some(value=>value===null)||plays.length&&plays.length!==required)return null;
  const legacy=(plays as number[]).sort((a,b)=>a-b);
  let index=0;
  for(let direction=0;direction<2;direction++){
    if(!flags[direction])continue;
    if(legacy.length)sources[direction].push(legacy[index++]);
    if(!sources[direction].length||!sources[direction].every(value=>value===sources[direction][0]))return null;
  }
  return flags.flatMap((flag,direction)=>flag?[sources[direction][0]]:[]);
}

function dismissalMinutes(summary:EspnSummary,teamId:string,player:Athlete):number[]|null {
  const legacy=(player.plays??[]).filter(play=>play.redCard).map(minute);
  if(legacy.length>1||legacy.some(value=>value===null))return null;
  const seen=new Map<string,string>(),timeline:number[]=[];
  for(const event of summary.keyEvents??[]){
    if(!/(?:^|-)(?:red-card|second-yellow-card)(?:$|-)/.test(event.type?.type??"")||
      !event.participants?.some(item=>item.athlete?.id===player.athlete?.id))continue;
    if(event.type?.type!=="red-card"||!event.id||event.team?.id!==teamId||event.participants.length!==1||
      ![1,2].includes(event.period?.number??0))return null;
    const clock=minute(event);if(clock===null)return null;
    const signature=JSON.stringify([clock,event.period?.number]);
    if(seen.has(event.id)){if(seen.get(event.id)!==signature)return null;continue;}
    seen.set(event.id,signature);timeline.push(clock);
  }
  if(timeline.length>1||legacy.length&&timeline.length&&legacy[0]!==timeline[0])return null;
  const clocks=timeline.length?timeline:legacy as number[];
  const red=playerCount(player,"redCards");
  if(player.stats?.some(stat=>stat.name==="redCards")&&(red===null||red!==clocks.length))return null;
  return clocks;
}

export function readPlayerAppearances(summary:EspnSummary,teamId:string) {
  if (summary.header?.competitions?.[0]?.status?.type?.name!=="STATUS_FULL_TIME") return [];
  const roster=completeStartingRoster(summary,teamId)??[];
  const played=roster.filter(player=>playedState(player)!==false);
  // An athlete is one observation per match. Ambiguous duplicate rows cannot be
  // summed as two appearances or rescued by arbitrarily choosing the first.
  if(new Set(played.map(player=>player.athlete?.id)).size!==played.length)return [];
  return roster.flatMap(player=>{
    const id=player.athlete?.id, name=player.athlete?.displayName;
    const shots=playerCount(player,"shotsOnTarget");
    if (!id||!name||player.position?.abbreviation==="G"||shots===null||playedState(player)!==true) return [];
    const entered=substitutionFlag(player.subbedIn)===true,left=substitutionFlag(player.subbedOut)===true;
    const changeMinutes=substitutionMinutes(summary,roster,teamId,player);
    if(changeMinutes===null)return [];
    const dismissals=dismissalMinutes(summary,teamId,player);
    if(dismissals===null)return [];
    // A bench dismissal and an on-pitch dismissal have different implications.
    // Conflicting exit flags do not establish one verified playing interval.
    if(left&&dismissals.length)return [];
    const start=entered?changeMinutes[0]:0;
    const dismissal=dismissals[0];
    const end=Math.min(left?changeMinutes[changeMinutes.length-1]:90,dismissal??90);
    return end>start?[{id,name,shots,minutes:end-start,starter:!!player.starter}]:[];
  });
}

export function playerForecasts(history:(EspnSummary|null)[], current:EspnSummary, teamId:string) {
  history=history.slice(0,5);
  const startingRows=(uniqueTeamRoster(current,teamId)??[]).filter(player=>player.starter===true);
  const starters=new Set(startingRows.map(player=>player.athlete?.id));
  const confirmed=startingRows.length===11 && starters.size===11 && startingRows.every(player=>
    !!player.athlete?.id?.trim()&&!!player.athlete.displayName?.trim());
  const rows=history.map(summary=>summary?readPlayerAppearances(summary,teamId):[]);
  const totals=new Map<string,{name:string;shots:number}>();
  for(const row of rows.flat()) {const total=totals.get(row.id)??{name:row.name,shots:0};total.shots+=row.shots;totals.set(row.id,total);}
  const leader=[...totals.values()].sort((a,b)=>b.shots-a.shots||a.name.localeCompare(b.name))[0];
  const eligible=new Set(confirmed?starters:rows.flat().map(player=>player.id));
  const predictions=[...eligible].flatMap(id=>{
    const form=rows.flat().filter(row=>row.id===id);
    const minutes=form.reduce((sum,row)=>sum+row.minutes,0), shots=form.reduce((sum,row)=>sum+row.shots,0);
    if (history.length!==5||history.some((summary,index)=>!summary||summary.header?.competitions?.[0]?.status?.type?.name!=="STATUS_FULL_TIME"||
      !completeStartingRoster(summary,teamId)?.length||
      uniqueTeamRoster(summary,teamId)?.some(player=>player.athlete?.id===id&&playedState(player)!==false&&!rows[index].some(row=>row.id===id)))||
      form.length<3||minutes<150||!shots) return [];
    const expectedMinutes=Math.min(90,Math.round(minutes/form.length));
    const shape=shots+0.5;
    const exposure=(minutes+90)/expectedMinutes;
    const rate=shape/exposure;
    // For a confirmed starter, integrate uncertainty in the estimated shot
    // rate. The Gamma–Poisson predictive distribution keeps the same mean.
    const none=confirmed?Math.exp(-shape*Math.log1p(1/exposure)):Math.exp(-rate);
    const one=none*(confirmed?shape/(exposure+1):rate);
    const two=one*(confirmed?(shape+1)/(exposure+1):rate)/2;
    return [{id:id!,name:form[0].name,minutes:expectedMinutes,games:form.length,recentShots:shots,
      expected:rate,atLeastOne:1-none,atLeastTwo:1-none-one,atLeastThree:1-none-one-two,
      history:history.map((summary,index)=>{
        const observation=rows[index].find(row=>row.id===id);
        const teams=summary?.header?.competitions?.[0]?.competitors??[];
        const names=["home","away"].map(side=>teamNames(teams.find(team=>team.homeAway===side)?.team)[0]);
        return {id:summary?.header?.id??"",date:summary?.header?.competitions?.[0]?.date??"",match:names.every(Boolean)?names.join(" – "):"Kaynak maç",
          shots:observation?.shots??null,minutes:observation?.minutes??null};
      })}];
  }).sort((a,b)=>b.recentShots-a.recentShots||b.expected-a.expected||a.name.localeCompare(b.name)).slice(0,confirmed?11:5);
  const squad=confirmed?startingRows.flatMap(player=>player.athlete?.id&&player.athlete.displayName?[{id:player.athlete.id,name:player.athlete.displayName}]:[]):[];
  return {confirmed,squad,predictions,matches:history.length,available:history.filter(summary=>summary&&completeStartingRoster(summary,teamId)?.length).length,leader};
}

export function providerOdds(data:EspnSummary,now:number,kickoff:number) {
  if (now>=kickoff||data.header?.competitions?.[0]?.status?.type?.name!=="STATUS_SCHEDULED") return undefined;
  for (const row of data.pickcenter??[]) {
    const odds=[row.homeTeamOdds?.moneyLine,row.drawOdds?.moneyLine,row.awayTeamOdds?.moneyLine];
    if (!row.provider?.name||!odds.every(o=>typeof o==="number"&&Number.isFinite(o)&&Math.abs(o)>=100)) continue;
    const values=odds.map(o=>1+(o!>0?o!/100:100/Math.abs(o!))) as Triple;
    return {odds:values,provider:row.provider.name,observedAt:new Date(now).toISOString()};
  }
}
