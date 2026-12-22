import {calculateForecast} from "./model";
import type {Forecast} from "./model";
import type {Candidate,Feed} from "./fixtures";
import {sameTeam} from "./fixtures";
import {readLeague} from "./feed-source";
import type {IddaaSnapshot,IddaaMatchedEvent} from "./iddaa-odds";
import {oddsFreshness,anchorOddsSnapshot,observationAge,matchedIddaaFixture} from "./iddaa-odds";
import {recommendations,inGenerationScope,validateGeneratedCoupon,couponHistoryReady} from "./recommendations";
import type {GeneratedCoupon,GenerationScope,Recommendation} from "./recommendations";

export type ScannedAnalysis={candidate:Candidate;forecast:Forecast|null;recommendations:Recommendation[];bookmakerEvent?:IddaaMatchedEvent;reason?:string;unavailable?:string[]};
export type RecommendationScan={analyses:ScannedAnalysis[];choices:Recommendation[];priced:number};
const defaultScope:GenerationScope={mode:"today"};
function inScope(candidate:Candidate,scope:GenerationScope,now:number) {
  return inGenerationScope({...candidate,status:"upcoming"} as Forecast,now,scope);
}

export async function readRecommendationOdds(f:Forecast,signal:AbortSignal):Promise<IddaaSnapshot> {
  const startedMonotonic=performance.now();
  const params=new URLSearchParams({home:f.fixture.home,away:f.fixture.away,kickoff:f.fixture.kickoff});
  const response=await fetch("/api/iddaa-odds?"+params,{cache:"no-store",signal:AbortSignal.any([signal,AbortSignal.timeout(20_000)])});
  let value:IddaaSnapshot;
  try{value=await response.json() as IddaaSnapshot;}catch{signal.throwIfAborted();throw new Error("İddaa oran yanıtı okunamadı.");}
  signal.throwIfAborted();
  if(!response.ok||!value||value.status!=="ready"||!Array.isArray(value.markets)||value.mode!=="prematch")throw new Error("Güncel maç öncesi oranı yok");
  if(value.eventId!==value.event?.id||!matchedIddaaFixture(value.event,f.fixture.home,f.fixture.away,Date.parse(f.fixture.kickoff)))
    throw new Error("İddaa kaynağındaki maç, takım yönü ve başlangıç saatiyle doğrulanamadı.");
  value=anchorOddsSnapshot(value,startedMonotonic);
  value.minimumSelections=Number.isSafeInteger(value.minimumSelections)&&value.minimumSelections!>=1?value.minimumSelections:null;
  const age=observationAge(value.fetchedAt,Date.now(),value.clock);
  if(age===null||age>oddsFreshness||
    value.markets.length>4000||!value.markets.every(market=>market&&Array.isArray(market.outcomes)&&market.outcomes.length<=100&&market.outcomes.every(item=>
      item&&typeof item.odd==="number"&&Number.isFinite(item.odd)&&item.odd>1&&item.odd<=100_000&&(item.marketId===undefined||typeof item.marketId==="string"))))
    throw new Error("Güncel oran yanıtı doğrulanamadı");
  return value;
}

export async function scanRecommendations(candidates:Candidate[],scope:GenerationScope,signal:AbortSignal,onProgress?:(completed:number,total:number)=>void):Promise<RecommendationScan> {
  const unique=[...new Map(candidates.map(candidate=>[candidate.fixture.id,candidate])).values()];
  const analyses:ScannedAnalysis[]=new Array(unique.length);let next=0,completed=0;
  await Promise.all(Array.from({length:Math.min(4,unique.length)},async()=>{
    while(next<unique.length){
      signal.throwIfAborted();const index=next++,candidate=unique[index];
      const unavailable=["Kart pazarları: İddaa kart puanı ile model kart adedi eşleştirilmedi.","Oyuncu isabetli şutu: aynı oyuncu/çizgi için doğrulanmış İddaa fiyatı ve sonuçlandırma eşleştirmesi bağlı değil."];
      if(!inScope(candidate,scope,Date.now()))analyses[index]={candidate,forecast:null,recommendations:[],reason:"Maç başlamış veya seçilen üretim kapsamının dışında.",unavailable};
      else{
        const analysis=calculateForecast(candidate,Date.now()),f=analysis.forecast;
        if(!f)analyses[index]={candidate,forecast:null,recommendations:[],reason:analysis.reason,unavailable};
        else{
          let snapshot:IddaaSnapshot|null=null,reason:string|undefined;
          try{snapshot=await readRecommendationOdds(f,signal);}catch(error){signal.throwIfAborted();reason=error instanceof Error?error.message:"Güncel İddaa oranı alınamadı.";}
          if(!f.setPieces?.corners&&!f.setPieces?.cornersFirstHalf)unavailable.push("Korner pazarları: yeterli doğrulanmış takım korner geçmişi bulunamadı.");
          const rows=recommendations(f,snapshot,Date.now());
          if(snapshot?.minimumSelections===null)unavailable.push("Kaynak MBC minimum maç kısıtı doğrulanamadı; oran gösterilse bile otomatik kupon uygunluğu onaylanmaz.");
          else if(snapshot?.minimumSelections)unavailable.push(`Kaynak MBC kısıtı ${snapshot.minimumSelections}: bu seçim için koruyucu olarak en az ${snapshot.minimumSelections} farklı maç aranır. Alanın MBS yorumu resmî belgeyle doğrulanmadı.`);
          if(!couponHistoryReady(f,Date.now())){
            const warning="Takım başına beş doğrulanmış geçmiş maç bulunmadığından otomatik kupona alınmaz; yalnız analiz alternatifi olarak gösterilir.";
            unavailable.push(warning);reason??=warning;
          }
          if(snapshot?.markets.some(market=>market.statusVerified===false))unavailable.push("Bazı pazarların kaynak durum alanı açıklığı doğrulamıyor; bu fiyatlar otomatik seçimlerde kullanılmaz.");
          if(!rows.some(row=>row.odd!==null))reason??="Bu maçın uygun seçimlerinde güncel eşleşmiş İddaa oranı bulunamadı; yalnız analiz alternatifleri gösterilir.";
          analyses[index]={candidate,forecast:f,recommendations:rows,bookmakerEvent:snapshot?.event,reason,unavailable};
        }
      }
      completed++;onProgress?.(completed,unique.length);
    }
  }));
  signal.throwIfAborted();
  const {sportsbook:choices}=splitRecommendationAvailability(analyses,Date.now());
  return {analyses,choices,priced:new Set(choices.map(row=>row.forecast.fixture.id)).size};
}

/** Daily sportsbook lists must not imply that every statistical fixture is on
 * Iddaa. Keep unpriced/expired/unmatched selections available as explicit
 * analysis-only alternatives, including for manually selected fixtures. */
export function splitRecommendationAvailability(analyses:ScannedAnalysis[],now:number) {
  const sportsbook:Recommendation[]=[],analysisOnly:Recommendation[]=[];
  for(const analysis of analyses)for(const row of analysis.recommendations){
    const fixture=row.forecast.fixture;
    const identity=matchedIddaaFixture(analysis.bookmakerEvent,fixture.home,fixture.away,Date.parse(fixture.kickoff));
    const age=observationAge(row.observedAt,now,row.quoteClock);
    const ready=identity&&Date.parse(fixture.kickoff)>now&&row.odd!==null&&Number.isFinite(row.odd)&&row.odd>1&&row.odd<=100_000&&age!==null&&age<=oddsFreshness;
    (ready?sportsbook:analysisOnly).push(row);
  }
  return {sportsbook,analysisOnly};
}

async function freshFeed(candidate:Candidate,signal:AbortSignal) {
  const request:typeof fetch=(input,init)=>fetch(input,{...init,cache:"no-cache",signal:AbortSignal.any([signal,AbortSignal.timeout(20_000)])});
  try{return await readLeague(candidate.feed.league,candidate.feed.season,request,"no-cache");}
  catch{signal.throwIfAborted();throw new Error("Güncel fikstür kaynağına ulaşılamadı; eski verilerle aktarım yapılmadı.");}
}
type RefreshDependencies={readFeed?:(candidate:Candidate,signal:AbortSignal)=>Promise<Feed>;validate?:(selections:Recommendation[],now:number,scope:GenerationScope)=>GeneratedCoupon|null};

export async function refreshGeneratedCoupon(coupon:GeneratedCoupon,signal:AbortSignal,scope:GenerationScope=defaultScope,dependencies:RefreshDependencies={}) {
  const feeds=new Map<string,Promise<Feed>>();
  const selections=await Promise.all(coupon.selections.map(async row=>{
    if(!inScope(row.forecast,scope,Date.now()))throw new Error("Kupondaki bir maç başladı veya seçili kapsamın dışında. Yeniden kupon oluştur.");
    const key=row.forecast.feed.league.id+":"+row.forecast.feed.season;
    if(!feeds.has(key))feeds.set(key,(dependencies.readFeed??freshFeed)(row.forecast,signal));
    const feed=await feeds.get(key)!;
    signal.throwIfAborted();
    const matches=feed.fixtures.filter(fixture=>fixture.id===row.forecast.fixture.id&&Date.parse(fixture.kickoff)===Date.parse(row.forecast.fixture.kickoff)&&
      sameTeam(fixture.home,row.forecast.fixture.home)&&sameTeam(fixture.away,row.forecast.fixture.away));
    if(matches.length!==1)throw new Error("Maç güncel fikstür kaynağında aynı tarih ve takımlarla doğrulanamadı.");
    const candidate={fixture:matches[0],feed},f=calculateForecast(candidate,Date.now()).forecast;
    if(!f||!inScope(candidate,scope,Date.now()))throw new Error("Kupondaki bir maç başladı veya kaynak verisi değişti. Yeniden kupon oluştur.");
    const snapshot=await readRecommendationOdds(f,signal);
    const selection=recommendations(f,snapshot,Date.now(),true).find(item=>item.market===row.market);
    if(!selection)throw new Error("Bir seçim için güncel oran doğrulanamadı; kupon aktarılmadı.");
    return selection;
  }));
  signal.throwIfAborted();
  const verified=(dependencies.validate??validateGeneratedCoupon)(selections,Date.now(),scope);
  if(!verified)throw new Error(dependencies.validate?"Kupon güncel oran, olasılık veya seçtiğin üretim koşullarını artık sağlamıyor. Yeniden oluştur.":"Kupon güncel oran, olasılık veya 2,00–3,00 toplam oran sınırını artık sağlamıyor. Yeniden oluştur.");
  return verified;
}
