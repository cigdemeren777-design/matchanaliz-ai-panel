"use client";

import {useMemo,useRef,useState} from "react";
import {FileImage, Plus, X} from "lucide-react";
import {LinkOut, PanelTitle} from "../reporting";
import {couponSelectionImpact,decimalOdds,readCouponSelections,hasUnsupportedCornerCombination} from "./coupon";
import type {Leg, couponEstimate} from "./coupon";
import {formatNumber, formatProbability, isMarket} from "./model";
import {rulesUrl} from "./score-markets";
import {AutomaticCouponTracking} from "./tracked-coupons";
import {canTrackFixture,isTrackableMarket,trackingThreshold} from "./tracking";
import type {Forecast} from "./model";
import {IddaaOddsProvider,IddaaQuote,IddaaMarketOptions} from "./iddaa-odds-panel";
import {couponSelectionAvailable,couponSelectionLabel,parseCornerMarket} from "./coupon-markets";

type Props = {
  forecasts: Forecast[];
  legs: Leg[];
  changeLegs: (legs: Leg[]) => void;
  odds: string;
  changeOdds: (value: string) => void;
  estimate: ReturnType<typeof couponEstimate>;
  calculated: boolean;
  trackingAllowed: boolean;
  calculate: () => void;
  findMatches: (text: string) => Promise<string>;
};

export function CouponPanel({forecasts, legs, changeLegs, odds, changeOdds, estimate, calculated, trackingAllowed, calculate, findMatches}: Props) {
  const [text,setText] = useState("");
  const [message,setMessage] = useState("");
  const [reading,setReading] = useState(false);
  const [finding,setFinding] = useState(false);
  const [progress,setProgress] = useState<number|null>(null);
  const [needsReview,setNeedsReview] = useState(false);
  const [compareSelections,setCompareSelections] = useState(false);
  const impact = useMemo(()=>compareSelections&&calculated&&estimate
    ? couponSelectionImpact(legs,forecasts,estimate) : [],[compareSelections,calculated,estimate,legs,forecasts]);
  const textRevision=useRef(0),imageRevision=useRef(0);
  const trackable=calculated&&estimate&&estimate.p>0&&trackingAllowed&&estimate.matches.length<=3&&estimate.matches.reduce((n,m)=>n+m.marketIds.length,0)<=4&&estimate.matches.every(({forecast,marketIds})=>
    forecast.status==="upcoming"&&forecast.basis!=="national"&&canTrackFixture(forecast.feed.league,forecast.fixture)&&marketIds.every(isTrackableMarket));
  const manualTracking=!!(trackable&&estimate.p<trackingThreshold);
  const trackingPayload=trackable?JSON.stringify({...(manualTracking?{manual:true}:{}),matches:estimate.matches.map(({forecast,marketIds})=>({
    leagueId:forecast.feed.league.id,season:forecast.feed.season,fixtureId:forecast.fixture.id,markets:marketIds,
  }))}):"";
  const oddsValue = decimalOdds(odds);
  const invalidOdds = Boolean(odds.trim() && !oddsValue);
  const update = (index: number, data: Partial<Leg>) =>
    changeLegs(legs.map((leg,i) => i===index ? {...leg,...data} : leg));
  const add = () => changeLegs([...legs,{fixtureId:forecasts.length===1?forecasts[0].fixture.id:"",market:""}]);

  async function readImage(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 10*1024*1024) {
      setMessage("10 MB veya daha küçük bir ekran görüntüsü seç.");
      return;
    }
    const sequence=++imageRevision.current,revision=textRevision.current;
    setReading(true);
    setProgress(null);
    setMessage("");
    try {
      const {readCouponImage} = await import("./ocr");
      const raw = await readCouponImage(file,value=>{if(sequence===imageRevision.current)setProgress(value);});
      if(sequence!==imageRevision.current)return;
      if(revision!==textRevision.current){
        setMessage("Görsel okunurken kupon metni değişti. Yazdıkların korundu; görüntüden okunan metin üzerine yazılmadı. İstersen görseli yeniden seç.");
        return;
      }
      if (raw.length < 3) throw new Error("Metin okunamadı");
      textRevision.current++;
      setText(raw.slice(0,4_000));
      setNeedsReview(true);
      setMessage(raw.length>4_000?"Görsel metni 4.000 karakteri aştı; yalnız ilk bölüm gösterildi. Kuponun tamamı aktarılmış sayılmaz; kalan seçimleri elle kontrol et.":"Görsel okundu. Maç adlarını ve seçimleri kontrol et, ardından metni eşleştir.");
    } catch {
      if(sequence===imageRevision.current)setMessage("Görsel okunamadı. Daha net bir ekran görüntüsü seçebilir veya kupon metnini girebilirsin.");
    } finally {
      if(sequence===imageRevision.current)setReading(false);
    }
  }

  function applyText() {
    const result = readCouponSelections(text,forecasts);
    if (result.unsupported || result.extra) {
      setMessage(result.unsupported
        ? "Kuponda eşleştirilemeyen bir pazar var. Tüm seçimleri kontrol edip metni düzelt veya pazarları elle seç."
        : "Kuponda dörtten fazla seçim var. Analiz etmek istediğin en fazla dört seçimi elle ekle.");
      return;
    }
    if (!result.legs.length) {
      setMessage("Desteklenen seçim bulunamadı. Örneğin MS 1, X2, 2,5 Üst veya KG Var yazabilir ya da aşağıdan seçebilirsin.");
      return;
    }
    changeLegs(result.legs);
    if (result.total) changeOdds(result.total);
    setNeedsReview(false);
    setMessage("Okunan seçimler aşağıda. Hesaplamadan önce maçları ve kupondaki tüm seçimleri kontrol et.");
  }

  return <section className="panel match-coupon" id="coupon-analysis">
    <PanelTitle title="Kupon incelemesi" description="Ekran görüntüsü yükle, kuponu yapıştır veya seçimleri elle ekle."/>
    <div className="coupon-import">
      <div className="coupon-upload">
        <FileImage size={22} aria-hidden="true"/>
        <div><strong>Görselden metin oku</strong><p>Görsel bu tarayıcıda işlenir.</p></div>
        <label className="button secondary">
          <input className="sr-only" type="file" accept="image/*" aria-label="Kupon ekran görüntüsü" disabled={reading}
            onChange={event => {const file=event.currentTarget.files?.[0];event.currentTarget.value="";void readImage(file);}}/>
          Görsel seç
        </label>
      </div>
      {reading&&<p role="status" className="analysis-hint">{progress===null?"Görsel okuma motoru hazırlanıyor…":`Görsel okunuyor · %${progress}`}</p>}
      <label className="analysis-field">Kupon metni
        <textarea aria-label="Kupon metni" rows={4} maxLength={4000} placeholder={"Takım A – Takım B\nMS 1\nToplam oran 1,85"} value={text}
          onChange={event => {textRevision.current++;setText(event.target.value);setNeedsReview(true);}}/>
      </label>
      <div className="analysis-buttons">
        <button className="button secondary" type="button" disabled={!text.trim()||finding||reading}
          onClick={async()=>{setFinding(true);try{setMessage(await findMatches(text));}finally{setFinding(false);}}}>
          {finding?"Maçlar aranıyor…":"Metindeki maçları bul"}
        </button>
        <button className="button secondary" type="button" disabled={!text.trim()||!forecasts.length||reading} onClick={applyText}>Seçimleri eşleştir</button>
      </div>
      {message&&<p className="analysis-hint" role="status">{message}</p>}
    </div>
    <details className="analysis-scope">
      <summary>İddaa futbol pazarları ve veri kapsamı</summary>
      <p>Seçim listesi skor modeliyle hesaplanabilen pazarları ve yeterli ayrı takım verisi varsa korner alt/üst seçeneklerini gösterir. Gol hızı her yarının kendi içinde sabit varsayılır. Canlı maçta devre skoru eksikse bazı yarı seçimleri kullanılamaz.</p>
      <p>Bir maçtan tek korner tercihi hesaplanabilir. Aynı maçta gol+korner veya birden fazla korner tercihi için doğrulanmış ortak model bulunmadığından bu kombinasyonların yüzdesi hesaplanmaz. Kart, oyuncu şutu, penaltı ve diğer desteklenmeyen pazarlar otomatik kupona eklenmez.</p>
      <p>Hangi pazarın o anda açık olduğunu ve güncel oranı bültenden kontrol et. <LinkOut href={rulesUrl}>İddaa oyun kuralları</LinkOut></p>
    </details>
    <div className="coupon-legs">
      {legs.map((leg,i) => {
        const forecast=forecasts.find(item=>item.fixture.id===leg.fixtureId);
        const row=<div className="coupon-leg" key={i}>
        <label className="analysis-field">Maç {i+1}
          <select aria-label={`Seçim ${i+1} maçı`} value={forecasts.some(item=>item.fixture.id===leg.fixtureId)?leg.fixtureId:""}
            onChange={event=>update(i,{fixtureId:event.target.value,market:""})}>
            <option value="">Maçı seç</option>
            {forecasts.map(({fixture})=><option key={fixture.id} value={fixture.id}>{fixture.home} – {fixture.away}</option>)}
          </select>
        </label>
        <label className="analysis-field">Pazar
          <select aria-label={`Seçim ${i+1} pazarı`} value={leg.market}
            onChange={event=>update(i,{market:isMarket(event.target.value)||parseCornerMarket(event.target.value)?event.target.value:""})}>
            <option value="">Seçim yap</option>
            <IddaaMarketOptions forecast={forecast}/>
          </select>
        </label>
        <button className="icon-button remove-leg" type="button" aria-label={`Seçim ${i+1} kaldır`} onClick={()=>changeLegs(legs.filter((_,index)=>index!==i))}><X size={16}/></button>
        {forecast&&leg.market&&<IddaaQuote marketId={leg.market}/>}
      </div>;
      return forecast?<IddaaOddsProvider key={i} candidate={forecast}>{row}</IddaaOddsProvider>:row;
      })}
      <div className="coupon-tools">
        <button type="button" className="button secondary" disabled={!forecasts.length} onClick={add}><Plus size={15}/> Seçim ekle</button>
        <label className="analysis-field odds-field">Toplam oran <span>(isteğe bağlı)</span>
          <input inputMode="decimal" placeholder="1,85" value={odds} maxLength={30} onChange={event=>changeOdds(event.target.value)} aria-invalid={invalidOdds}/>
        </label>
        <button className="button primary" type="button" disabled={!estimate||invalidOdds||reading} onClick={calculate}>Kuponu hesapla</button>
      </div>
      {legs.some(leg=>forecasts.some(forecast=>forecast.fixture.id===leg.fixtureId&&leg.market&&!couponSelectionAvailable(forecast,leg.market)))&&
        <p className="analysis-hint" role="status">Seçili pazarlardan biri bu maç durumunda hesaplanamıyor.</p>}
      {hasUnsupportedCornerCombination(legs)&&<p className="analysis-hint" role="status">Aynı maçta korner ile başka bir seçimin ortak olasılığı doğrulanmadı. Bu maç için tek bir tercih bırak; bağımsızmış gibi çarpılmayacak.</p>}
      {!forecasts.length&&<p className="analysis-hint">Kuponu hesaplamak için en az bir maçın model sonucu gerekli.</p>}
      {invalidOdds&&<p className="analysis-hint" role="status">1’den büyük, geçerli bir ondalık oran gir.</p>}
      {needsReview&&<p className="analysis-hint">Bu metin henüz seçimlere aktarılmadı. “Kuponu hesapla” düğmesi aşağıdaki seçimleri kullanır.</p>}
    </div>
    {calculated&&estimate&&<div className="coupon-result" aria-live="polite">
      <div><small>Kuponun model olasılığı</small><strong>{estimate.underflow?"Sayısal sınırın altında":formatProbability(estimate.p)}</strong></div>
      {!estimate.underflow&&<p>En az bir seçimin tutmama olasılığı <b>{formatProbability(1-estimate.p)}</b>.</p>}
      {estimate.underflow&&<p>Her maç grubu pozitif olasılığa sahip; çarpım sayısal gösterimin altına indi. Bu, kuponun imkânsız olduğu veya olasılığın tam %0 olduğu anlamına gelmez.</p>}
      <ul>{estimate.matches.map(({forecast,marketIds,p})=><li key={forecast.fixture.id}>
        <b>{forecast.fixture.home} – {forecast.fixture.away}</b> · {marketIds.map(couponSelectionLabel).join(" + ")} · {formatProbability(p)}
      </li>)}</ul>
      {estimate.matches.reduce((total,match)=>total+match.marketIds.length,0)>1&&
        <details onToggle={event=>setCompareSelections(event.currentTarget.open)}>
          <summary>Bir seçimi çıkarırsam ne olur?</summary>
          <p>Her satır, yalnız o seçim çıkarıldığında kalan kuponun model olasılığını gösterir.</p>
          <div className="scroll-table">
            <table className="goal-table">
              <thead><tr><th scope="col">Çıkarılan seçim</th><th scope="col">Kalan kupon</th></tr></thead>
              <tbody>{impact.map(({forecast,market,without})=><tr key={JSON.stringify([forecast.fixture.id,market])}>
                <th scope="row">{couponSelectionLabel(market)}<br/><small>{forecast.fixture.home} – {forecast.fixture.away}</small></th>
                <td>{!without?"Hesaplanamadı":without.underflow?"Sayısal sınırın altında":formatProbability(without.p)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>}
      {estimate.p>0&&!trackable&&<p className="analysis-hint">Sonuç takibi, maç öncesi temel modelle hesaplanan skor ve gol pazarlarında en fazla 3 maç ve 4 seçimi kapsar.</p>}
      {trackingPayload&&<AutomaticCouponTracking key={trackingPayload} payload={trackingPayload} manual={manualTracking}/>}
      {oddsValue&&<p>Başabaş eşiği <b>{formatProbability(1/oddsValue)}</b> · Model ile eşik arası <b>{formatNumber((estimate.p-1/oddsValue)*100,1)} yüzde puan</b>.</p>}
      <p className="analysis-hint">
        {estimate.matches.length>1?"Farklı maçlar bağımsız kabul edildi. ":""}
        {estimate.matches.some(item=>item.marketIds.length>1)?"Aynı maçtaki seçimler birlikte hesaplandı. ":""}
        {estimate.matches.some(item=>item.forecast.status==="archive")?"Geçmiş maçlar için bu, geriye dönük model hesabıdır. ":""}
        {estimate.matches.some(item=>item.forecast.live)? "Canlı olasılık, gösterilen skor ve dakikaya bağlıdır. ":""}
        Olasılıklar araştırma ve sanal takip içindir.
      </p>
    </div>}
  </section>;
}
