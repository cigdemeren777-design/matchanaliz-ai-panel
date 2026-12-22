"use client";
import {useEffect,useLayoutEffect,useRef,useState} from "react";
import type {Candidate} from "./fixtures";
import {fixtureCompetition,formatKickoff,leagues,fixtureStatus} from "./fixtures";
import {formatNumber,formatProbability} from "./model";
import {loadFeeds} from "./feed-source";
import {generateCoupons,matchRecommendations,recommendationShortlists,turkeyDay} from "./recommendations";
import {nightWindow} from "./night-window";
import type {GeneratedCoupon,GenerationScope} from "./recommendations";
import {RecommendationDetails} from "./recommendation-panel";
import {scanRecommendations,refreshGeneratedCoupon,splitRecommendationAvailability} from "./recommendation-data";
import {exploreCoupons,validateExploratoryCoupon} from "./recommendation-explorer";
import type {ExplorationOptions} from "./recommendation-explorer";
import type {ScannedAnalysis} from "./recommendation-data";
import {nightMatchSearch,manualMatchSearch,generationContextKey,resolveManualMatches,updateManualMatches} from "./manual-coupon-selection";
import {observationAge,oddsFreshness} from "./iddaa-odds";

type Props={hasLegs:boolean;couponStateKey:string;importCoupon:(coupon:GeneratedCoupon)=>void;manualMatches:Candidate[];changeManualMatches:(matches:Candidate[])=>void;mode:"today"|"manual"|"tonight";changeMode:(mode:"today"|"manual"|"tonight")=>void};
type Result={key:string;scope:GenerationScope;coupons:GeneratedCoupon[];analyses:ScannedAnalysis[];generatedAt:number;explorer?:ExplorationOptions;hasMore?:boolean;searchLimited?:boolean};

export function DailyCouponPanel({hasLegs,couponStateKey,importCoupon,manualMatches,changeManualMatches,mode,changeMode}:Props) {
  const [now,setNow]=useState(Date.now),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
  const [result,setResult]=useState<Result|null>(null),[review,setReview]=useState<string|null>(null);
  const [reviewStateKey,setReviewStateKey]=useState<string|null>(null);
  const couponStateRef=useRef(couponStateKey);
  const [query,setQuery]=useState(""),[searching,setSearching]=useState(false),[searchMessage,setSearchMessage]=useState("");
  const [nightQuery,setNightQuery]=useState("");
  const [choices,setChoices]=useState<Candidate[]>([]);
  const [strategy,setStrategy]=useState<"standard"|"explore">("standard"),[minimumOdd,setMinimumOdd]=useState("3"),[maximumOdd,setMaximumOdd]=useState(""),[maxMatches,setMaxMatches]=useState(""),[minimumProbability,setMinimumProbability]=useState("20");
  const job=useRef<AbortController|null>(null),searchJob=useRef<AbortController|null>(null);
  const key=generationContextKey(mode,now,manualMatches)+JSON.stringify([mode==="tonight"?nightQuery.trim():"",strategy,minimumOdd,maximumOdd,maxMatches,minimumProbability]),keyRef=useRef(key);
  const current=result?.key===key?result:null;
  useEffect(()=>{const clock=window.setInterval(()=>setNow(Date.now()),5_000);return()=>{clearInterval(clock);job.current?.abort();searchJob.current?.abort();};},[]);
  useLayoutEffect(()=>{couponStateRef.current=couponStateKey;},[couponStateKey]);
  useLayoutEffect(()=>{
    keyRef.current=key;
    return ()=>{job.current?.abort();searchJob.current?.abort();};
  },[key]);
  const [previousKey,setPreviousKey]=useState(key);
  if(previousKey!==key){
    setPreviousKey(key);setSearching(false);setBusy(false);setResult(null);
    setReview(null);setMessage("");setChoices([]);setSearchMessage("");
  }
  const [previousCoupon,setPreviousCoupon]=useState(couponStateKey);
  if(previousCoupon!==couponStateKey){
    setPreviousCoupon(couponStateKey);setReview(null);setReviewStateKey(null);
  }

  function changeList(matches:Candidate[]) {
    job.current?.abort();setBusy(false);setResult(null);setReview(null);setMessage("");changeManualMatches(matches);
  }

  async function search() {
    searchJob.current?.abort();const abort=new AbortController();searchJob.current=abort;
    setSearching(true);setChoices([]);setSearchMessage("Takım adları bağlı organizasyonlarda aranıyor…");
    try {
      const data=await loadFeeds(new Date(),leagues,true);
      abort.signal.throwIfAborted();
      const candidates=mode==="tonight"?nightMatchSearch(nightQuery,data.feeds,Date.now()):manualMatchSearch(query,data.feeds,Date.now());
      setChoices(candidates);setSearchMessage((candidates.length?"Tarih ve organizasyonu kontrol edip istediğin maçı açıkça seç.":mode==="tonight"?"Seçili gece aralığında bu adla henüz başlamamış eşleşme bulunamadı.":"Henüz başlamamış eşleşme bulunamadı. Takım adını farklı yazabilir veya analiz bölümünden ekleyebilirsin.")+` ${data.missing.length+data.partial.length} organizasyonda kaynak eksik veya kısmi; bu sonuç tüm maçların yokluğu anlamına gelmez.`);
    } catch {if(!abort.signal.aborted)setSearchMessage("Maç araması tamamlanamadı. Yeniden dene.");}
    finally {if(searchJob.current===abort)setSearching(false);}
  }

  async function generate(offset=0) {
    job.current?.abort();const abort=new AbortController();job.current=abort;
    setBusy(true);setResult(null);setReview(null);setMessage("Fikstür ve geçmiş maç kayıtları yenileniyor…");
    const started=Date.now(),targetKey=key;
    const scope:GenerationScope=mode==="manual"?{mode:"manual",fixtureIds:manualMatches.map(row=>row.fixture.id)}:{mode};
    try {
      if(mode==="tonight"&&nightQuery.trim()&&nightQuery.trim().length<2)throw new Error("Gece araması için en az iki harf gir veya tüm geceyi taramak için alanı temizle.");
      const numeric=(text:string)=>Number(text.replace(",","."));
      const explorer:ExplorationOptions|undefined=strategy==="explore"?{minimumOdds:numeric(minimumOdd),maximumOdds:maximumOdd.trim()?numeric(maximumOdd):null,maxMatches:maxMatches.trim()?numeric(maxMatches):null,minimumLegProbability:numeric(minimumProbability)/100,minimumCouponProbability:0,limit:10,offset}:undefined;
      if(explorer&&(!Number.isFinite(explorer.minimumOdds)||explorer.minimumOdds<=1||explorer.maximumOdds!=null&&(!Number.isFinite(explorer.maximumOdds)||explorer.maximumOdds<explorer.minimumOdds)||explorer.maxMatches!=null&&(!Number.isSafeInteger(explorer.maxMatches)||explorer.maxMatches<1)||!Number.isFinite(explorer.minimumLegProbability)||explorer.minimumLegProbability!<=0||explorer.minimumLegProbability!>=1))throw new Error("Serbest üretim için geçerli oran, maç sayısı ve %0–100 arasında tercih olasılığı gir.");
      const selectedLeagues=mode==="manual"?[...new Map(manualMatches.map(row=>[row.feed.league.id,row.feed.league])).values()]:leagues;
      const data=await loadFeeds(new Date(started),selectedLeagues,true);
      abort.signal.throwIfAborted();
      let candidates:Candidate[],missing:Candidate[]=[];
      if(mode==="manual")({found:candidates,missing}=resolveManualMatches(manualMatches,data.feeds));
      else if(mode==="tonight"){
        candidates=nightMatchSearch(nightQuery,data.feeds,started);
        if(nightQuery.trim())scope.fixtureIds=candidates.map(row=>row.fixture.id);
      }else candidates=[...new Map(data.feeds.flatMap(feed=>feed.fixtures.flatMap(fixture=>
        fixtureStatus(fixture,started)==="upcoming"&&turkeyDay(Date.parse(fixture.kickoff))===turkeyDay(started)?[[fixture.id,{fixture,feed}] as const]:[]))).values()];
      const scan=await scanRecommendations(candidates,scope,abort.signal,(finished,total)=>{
        if(!abort.signal.aborted)setMessage(`${finished}/${total} maç analiz edildi; açık pazarlar ve oranlar kontrol ediliyor.`);
      });
      const time=Date.now();
      if(mode==="today"&&turkeyDay(time)!==turkeyDay(started))throw new Error("Türkiye günü değişti; bugünün maçlarını yeniden tara.");
      if(mode==="tonight"&&nightWindow(time)?.day!==nightWindow(started)?.day)throw new Error("Gece aralığı değişti; gece maçlarını yeniden tara.");
      const explored=explorer?await exploreCoupons(scan.choices,time,explorer,abort.signal,scope):null;
      const coupons=explored?.coupons??await generateCoupons(scan.choices,time,abort.signal,scope);
      abort.signal.throwIfAborted();
      if(keyRef.current!==targetKey)return;
      const analyses=[...scan.analyses,...missing.map(candidate=>({candidate,forecast:null,recommendations:[],reason:"Seçilen maç aynı tarih ve organizasyonla güncel kaynakta doğrulanamadı; eski kayıt kullanılmadı."}))];
      setNow(Date.now());setResult({key:targetKey,scope,coupons,analyses,generatedAt:Date.now(),explorer,hasMore:explored?.hasMore,searchLimited:explored?.searchLimited});
      setMessage(`${analyses.length} maç kontrol edildi, ${scan.priced} maçta uygun eşleşmiş oran alındı. ${data.missing.length+data.partial.length} organizasyonda kaynak eksik. ${coupons.length?`${coupons.length} farklı kupon bulundu.`:"Risk ve oran koşullarını sağlayan kupon bulunamadı. Zayıf tercih veya liste dışı maç eklenmedi."}`);
    } catch(error) {if(!abort.signal.aborted)setMessage(error instanceof Error?error.message:"Kuponlar oluşturulamadı. Yeniden dene.");}
    finally {if(job.current===abort)setBusy(false);}
  }

  async function transfer(coupon:GeneratedCoupon) {
    if(!current)return;
    if(hasLegs&&(review!==coupon.key||reviewStateKey!==couponStateKey)){setReview(coupon.key);setReviewStateKey(couponStateKey);return;}
    const targetCouponState=couponStateKey;
    const targetKey=key;job.current?.abort();const abort=new AbortController();job.current=abort;setBusy(true);
    setMessage("Aktarımdan önce maç verileri, oranlar ve risk koşulları yeniden doğrulanıyor…");
    try {
      const verified=await refreshGeneratedCoupon(coupon,abort.signal,current.scope,current.explorer?{validate:(rows,time,scope)=>validateExploratoryCoupon(rows,time,scope,current.explorer!)}:{});
      abort.signal.throwIfAborted();if(keyRef.current!==targetKey)return;
      if(couponStateRef.current!==targetCouponState)throw new Error("Doğrulama sırasında mevcut kupon değişti. Yeni seçimlerin korunması için aktarım yapılmadı; yeniden kontrol ederek aktar.");
      importCoupon(verified);setReview(null);setReviewStateKey(null);
      setMessage(`Kupon güncel oranlarla aktarıldı · toplam ${formatNumber(verified.odd,2)}. Kupon incelemesinden hesaplayabilirsin.`);
      setResult(prior=>prior?.key===key?{...prior,coupons:prior.coupons.map(item=>item.key===verified.key?verified:item)}:prior);
    } catch(error){if(!abort.signal.aborted)setMessage(error instanceof Error?error.message:"Kupon aktarılamadı.");}
    finally {if(job.current===abort)setBusy(false);}
  }

  const availability=splitRecommendationAvailability(current?.analyses??[],now);
  const shortlists=recommendationShortlists(availability.sportsbook);
  const eventFor=(id:string)=>current?.analyses.find(item=>item.candidate.fixture.id===id)?.bookmakerEvent;
  return <section className="panel daily-coupons" id="coupon-generator" aria-label="Otomatik ve manuel kupon üretimi">
    <h2>Kupon üretimi</h2>
    <div className="coupon-setup">
      <fieldset className="coupon-choice-group"><legend>1. Maç kaynağı</legend>
        <div className="coupon-choice-grid" role="group" aria-label="Kupon üretim modu">
          <button type="button" className="coupon-choice" aria-pressed={mode==="today"} onClick={()=>changeMode("today")}><strong>Bugünün maçları</strong><small>Otomatik listeden seç</small><span className="choice-check" aria-hidden="true">{mode==="today"?"✓":""}</span></button>
          <button type="button" className="coupon-choice" aria-pressed={mode==="tonight"} onClick={()=>changeMode("tonight")}><strong>Gece maçları</strong><small>00.00–06.00 TSİ</small><span className="choice-check" aria-hidden="true">{mode==="tonight"?"✓":""}</span></button>
          <button type="button" className="coupon-choice" style={{gridColumn:"1 / -1"}} aria-pressed={mode==="manual"} onClick={()=>changeMode("manual")}><strong>Benim maçlarım ({manualMatches.length})</strong><small>Eklediğim maçları kullan</small><span className="choice-check" aria-hidden="true">{mode==="manual"?"✓":""}</span></button>
        </div>
      </fieldset>
      <fieldset className="coupon-choice-group"><legend>2. Kupon türü</legend>
        <div className="coupon-choice-grid" role="group" aria-label="Kupon risk modu">
          <button type="button" className="coupon-choice" aria-pressed={strategy==="standard"} onClick={()=>setStrategy("standard")}><strong>Düşük oran</strong><small>Mevcut 2,00–3,00 aralığı</small><span className="choice-check" aria-hidden="true">{strategy==="standard"?"✓":""}</span></button>
          <button type="button" className="coupon-choice" aria-pressed={strategy==="explore"} onClick={()=>setStrategy("explore")}><strong>Serbest oran</strong><small>Aralığı kendim belirle</small><span className="choice-check" aria-hidden="true">{strategy==="explore"?"✓":""}</span></button>
        </div>
      </fieldset>
    </div>
    {mode==="tonight"&&<div className="manual-match-picker">
      <form className="analysis-buttons" onSubmit={event=>{event.preventDefault();void search();}}>
        <label className="analysis-field">Gece maçı ara<input type="search" value={nightQuery} maxLength={120} placeholder="Örn. Meksika veya Meksika – Jamaika" onChange={event=>setNightQuery(event.target.value)}/></label>
        <button type="submit" className="button secondary" disabled={searching||busy||nightQuery.trim().length<2}>{searching?"Aranıyor…":"Gece maçlarını ara"}</button>
      </form>
      <p className="analysis-hint">Boş bırakırsan tüm gece maçları, ad yazarsan yalnız eşleşen gece maçları analiz edilir. Listeden seçerek iki takımı ve tarihi kesinleştirebilirsin.</p>
      {searchMessage&&<p role="status">{searchMessage}</p>}
      {choices.map(candidate=><div className="manual-match-row" key={candidate.fixture.id}><span><b>{candidate.fixture.home} – {candidate.fixture.away}</b><br/>{formatKickoff(candidate.fixture.kickoff)} TSİ · {fixtureCompetition(candidate)}</span><button type="button" className="button secondary" disabled={busy||fixtureStatus(candidate.fixture,now)!=="upcoming"} onClick={()=>setNightQuery(`${candidate.fixture.home} – ${candidate.fixture.away} ${new Date(Date.parse(candidate.fixture.kickoff)+3*3_600_000).toISOString().slice(0,10)}`)}>Bu maçı kullan</button></div>)}
    </div>}
    {strategy==="standard"?<><p>Mevcut mod: en fazla 3 maç · Bir maçtan tek tercih · Toplam İddaa oranı 2,00–3,00.</p><p className="analysis-hint">Tercih başına en az %60, kupon için en az %40 model olasılığı aranır. Bunlar seçim sınırlarıdır, başarı garantisi değildir.</p></>:<><p>Serbest modda üç maç ve 3,00 toplam oran sınırı yok. Boş üst sınırlar uygun maç/fiyat kapsamınca belirlenir. Daha fazla maç ortak gerçekleşme ihtimalini azaltabilir.</p><div className="series-fields"><label>En düşük toplam oran<input inputMode="decimal" value={minimumOdd} onChange={e=>setMinimumOdd(e.target.value)}/></label><label>En yüksek toplam oran (boş: sınır yok)<input inputMode="decimal" value={maximumOdd} onChange={e=>setMaximumOdd(e.target.value)}/></label><label>En fazla maç (boş: tüm uygun maçlar)<input inputMode="numeric" value={maxMatches} onChange={e=>setMaxMatches(e.target.value)}/></label><label>Tercih başına en az model yüzdesi<input inputMode="decimal" value={minimumProbability} onChange={e=>setMinimumProbability(e.target.value)}/></label></div><p className="analysis-hint">Yalnız gerçek güncel oranla eşleşen tercihler kullanılır. Bütün kombinasyonlar yerine sınırlı aday araması yapılır; sonuçlar kesin en iyi veya kârlı kuponlar olarak sunulmaz. Sonuçları onarlı sayfalayabilirsin.</p></>}
    <p className="analysis-hint">Her iki modda takım başına beş geçmiş maç, açık pazar ve kaynak maç sayısı kısıtı kontrol edilir. MBS bilinmiyorsa veya sağlanmıyorsa otomatik kupon üretilmez.</p>
    <p className="analysis-hint">Tam pazar fiyatları alınmışsa model-piyasa ayrışması 20 yüzde puan veya daha büyük olan tercihler otomatik kupondan çıkarılır. Bu ihtiyat filtresi model yüzdesini değiştirmez ve kalibrasyon kanıtı değildir; eksik pazarda karşılaştırma yapılamaz.</p>
    {mode!=="manual"?<p>{mode==="tonight"?`${nightWindow(now)?.day??""} · 00.00–06.00 TSİ aralığındaki henüz başlamamış maçlar taranır. Saat 06.00'dan önce mevcut gece, daha sonra sıradaki gece kullanılır.`:"Türkiye saatine göre bugünün henüz başlamamış maçları taranır."} Bahis yoğunluğu verisi bağlı değil; “en çok oynanan” sıralaması yapılmaz.</p>:<div className="manual-match-picker">
      <p>Yalnız seçtiğin maçlar kullanılır. İleri tarihli maçlar desteklenir; kaynakta fikstür, geçmiş veri ve güncel oran bulunması gerekir. Analiz bölümündeki “Kupon üretimine ekle” düğmesini de kullanabilirsin. Bu mod temel modeli kullanır; elle girilen kadro senaryoları aktarılmaz.</p>
      <form onSubmit={event=>{event.preventDefault();void search();}} className="analysis-buttons">
        <label className="analysis-field">Takım veya maç ara<input type="search" value={query} maxLength={120} placeholder="Örn. Arsenal – Chelsea" onChange={event=>{searchJob.current?.abort();setSearching(false);setChoices([]);setSearchMessage("");setQuery(event.target.value);}}/></label>
        <button type="submit" className="button secondary" disabled={searching||busy||query.trim().length<2}>{searching?"Aranıyor…":"Maçları ara"}</button>
      </form>
      {searchMessage&&<p role="status">{searchMessage}</p>}
      <div className="manual-match-choices">{choices.map(candidate=><article className="manual-match-row" key={candidate.fixture.id}>
        <span><b>{candidate.fixture.home} – {candidate.fixture.away}</b><br/>{formatKickoff(candidate.fixture.kickoff)} TSİ · {fixtureCompetition(candidate)}</span>
        <button type="button" className="button secondary" disabled={busy||fixtureStatus(candidate.fixture,now)!=="upcoming"||manualMatches.some(row=>row.fixture.id===candidate.fixture.id)} onClick={()=>changeList(updateManualMatches(manualMatches,{type:"add",candidate}))}>{manualMatches.some(row=>row.fixture.id===candidate.fixture.id)?"Listede":"Bu maçı seç"}</button>
      </article>)}</div>
      <h3>Seçtiğin maçlar</h3>
      {!manualMatches.length&&<p>Henüz maç seçilmedi.</p>}
      {manualMatches.map(candidate=><div className="manual-match-row" key={candidate.fixture.id}><span><b>{candidate.fixture.home} – {candidate.fixture.away}</b><br/>{formatKickoff(candidate.fixture.kickoff)} TSİ · {fixtureCompetition(candidate)}</span>
        <button type="button" className="button secondary" onClick={()=>changeList(updateManualMatches(manualMatches,{type:"remove",id:candidate.fixture.id}))}>Kaldır</button>
      </div>)}
      {!!manualMatches.length&&<button type="button" className="button secondary" onClick={()=>changeList([])}>Listeyi temizle</button>}
    </div>}

    <div className="analysis-buttons"><button type="button" className="button primary" disabled={busy||mode==="manual"&&!manualMatches.length} onClick={()=>void generate()}>{busy?"Kontrol ediliyor…":mode==="manual"?"Seçtiğim maçlardan kupon oluştur":mode==="tonight"?"Gece maçlarından kupon oluştur":"Bugünün kuponlarını oluştur"}</button>
    {busy&&<button type="button" className="button secondary" onClick={()=>{job.current?.abort();setBusy(false);setMessage("İşlem durduruldu.");}}>Durdur</button>}</div>
    {message&&<p role="status">{message}</p>}
    {current&&<>
      <p className="analysis-hint">Analiz anı: {formatKickoff(new Date(current.generatedAt).toISOString())} TSİ. Liste veya kaynak değiştiğinde yeniden oluştur; aktarımda tüm kayıtlar yeniden kontrol edilir.</p>
      <div className="recommendation-grid">{(["under","over"] as const).map(direction=><div key={direction}>
        <h3>{direction==="under"?"İddaa oranıyla eşleşen alt maçları":"İddaa oranıyla eşleşen üst maçları"}</h3>
        <p>{direction==="under"?"2,5 Alt: maçta en fazla 2 gol.":"2,5 Üst: maçta en az 3 gol; tam olarak 3 gol değildir."} En az %60 model olasılığı aranır. Bu liste tek başına kupon değildir.</p>
        {shortlists[direction].map(row=><article className="recommendation-card" key={row.forecast.fixture.id}><RecommendationDetails row={row} showMatch now={now} bookmakerEvent={eventFor(row.forecast.fixture.id)}/></article>)}
        {!shortlists[direction].length&&<p>Bu yönde güncel İddaa fiyatı ve yeterli model desteği birlikte doğrulanamadı. Oransız maçlar bu listeye eklenmedi.</p>}
      </div>)}</div>
      <h3>Koşulları sağlayan kuponlar</h3>
      {!current.coupons.length&&<p>Şu anda doğrulanmış oranlar ve risk sınırlarıyla uygun kupon yok. Aşağıdaki analiz alternatifleri kupon değildir.</p>}
      {current.coupons.map((coupon,index)=>{
        const fresh=coupon.selections.every(row=>{const age=observationAge(row.observedAt,now,row.quoteClock);return age!==null&&age<=oddsFreshness&&now<Date.parse(row.forecast.fixture.kickoff);});
        return <article key={coupon.key} className="generated-coupon">
          <h3>Kupon {(current.explorer?.offset??0)+index+1} · {coupon.selections.length} maç</h3>
          <p>Model olasılığı <b>{formatProbability(coupon.p)}</b> · Toplam İddaa oranı <b>{fresh?formatNumber(coupon.odd,2):"Yeniden doğrulama gerekli"}</b></p>
          {coupon.selections.map(row=><div className="recommendation-card" key={row.forecast.fixture.id}><RecommendationDetails row={row} showMatch now={now} bookmakerEvent={eventFor(row.forecast.fixture.id)}/></div>)}
          {review===coupon.key&&<p role="status">Mevcut kuponundaki seçimler bu kuponla değiştirilecek.</p>}
          <button type="button" className="button secondary" disabled={busy} onClick={()=>void transfer(coupon)}>{review===coupon.key?"Mevcut kuponun yerine doğrulayıp aktar":"Oranları doğrula ve kupona aktar"}</button>
          {review===coupon.key&&<button type="button" className="button secondary" onClick={()=>setReview(null)}>Vazgeç</button>}
        </article>;
      })}
      {current.explorer&&<><p className="analysis-hint">Serbest aday araması {current.searchLimited?"işlem bütçesi içinde daraltılarak tamamlandı":"tamamlandı"}. Tüm olası kombinasyonların tarandığı iddia edilmez. Sayfa değişiminde güncel oranlar tekrar alınır; sıralama değişebilir.</p><div className="analysis-buttons">{(current.explorer.offset??0)>0&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void generate(Math.max(0,(current.explorer!.offset??0)-10))}>Önceki kuponlar</button>}{current.hasMore&&<button type="button" className="button secondary" disabled={busy} onClick={()=>void generate((current.explorer!.offset??0)+10)}>Oranları yenile ve sonraki kuponları üret</button>}</div></>}
      {availability.analysisOnly.length>0&&<p className="analysis-warning">{new Set(availability.analysisOnly.map(row=>row.forecast.fixture.id)).size} maçın bazı tercihleri yalnız istatistik analizidir: İddaa eşleşmesi veya ilgili güncel fiyat doğrulanmadı. Bunlar aşağıdaki inceleme alanında kalır; İddaa&apos;da mevcut kupon tercihi olarak listelenmez.</p>}
      <details className="analysis-scope" open={mode==="manual"}><summary>İncelenen maçlar · Analiz alternatifleri ve dışarıda kalma nedenleri</summary>
        {current.analyses.map(item=>{
          const used=current.coupons.some(coupon=>coupon.selections.some(row=>row.forecast.fixture.id===item.candidate.fixture.id));
          return <article className="generated-coupon" key={item.candidate.fixture.id}>
            <h4>{item.candidate.fixture.home} – {item.candidate.fixture.away}</h4><p>{formatKickoff(item.candidate.fixture.kickoff)} TSİ · {fixtureCompetition(item.candidate)}</p>
            <p>{used?"En az bir kuponda kullanıldı.":"Gösterilen kuponlara alınmadı: fiyat, risk koşulları veya aday sıralaması nedeniyle."}</p>
            {!item.bookmakerEvent&&<p className="analysis-warning">İddaa&apos;da maç eşleşmesi doğrulanmadı · Yalnız istatistik analizi. Bu adla uygulamada maç bulabileceğin garanti edilmez.</p>}
            {item.reason&&<p role="status">{item.reason}</p>}
            {item.unavailable?.map((text,i)=><p className="analysis-hint" key={i}>{text}</p>)}
            <p>Oran ve kupon eşiğinden bağımsız en fazla üç analiz alternatifi:</p>
            <div className="recommendation-grid">{matchRecommendations(item.recommendations).map(row=><article className="recommendation-card" key={row.market}><RecommendationDetails row={row} now={now} bookmakerEvent={item.bookmakerEvent}/></article>)}</div>
            {!item.recommendations.length&&<p>Veri yetersiz olduğundan alternatif üretilmedi.</p>}
          </article>;
        })}
      </details>
    </>}
    <p className="analysis-hint">Sıralama model olasılığına göredir; farklı maçlar bağımsız kabul edilir. Kuponlar ortak maç içerebilir. Kart ve oyuncu şut bahisleri, ödeme kuralı ve güncel oran eşleştirmesi doğrulanmadan otomatik kupona alınmaz. Yüksek olasılık kazanç garantisi değildir.</p>
    <p className="analysis-hint">Etkinlik ve pazarın mbc alanları ayrı okunur; ihtiyaten en yüksek bilinen kısıt kullanılır. MBS oyun kuralı resmî yardımda doğrulandı, ham alan eşleştirmesi resmî teknik belgede doğrulanmadı. Fiyat için odd alanı korunur; wodd&apos;un anlamı doğrulanmadan fiyat değiştirilmez.</p>
  </section>;
}
