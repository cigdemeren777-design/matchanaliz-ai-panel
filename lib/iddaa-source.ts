import {iddaaEvents,iddaaLiveSource,iddaaSource,matchIddaaEvent,parseIddaaMarkets} from "../app/analysis/iddaa-odds";
import type {IddaaSnapshot} from "../app/analysis/iddaa-odds";
const root="https://sportsbookv2.iddaa.com/sportsbook/";
type Read={data:unknown;fetchedAt:number};
const cache=new Map<string,{expires:number;revision:number;value:Read}>();
let revision=0;
async function read(path:string,ttl:number,request:typeof fetch) {
  const now=Date.now(),prior=cache.get(path);
  if (request===fetch&&prior&&now<prior.expires) return prior.value;
  const readRevision=++revision;
  const response=await request(root+path,{cache:"no-store",headers:{Accept:"application/json"},signal:AbortSignal.timeout(8_000)});
  if (!response.ok||Number(response.headers.get("content-length"))>8_000_000) {
    try {await response.body?.cancel();} catch {}
    throw new Error("İddaa yanıtı alınamadı.");
  }
  const body=await response.text();
  if (body.length>8_000_000) throw new Error("Bülten sınırı aşıldı.");
  const data=JSON.parse(body) as {isSuccess?:unknown}|null;
  // The provider can report an application failure inside an HTTP 200 response.
  if(data?.isSuccess===false)throw new Error("İddaa kaynak işlemi başarısız.");
  const value:Read={data,fetchedAt:Date.now()};
  if (request===fetch&&(cache.get(path)?.revision??0)<readRevision) {
    // A Worker can share parsed data, but fetch and body promises belong to one request.
    if (cache.size>=128) cache.delete(cache.keys().next().value!);
    cache.set(path,{expires:now+ttl,revision:readRevision,value});
  }
  return value;
}

export async function readIddaaOdds(home:string,away:string,kickoff:number,now=Date.now(),request:typeof fetch=fetch):Promise<IddaaSnapshot> {
  const mode=now>=kickoff?"live":"prematch",source=mode==="live"?iddaaLiveSource:iddaaSource;
  const empty=(status:IddaaSnapshot["status"]):IddaaSnapshot=>({status,mode,source,markets:[]});
  if (now-kickoff>6*3_600_000) return empty("ended");
  try {
    const bulletin=await read("events?st=1&type="+(mode==="live"?1:0)+"&version=0",mode==="live"?10_000:30_000,request);
    const event=matchIddaaEvent(iddaaEvents(bulletin.data),home,away,kickoff);
    if (!event||mode==="live"&&event.d*1000>now+60_000) return empty("unmatched");
    const [detail,config]=await Promise.allSettled([
      read("event/"+event.i,mode==="live"?10_000:30_000,request),
      read("get_market_config",24*3_600_000,request),
    ]);
    // Details may add corners, cards and player markets. Never merge an old board
    // quote back after the detail response has removed that selection.
    let selected=event,fetchedAt=bulletin.fetchedAt,detailMarketsRead=false;
    let detailMinimum:number|null|undefined;
    if (detail.status==="fulfilled") {
      const raw=detail.value.data as {isSuccess?:unknown;data?:{m?:unknown}};
      if (raw?.isSuccess!==true) return empty("unavailable");
      const events=iddaaEvents({isSuccess:true,data:{events:[raw.data]}});
      const match=matchIddaaEvent(events,home,away,kickoff);
      if (!match||match.i!==event.i||match.d!==event.d) return empty("unmatched");
      detailMinimum=match.mbc;
      if (raw.data?.m!==undefined) {
        if (!Array.isArray(raw.data.m)) return empty("unavailable");
        selected=match;fetchedAt=detail.value.fetchedAt;detailMarketsRead=true;
      }
    }
    const markets=parseIddaaMarkets(selected,mode,config.status==="fulfilled"?config.value.data:null);
    const constraints=[event.mbc,detailMinimum].filter((n):n is number=>typeof n==="number");
    const minimumSelections=event.mbc===null||detailMinimum===null?null:constraints.length?Math.max(...constraints):null;
    return {status:"ready",mode,source,fetchedAt,minimumSelections,eventId:event.i,
      event:{id:selected.i,home:selected.hn,away:selected.an,kickoff:new Date(selected.d*1000).toISOString()},markets,
      partial:!detailMarketsRead||config.status!=="fulfilled"};
  } catch {
    return empty("unavailable");
  }
}

export type HalfQuote={line:number;over:number;under:number;observedAt:number};
export async function nbaHalfQuotes(request:typeof fetch=fetch){
  const [board,config]=await Promise.all([
    read("events?st=2&type=0&version=0",30_000,request),
    read("get_market_config",86_400_000,request)
  ]);
  const events=iddaaEvents(board.data,2);
  const teamName=(name:string)=>name.toLowerCase().replace(/^la /,"los angeles ").trim();
  return async(home:string,away:string,start:number):Promise<HalfQuote|undefined>=>{
    const matches=events.filter(e=>e.d*1000===start&&teamName(e.hn)===teamName(home)&&teamName(e.an)===teamName(away));
    if(matches.length!==1||Date.now()>=start)return;
    const event=matches[0];
    const detail=await read("event/"+event.i,30_000,request);
    const raw=detail.data as {isSuccess?:boolean;data?:unknown};
    const [fresh]=iddaaEvents({isSuccess:raw?.isSuccess,data:{events:[raw?.data]}},2);
    if(!fresh||fresh.i!==event.i||fresh.d!==event.d||fresh.hn!==event.hn||fresh.an!==event.an||detail.fetchedAt>=start)return;
    const quotes:HalfQuote[]=[];
    for(const m of parseIddaaMarkets(fresh,"prematch",config.data)){
      const label=m.label.toLocaleLowerCase("tr").replace(/\s+/g," ").trim();
      if(!m.statusVerified||! /^(?:1\.?|ilk) yarı (?:toplam )?(?:sayı )?alt\s*\/\s*üst$/.test(label))continue;
      const line=Number(m.line.replace(",","."));
      const over=m.outcomes.filter(o=>o.label.toLocaleLowerCase("tr")==="üst");
      const under=m.outcomes.filter(o=>o.label.toLocaleLowerCase("tr")==="alt");
      if(line>0&&line%1===0.5&&over.length===1&&under.length===1&&m.outcomes.length===2)
        quotes.push({line,over:over[0].odd,under:under[0].odd,observedAt:detail.fetchedAt});
    }
    return quotes.sort((a,b)=>Math.abs(a.over-a.under)-Math.abs(b.over-b.under))[0];
  };
}
