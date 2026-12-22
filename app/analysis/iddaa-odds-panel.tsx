"use client";
import {createContext,useContext,useEffect,useMemo,useState} from "react";
import type {ReactNode} from "react";
import type {Candidate} from "./fixtures";
import {formatNumber,marketAvailable,markets} from "./model";
import type {Forecast} from "./model";
import {marketGroups} from "./score-markets";
import {iddaaSource,oddsFreshness,quoteFor,anchorOddsSnapshot,observationAge} from "./iddaa-odds";
import type {IddaaSnapshot} from "./iddaa-odds";
import {normalize} from "./fixtures";
import {cornerMarketOptions} from "./coupon-markets";

const pending=new Map<string,{at:number;value:Promise<IddaaSnapshot>}>();
function snapshot(params:string,mode:string,force:boolean) {
  const key=params+"&mode="+mode,prior=pending.get(key),now=performance.now();
  if (!force&&prior&&now>=prior.at&&now-prior.at<10_000) return prior.value;
  const value=fetch("/api/iddaa-odds?"+params,{cache:"no-store",signal:AbortSignal.timeout(20_000)})
    .then(async response=>{
      const data=await response.json() as IddaaSnapshot;
      if (!["ready","unmatched","unavailable","ended"].includes(data.status)||!Array.isArray(data.markets)) throw new Error();
      return anchorOddsSnapshot(data,now);
    });
  if (pending.size>=64) pending.delete(pending.keys().next().value!);
  pending.set(key,{at:now,value});
  void value.catch(()=>{if(pending.get(key)?.value===value)pending.delete(key);});
  return value;
}

export function useIddaaOdds(candidate:Candidate|null) {
  const [state,setState]=useState<{params:string;data:IddaaSnapshot}|null>(null);
  const [now,setNow]=useState(Date.now),[attempt,setAttempt]=useState(0),[updating,setUpdating]=useState(false);
  const fixture=candidate?.fixture;
  const params=fixture&&!fixture.dateOnly?new URLSearchParams({home:fixture.home,away:fixture.away,kickoff:fixture.kickoff}).toString():"";
  const ended=!!fixture?.score;
  const kickoff=fixture&&!fixture.dateOnly?fixture.kickoff:"";
  const mode=fixture&&now>=Date.parse(fixture.kickoff)?"live":"prematch";
  useEffect(()=>{
    if (!params||ended) return;
    let active=true,checking=false;
    async function load(force=false) {
      if (checking||!active) return;
      checking=true;setUpdating(true);
      try {
        const data=await snapshot(params,mode,force);
        if (active) {setState({params,data});setNow(Date.now());}
      } catch {
        if (active) setState({params,data:{status:"unavailable",mode,source:iddaaSource,markets:[]}});
      } finally {checking=false;if(active)setUpdating(false);}
    }
    void load(attempt>0);
    const timer=window.setInterval(()=>{setNow(Date.now());if(!document.hidden)void load();},mode==="live"?15_000:30_000);
    const clock=window.setInterval(()=>setNow(Date.now()),5_000);
    const focus=()=>{setNow(Date.now());if(!document.hidden)void load(true);};
    window.addEventListener("focus",focus);document.addEventListener("visibilitychange",focus);
    return ()=>{active=false;window.clearInterval(timer);window.clearInterval(clock);
      window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus);};
  },[params,mode,ended,attempt]);
  useEffect(()=>{
    const wait=Date.parse(kickoff)-Date.now();
    if (!kickoff||ended||wait<0||wait>2_147_000_000) return;
    const timer=window.setTimeout(()=>setNow(Date.now()),wait+1);
    return ()=>window.clearTimeout(timer);
  },[kickoff,ended]);
  const data=!ended&&state?.params===params&&state.data.mode===mode?state.data:null;
  const age=data?observationAge(data.fetchedAt,now,data.clock):null;
  const stale=!!data&&(age===null||age>oddsFreshness);
  return {data,now,stale,ended,updating,dateOnly:fixture?.dateOnly===true,refresh:()=>setAttempt(value=>value+1)};
}

type State=ReturnType<typeof useIddaaOdds>;
const OddsContext=createContext<State|null>(null);
export function useOddsContext(){return useContext(OddsContext);}
export function IddaaOddsProvider({candidate,children}:{candidate:Candidate;children:ReactNode}) {
  const state=useIddaaOdds(candidate);
  return <OddsContext.Provider value={state}>{children}</OddsContext.Provider>;
}

export function IddaaQuote({marketId}:{marketId:string}) {
  const context=useContext(OddsContext);
  if (!context||context.ended||context.dateOnly) return null;
  const odd=quoteFor(context.data,marketId,context.now);
  return <span className="iddaa-quote" title={odd===null?"Bu seçim için güncel ve eşleşmiş İddaa oranı alınamadı.":"İddaa bülteninde son alınan oran. Değişebilir; model yüzdesinden türetilmez."}>
    İddaa: <b>{odd===null?"—":formatNumber(odd)}</b>
  </span>;
}

export function IddaaSelectionOdds({candidate,marketId}:{candidate:Candidate;marketId:string}) {
  return <IddaaOddsProvider candidate={candidate}><IddaaQuote marketId={marketId}/></IddaaOddsProvider>;
}

export function IddaaMarketOptions({forecast}:{forecast:Forecast|undefined}) {
  const context=useContext(OddsContext);
  return <>{marketGroups.map(group=><optgroup key={group} label={group}>
    {markets.filter(market=>market.group===group).map(market=>{
      const odd=context&&!context.ended?quoteFor(context.data,market.id,context.now):null;
      return <option key={market.id} value={market.id} disabled={!!forecast&&!marketAvailable(forecast,market.id)}>
        {market.label}{odd===null?"":" · İddaa "+formatNumber(odd)}
      </option>;
    })}
  </optgroup>)}{forecast&&cornerMarketOptions(forecast).length>0&&<optgroup label="Korner alt/üst · ayrı takım modeli">
    {cornerMarketOptions(forecast).map(market=>{const odd=context&&!context.ended?quoteFor(context.data,market.id,context.now):null;return <option key={market.id} value={market.id}>{market.label}{odd===null?"":" · İddaa "+formatNumber(odd)}</option>;})}
  </optgroup>}</>;
}

export function IddaaOddsPanel() {
  const context=useContext(OddsContext);
  const [query,setQuery]=useState(""),[limit,setLimit]=useState(30);
  const rows=useMemo(()=>context?.data?.markets.filter(market=>{
    const words=normalize(query).split(" ").filter(Boolean),haystack=normalize(market.label+" "+market.line+" "+market.outcomes.map(item=>item.label).join(" "));
    return words.every(word=>haystack.includes(word));
  })??[],[context?.data,query]);
  if (!context) return null;
  const {data,ended,stale,updating,refresh}=context;
  if(context.dateOnly)return null;
  const usable=data?.status==="ready"&&!stale;
  return <section className="analysis-scope iddaa-odds" aria-label="İddaa piyasa oranları">
    <div className="iddaa-heading"><h3>İddaa piyasa oranları</h3>
      {!ended&&<button type="button" className="button secondary" disabled={updating} onClick={refresh}>{updating?"Alınıyor…":"Oranları yenile"}</button>}
    </div>
    {ended||data?.status==="ended"?<p>Maç tamamlandı veya canlı bülten süresi dışında. Geçmiş oranlar güncel oran olarak gösterilmez.</p>
      :!data?<p role="status">İddaa bültenindeki maç ve seçimler eşleştiriliyor…</p>
      :data.status==="unavailable"?<p role="status">İddaa oranlarına şu anda ulaşılamıyor. Erişim engeli veya kaynak kesintisi olabilir. Yeniden deneyebilir ya da resmî bülteni açabilirsin.</p>
      :data.status==="unmatched"?<p>Takımlar ve başlama saatiyle tek bir İddaa maçı eşleştirilemedi. Başka maçın oranı gösterilmez.</p>
      :!usable?<p role="status">Son alınan oranlar eskidi; yeni yanıt bekleniyor. Eski fiyatlar gizlendi.</p>
      :<>
        <p>{data.mode==="live"?"Canlı İddaa bülteni":"Maç öncesi İddaa bülteni"} · Son alınma: {new Date(data.fetchedAt!).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit",second:"2-digit"})} TSİ.</p>
        <p>Sayfa açıkken {data.mode==="live"?"15":"30"} saniyede bir kontrol edilir. Bu saat kaynağın fiyatı değiştirdiği anı belirtmez. Oran veya pazar açıklığı İddaa’da değişmiş olabilir.</p>
        {data.partial&&<p role="status">Pazar listesinin bir bölümü alınamadı. Bazı bahislerin oranı eksik olabilir.</p>}
        <p>Etkinlik MBC kısıtı: {data.minimumSelections??"doğrulanamadı"}. Pazarın kendi kısıtı ayrıca okunur; ihtiyaten daha yüksek olan korunur. Ham alan eşleştirmesi resmî teknik belgeyle doğrulanmadı.</p>
        <p><a href="https://www.iddaa.com/yardim/detay/mbs-nedir-en-az-kac-tane-mac-isaretlemek-gerekir-226" target="_blank" rel="noreferrer">Resmî MBS oyun kuralı</a>: kupon, içindeki en yüksek minimum maç sayısını sağlamalıdır. Kaynak durum kodu s=1 kabulü teknik bir ihtiyat kuralıdır; resmî durum enumu doğrulanmış değildir.</p>
        <details>
          <summary>İddaa’dan alınan tüm bahis pazarları ({data.markets.length})</summary>
          <label className="analysis-field">Pazar ara<input type="search" value={query} maxLength={100} placeholder="Örn. korner, kart veya ilk yarı"
            onChange={event=>{setQuery(event.target.value);setLimit(30);}}/></label>
          {rows.slice(0,limit).map(market=><div className="iddaa-market" key={market.key}>
            <h4>{market.label}{market.line?" · "+market.line:""}{market.statusVerified===false?" · Pazar açıklığı doğrulanamadı":""}</h4>
            {market.mbc!==undefined&&<p className="analysis-hint">Pazar MBC: {market.mbc??"geçersiz/bilinmeyen; otomatik kupona alınmaz"}.</p>}
            <div className="iddaa-outcomes">{market.outcomes.map((item,index)=><span key={item.label+index}>{item.label} <b>{formatNumber(item.odd)}</b></span>)}</div>
          </div>)}
          {!rows.length&&<p>Bu aramada listelenen pazar yok.</p>}
          {rows.length>limit&&<button type="button" className="button secondary" onClick={()=>setLimit(value=>value+30)}>Diğer pazarları göster ({rows.length-limit})</button>}
        </details>
        {!data.markets.length&&<p>Kaynak şu anda gösterilebilen bir oran döndürmedi.</p>}
      </>}
    <p>Modelin adil oranı ile bahis şirketinin oranı farklıdır. Listelenmeyen, kapanan veya eşleştirilemeyen bir seçime oran üretilmez. İddaa kart sayımı, modeldeki sarı+kırmızı kart adediyle bire bir aynı olmayabilir.</p>
    <a className="text-link" href={data?.source??iddaaSource} target="_blank" rel="noreferrer">Resmî İddaa bültenini aç</a>
  </section>;
}
