import {fixtureStatus, mentionsTeam, normalize, sameTeam, searchFixtures, teamMentionPosition} from "./fixtures";
import type {Candidate, Feed} from "./fixtures";
import {couponEstimate, couponLines, decimalOdds, readCouponSelections} from "./coupon";
import {calculateForecast, marketMentions} from "./model";

type DateHint = {day:string; month:string; year?:string};
const localDate = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Istanbul",year:"numeric",month:"2-digit",day:"2-digit"});
export const maxImageSelections = 8;
export const maxImageLines = 80;

function readDate(text: string): DateHint | null {
  if (/\b(?:kupon|bilet|islem) tarihi\b|\bolusturulma\b/.test(normalize(text))) return null;
  const iso = text.match(/\b(20\d{2})[-./](\d{1,2})[-./](\d{1,2})\b/);
  const full = text.match(/\b(\d{1,2})[./-](\d{1,2})[./-](20\d{2})\b/);
  const short = text.match(/\b(\d{1,2})[./](\d{1,2})\s+(?:[-·]\s*)?\d{1,2}:\d{2}\b/);
  const parts = iso ? [iso[3],iso[2],iso[1]] : full ? full.slice(1) : short ? short.slice(1) : [];
  if (!parts.length) return null;
  const [day,month,year] = parts;
  const date = new Date(Date.UTC(Number(year ?? 2000),Number(month)-1,Number(day)));
  if (date.getUTCDate()!==Number(day) || date.getUTCMonth()+1!==Number(month)) return null;
  return {day:day.padStart(2,"0"),month:month.padStart(2,"0"),year};
}

function fitsDate({fixture}: Candidate, date: DateHint) {
  const parts = localDate.formatToParts(new Date(fixture.kickoff));
  const get = (kind: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type===kind)?.value;
  return get("day")===date.day && get("month")===date.month && (!date.year || get("year")===date.year);
}

function exactPairs(line: string, feeds: Feed[], now: number) {
  if (line.length<5 || line.length>145 || !/\p{L}/u.test(line)) return [];
  return searchFixtures(line,feeds,now).matches.filter(({fixture}) =>
    mentionsTeam(line,fixture.home) && mentionsTeam(line,fixture.away));
}

function homeListedFirst(text: string, {fixture}: Candidate) {
  return teamMentionPosition(text,fixture.home) < teamMentionPosition(text,fixture.away);
}

function liveMarker(text: string) {
  return /\b(?:canli skor|canli mac|mac devam ediyor|oynaniyor)\b/.test(normalize(text)) ||
    /(?:^|\s)\d{1,3}(?:\+\d{1,2})?\s*(?:dk\b|dakika\b|[′’'](?=\s|$))/iu.test(text);
}

export type ImageMatch = {
  id: string;
  name: string;
  heading: string;
  date?: string;
  options: Candidate[];
  automatic: string;
  live: boolean;
};

export function findImageMatches(text: string, feeds: Feed[], now: number) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0,maxImageLines);
  const found: Array<{match:ImageMatch; start:number; next:number}> = [];
  const mightBeTeam = (line: string) => !marketMentions(line).length && !/\d{1,2}:\d{2}|\d[.,]\d|^\d/.test(line);
  for (let i=0;i<lines.length;i++) {
    const start = i;
    let heading = lines[i];
    let pairs = exactPairs(heading,feeds,now);
    const nextLine = lines[i+1];
    if (!pairs.length && nextLine && mightBeTeam(heading) && mightBeTeam(nextLine)) {
      const joined = heading+" – "+nextLine;
      const splitPairs = exactPairs(joined,feeds,now).filter(({fixture}) =>
        (mentionsTeam(heading,fixture.home) && mentionsTeam(nextLine,fixture.away)) ||
        (mentionsTeam(heading,fixture.away) && mentionsTeam(nextLine,fixture.home)));
      if (splitPairs.length) {
        heading = joined;
        pairs = splitPairs;
        i++;
      }
    }
    if (!pairs.length) continue;
    const dateLine = lines[i+1];
    const previousLine = lines[start-1]??"";
    const date = readDate(heading) ?? (/^mac tarihi\b/.test(normalize(previousLine)) ? readDate(previousLine) : null) ??
      (dateLine && !marketMentions(dateLine).length && !exactPairs(dateLine,feeds,now).length ? readDate(dateLine) : null);
    const dated = date ? pairs.filter(pair=>fitsDate(pair,date)) : pairs;
    const ordered = dated.filter(pair=>homeListedFirst(heading,pair));
    const first = ordered[0]?.fixture;
    const samePair = first && dated.every(({fixture})=>
      (sameTeam(first.home,fixture.home)&&sameTeam(first.away,fixture.away)) ||
      (sameTeam(first.home,fixture.away)&&sameTeam(first.away,fixture.home)));
    const automatic = ordered.length===1 && samePair ? first.id : "";
    const named = ordered[0] ?? dated[0] ?? pairs[0];
    const label = named.fixture.home+" – "+named.fixture.away;
    const dateLabel = date && [date.day,date.month,date.year].filter(Boolean).join(".");
    found.push({
      match:{id:label+"|"+(dateLabel||"")+"|"+start,name:label,heading,date:dateLabel||undefined,
        options:dated,automatic,live:false},
      start,next:i+1,
    });
  }
  for (const [i,item] of found.entries()) {
    const end = found[i+1]?.start ?? lines.length;
    const header = i===0 ? lines.slice(0,item.start) : [];
    item.match.live = liveMarker([...header,item.match.heading,...lines.slice(item.next,end)].join(" "));
  }
  const distinct = new Map<string,ImageMatch>();
  for (const {match} of found) {
    const key = match.automatic || match.name+"|"+(match.date??"");
    const previous = distinct.get(key);
    distinct.set(key,previous ? {...previous,live:previous.live||match.live} : match);
  }
  return [...distinct.values()];
}

export function interpretImage(text: string, matches: ImageMatch[], selected: Record<string,string>, now: number) {
  const resolved = matches.flatMap(match=>{
    const candidate = match.options.find(option=>option.fixture.id===(selected[match.id]??match.automatic));
    return candidate ? [{match,candidate}] : [];
  });
  const unique = resolved.filter((entry,index)=>resolved.findIndex(item=>item.candidate.fixture.id===entry.candidate.fixture.id)===index);
  const all = readCouponSelections(text,unique.map(entry=>entry.candidate),maxImageSelections);
  const declaredCounts = [...text.matchAll(/^\s*(?:\(\s*(\d{1,2})\s+maç\s*\)|(?:paylaşılan kupon detay[ıi]?|kuponum)\s+(\d{1,2})\s+maç)\s*$/gimu)]
    .map(match=>Number(match[1]??match[2]));
  const incomplete = declaredCounts.some(count=>count>0&&count!==matches.length) ||
    text.split(/\r?\n/).filter(line=>line.trim()).length>maxImageLines;
  const analyses = unique.map(({match,candidate})=>{
    const analysis = match.live&&fixtureStatus(candidate.fixture,now)!=="live"
      ? {candidate,forecast:null,reason:"Görsel canlı maça ait. Maç analizi alanında skor ve dakikayı doğrula."}
      : calculateForecast(candidate,now);
    const orderMatches = homeListedFirst(match.heading,candidate);
    return {...analysis,orderMatches,markets:orderMatches
      ? all.legs.flatMap(leg=>leg.fixtureId===candidate.fixture.id&&leg.market ? [leg.market] : []) : []};
  });
  const forecasts = analyses.flatMap(({forecast})=>forecast ? [forecast] : []);
  const unclear = couponLines(text).some(line=>
    /\b(?:ms(?:\s|[12x])|mac sonucu\b|kg\b|karsilikli gol\b|cifte sans\b|toplam gol\b)/.test(normalize(line)) &&
    !marketMentions(line).length);
  const estimate = resolved.length===matches.length && forecasts.length===analyses.length &&
    !all.unsupported && !all.extra && !incomplete && !unclear && analyses.every(item=>item.markets.length)
    ? couponEstimate(all.legs,forecasts) : null;
  const singleOdds = all.legs.length===1 ? text.match(/^\s*oran[ıi]?\s*[:=]?\s*(\d{1,4}[,.]\d{1,3})\s*$/imu)?.[1] : undefined;
  const odds = decimalOdds(all.total||singleOdds||"");
  return {analyses,estimate,odds,unsupported:all.unsupported,extra:all.extra,unclear,incomplete};
}
