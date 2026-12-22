import {isMarket} from "./score-markets";
import {normalize,sameTeam} from "./fixtures";

export type IddaaOutcome={label:string;odd:number;marketId?:string};
export type IddaaMarket={key:string;label:string;line:string;statusVerified?:boolean;mbc?:number|null;outcomes:IddaaOutcome[]};
export type OddsClock={receivedMonotonic:number;ageAtReceipt:number;receivedWallTime?:number};
export type IddaaMatchedEvent={id:number;home:string;away:string;kickoff:string};
export type IddaaSnapshot={status:"ready"|"unmatched"|"unavailable"|"ended";mode:"prematch"|"live";
  fetchedAt?:number;serverNow?:number;clock?:OddsClock;minimumSelections?:number|null;source:string;eventId?:number;event?:IddaaMatchedEvent;partial?:boolean;markets:IddaaMarket[]};
export type IddaaEvent={i:number;sid:number;hn:string;an:string;d:number;mbc?:number|null;m?:unknown[]};
export const iddaaSource="https://www.iddaa.com/program/futbol";
export const iddaaLiveSource="https://www.iddaa.com/program/canli/futbol";
export const oddsFreshness=60_000;

/** Verify the source event identity, not merely the presence of a priced market.
 * Raw bookmaker names are retained so people can find the same listing. */
export function matchedIddaaFixture(event:IddaaMatchedEvent|undefined,home:string,away:string,kickoff:number) {
  return !!event&&Number.isSafeInteger(event.id)&&event.id>0&&typeof event.home==="string"&&typeof event.away==="string"&&
    typeof event.kickoff==="string"&&Number.isFinite(kickoff)&&Number.isFinite(Date.parse(event.kickoff))&&
    Math.abs(Date.parse(event.kickoff)-kickoff)<=5*60_000&&sameTeam(event.home,home)&&sameTeam(event.away,away);
}

/** API server timestamps are compared within the server clock domain. Full
 * request duration is added conservatively so transport/cache age is not reset. */
export function anchorOddsSnapshot(snapshot:IddaaSnapshot,startedMonotonic:number,receivedMonotonic=performance.now()):IddaaSnapshot {
  const clean={...snapshot,clock:undefined};
  if(snapshot.status!=="ready"||snapshot.serverNow===undefined)return clean;
  if(!Number.isFinite(snapshot.serverNow)||!Number.isFinite(snapshot.fetchedAt)||
    snapshot.fetchedAt!>snapshot.serverNow+1000||!Number.isFinite(startedMonotonic)||!Number.isFinite(receivedMonotonic)||receivedMonotonic<startedMonotonic)
    throw new Error("Oran kaynağının zaman bilgisi doğrulanamadı.");
  return {...clean,clock:{receivedMonotonic,receivedWallTime:Date.now(),ageAtReceipt:Math.max(0,snapshot.serverNow-snapshot.fetchedAt!)+(receivedMonotonic-startedMonotonic)}};
}

/** The optional clock exists only after anchoring our own API response locally.
 * Legacy/server-side callers without an anchor retain strict timestamp checks. */
export function observationAge(observedAt:number|undefined,now:number,clock?:OddsClock,monotonicNow=performance.now()):number|null {
  if(observedAt===undefined||!Number.isFinite(observedAt))return null;
  if(clock){
    const elapsed=monotonicNow-clock.receivedMonotonic;
    // Some platforms pause performance.now during sleep. A positive wall-clock
    // delta can only make the price older; backward changes cannot rejuvenate it.
    const wallElapsed=Number.isFinite(now)&&Number.isFinite(clock.receivedWallTime)?Math.max(0,now-clock.receivedWallTime!):0;
    return Number.isFinite(elapsed)&&elapsed>=0&&Number.isFinite(clock.ageAtReceipt)&&clock.ageAtReceipt>=0?clock.ageAtReceipt+Math.max(elapsed,wallElapsed):null;
  }
  return Number.isFinite(now)&&observedAt<=now+1000?Math.max(0,now-observedAt):null;
}
const obj=(value:unknown):Record<string,unknown>=>value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:{};
const text=(value:unknown)=>typeof value==="string"?value.trim().slice(0,240):"";
// Preserve positive source constraints even when they exceed the product's
// three-match limit. Missing and malformed values are distinct at parse time.
const sourceConstraint=(value:unknown):number|null=>typeof value==="number"&&Number.isSafeInteger(value)&&value>=1?value:null;

export function iddaaEvents(payload:unknown,sport=1):IddaaEvent[] {
  const root=obj(payload),rows=obj(root.data).events;
  if (root.isSuccess!==true||!Array.isArray(rows)||rows.length>20_000) throw new Error("İddaa bülteni doğrulanamadı.");
  return rows.flatMap(raw=>{
    const row=obj(raw);
    return row.sid===sport&&Number.isSafeInteger(row.i)&&Number(row.i)>0&&Number.isSafeInteger(row.d)&&Number(row.d)>0&&
      text(row.hn)&&text(row.an)?[{i:Number(row.i),sid:sport,d:Number(row.d),hn:text(row.hn),an:text(row.an),
        ...(row.mbc!==undefined?{mbc:sourceConstraint(row.mbc)}:{}),m:Array.isArray(row.m)?row.m:[]}]:[];
  });
}

export function matchIddaaEvent(events:IddaaEvent[],home:string,away:string,kickoff:number) {
  const matches=events.filter(event=>Math.abs(event.d*1000-kickoff)<=5*60_000&&sameTeam(event.hn,home)&&sameTeam(event.an,away));
  const ids=new Set(matches.map(event=>event.i));
  return matches.length===1&&ids.size===1?matches[0]:null;
}

const labels:Record<string,string>={
  "1:1":"Maç sonucu","2:92":"Çifte şans","2:88":"İlk yarı sonucu","2:36":"İkinci yarı sonucu",
  "2:77":"İlk yarı çifte şans","2:89":"Karşılıklı gol","2:720":"İlk yarı karşılıklı gol",
  "2:101":"Toplam gol alt/üst","2:60":"İlk yarı gol alt/üst","2:603":"Ev sahibi gol alt/üst",
  "2:604":"Deplasman gol alt/üst","2:100":"Handikaplı maç sonucu","2:90":"İlk yarı / maç sonucu",
  "2:91":"Toplam gol tek/çift","2:4":"Toplam gol aralığı","2:6":"En gollü yarı",
  "2:7":"Maç sonucu ve alt/üst","2:698":"Maç sonucu ve karşılıklı gol","2:700":"Alt/üst ve karşılıklı gol",
  "2:48":"Maç korneri alt/üst","2:49":"İlk yarı korneri alt/üst","2:658":"İddaa kart pazarı alt/üst",
  "2:865":"İlk yarı kart alt/üst","2:822":"Ev sahibi korner alt/üst","2:823":"Deplasman korner alt/üst",
  "2:52":"En çok korner","2:17":"Kırmızı kart olur mu","2:824":"En çok kart",
  "4:4":"Canlı maç sonucu","4:14":"Canlı toplam gol alt/üst","4:23":"Kalan süre sonucu","4:34":"Sıradaki golü atan takım",
};
const outcome=(value:string)=>({"1":"home","0":"draw","x":"draw","2":"away"}[normalize(value)]);
function direction(value:string):"under"|"over"|undefined {
  const name=normalize(value);
  return name==="alt"?"under":name==="ust"?"over":undefined;
}
const both=(value:string)=>({var:"btts",yok:"no-btts"}[normalize(value)]);
function lineNumber(value:string) {
  if (!/^-?\d{1,2}(?:[.,]5)?$/.test(value)) return null;
  const number=Number(value.replace(",","."));
  return Number.isFinite(number)?number:null;
}
export const countMarketId=(kind:"corners"|"cornersFirstHalf",side:"over"|"under",line:number)=>`count:${kind}:${side}:${line}`;

function selection(key:string,line:string,name:string):string|undefined {
  const side=outcome(name),limit=lineNumber(line),dir=direction(name),kg=both(name);
  if (["1:1","4:4","2:88","2:36","4:23"].includes(key)&&side)
    return ({"2:88":"iy-","2:36":"2y-","4:23":"rest-"}[key]??"")+side;
  if (["2:92","2:77"].includes(key)) {
    const n=normalize(name).replaceAll("ve","").replaceAll(" ","").replaceAll("0","x");
    if (["1x","x2","12"].includes(n)) return (key==="2:77"?"iy-":"")+n;
  }
  if (["2:89","2:720"].includes(key)&&kg) return (key==="2:720"?"iy-":"")+kg;
  if (["2:101","2:60","2:603","2:604","4:14"].includes(key)&&dir&&limit!==null&&limit>0&&limit%1===.5)
    return ({"2:60":"iy-","2:603":"home-","2:604":"away-"}[key]??"")+dir+"-"+limit;
  if (["2:48","2:49"].includes(key)&&dir&&limit!==null&&limit>0&&limit%1===.5)
    return countMarketId(key==="2:49"?"cornersFirstHalf":"corners",dir,limit);
  // Iddaa's card settlement may count a red card differently from the model's
  // yellow+red count. Show its source market, but never equate the two models.
  if (key==="2:90") {
    const parts=name.split("/").map(outcome);
    if (parts.length===2&&parts.every(Boolean)) return "htft-"+parts.join("-");
  }
  if (key==="2:91") return ({tek:"odd",cift:"even"}[normalize(name)]);
  if (key==="2:4") return ({"0-1 gol":"range-0-1","2-3 gol":"range-2-3","4-5 gol":"range-4-5","6+ gol":"range-6-Infinity"}[name.toLowerCase()]);
  if (key==="2:6") return ({"1.":"highest-half-home","eşit":"highest-half-draw","2.":"highest-half-away"}[name.toLowerCase()]);
  const parts=name.split(/\s+ve\s+/i);
  if (parts.length===2) {
    if (key==="2:7"&&outcome(parts[0])&&direction(parts[1])&&limit!==null&&limit%1===.5)
      return outcome(parts[0])+"-total-"+direction(parts[1])+"-"+limit;
    if (key==="2:698"&&outcome(parts[0])&&both(parts[1])) return outcome(parts[0])+"-"+both(parts[1]);
    if (key==="2:700"&&direction(parts[0])&&both(parts[1])&&limit!==null&&limit%1===.5)
      return both(parts[1])+"-total-"+direction(parts[0])+"-"+limit;
  }
  return undefined;
}

export function parseIddaaMarkets(event:IddaaEvent,mode:"prematch"|"live",configuration:unknown):IddaaMarket[] {
  const config=obj(obj(configuration).data).m;
  const map=obj(config),result:IddaaMarket[]=[];
  if (!Array.isArray(event.m)||event.m.length>4_000) throw new Error("İddaa pazarları doğrulanamadı.");
  for (const raw of event.m) {
    const market=obj(raw),t=market.t,st=market.st;
    if (!Number.isSafeInteger(t)||!Number.isSafeInteger(st)||(mode==="live"?t!==4:t!==1&&t!==2)||
      market.suspended===true||market.isSuspended===true||market.isActive===false||market.s!==undefined&&market.s!==1) continue;
    const key=t+":"+st,line=typeof market.sov==="number"?String(market.sov):text(market.sov);
    const definition=obj(map[t+"_"+st]);
    const label=text(definition.n)||text(definition.name)||text(market.n)||labels[key]||"Pazar adı kaynaktan alınamadı";
    const outs=Array.isArray(market.o)?market.o:[];
    const outcomes=outs.flatMap(raw=>{
      const item=obj(raw),name=text(item.n),value=item.odd;
      const odd=typeof value==="number"?value:typeof value==="string"&&/^\d+(?:\.\d+)?$/.test(value)?Number(value):NaN;
      if (!name||!Number.isFinite(odd)||odd<=1||odd>100_000||item.suspended===true||item.isSuspended===true||item.isActive===false||item.s!==undefined&&item.s!==1) return [];
      const mapped=selection(key,line,name);
      return [{label:name==="0"?"X":name,odd,
        ...(mapped&&(isMarket(mapped)||mapped.startsWith("count:"))?{marketId:mapped}:{})}];
    });
    // `s=1` is a conservative source-schema interpretation, not an official API contract.
    if (outcomes.length) result.push({key:key+":"+line+":"+result.length,label,line,statusVerified:market.s===1,
      ...(market.mbc!==undefined?{mbc:sourceConstraint(market.mbc)}:{}),outcomes});
  }
  return result;
}

export function quoteFor(snapshot:IddaaSnapshot|null|undefined,marketId:string,now:number) {
  if (!snapshot||snapshot.status!=="ready")return null;
  const age=observationAge(snapshot.fetchedAt,now,snapshot.clock);
  if(age===null||age>oddsFreshness)return null;
  if(snapshot.markets.some(market=>market.statusVerified===false&&market.outcomes.some(item=>item.marketId===marketId)))return null;
  const matches=snapshot.markets.flatMap(market=>market.outcomes.filter(item=>item.marketId===marketId));
  // Conflicting listings are not silently resolved to the most attractive price.
  return matches.length&&matches.every(item=>Number.isFinite(item.odd)&&item.odd>1&&item.odd<=100_000&&item.odd===matches[0].odd)?matches[0].odd:null;
}

/** Operational precaution, not an officially documented wire-schema mapping.
 * A market-specific requirement may raise but never lower the event constraint.
 * An explicitly invalid market constraint must not fall through to the event.
 * Freshness and price consistency remain quoteFor's separate responsibility. */
export function quoteMinimumSelections(snapshot:IddaaSnapshot|null|undefined,marketId:string):number|null {
  if(!snapshot||snapshot.status!=="ready")return null;
  const eventMinimum=sourceConstraint(snapshot.minimumSelections);
  if(eventMinimum===null)return null;
  const markets=snapshot.markets.filter(market=>market.outcomes.some(item=>item.marketId===marketId));
  if(!markets.length||markets.some(market=>market.statusVerified===false))return null;
  let minimum=eventMinimum;
  for(const market of markets){
    if(market.mbc===undefined)continue;
    const marketMinimum=sourceConstraint(market.mbc);
    if(marketMinimum===null)return null;
    minimum=Math.max(minimum,marketMinimum);
  }
  return minimum;
}
