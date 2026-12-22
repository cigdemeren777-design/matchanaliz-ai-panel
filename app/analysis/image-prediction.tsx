"use client";

import {useEffect, useRef, useState} from "react";
import {FileImage} from "lucide-react";
import {LinkOut} from "../reporting";
import {loadFeeds} from "./feed-source";
import {fixtureStatus, fixtureStatusLabels, formatKickoff} from "./fixtures";
import {findImageMatches, interpretImage, maxImageSelections} from "./image-analysis";
import {eventProbability, formatNumber, formatProbability, marketLabel} from "./model";
import {formLine} from "./questions";

type Scan = {phase:"idle"} | {phase:"sources"} | {phase:"reading";progress:number|null} | {phase:"error";message:string} | {
  phase:"ready";text:string;cutOff:boolean;checkedAt:number;matches:ReturnType<typeof findImageMatches>;
  sources:Awaited<ReturnType<typeof loadFeeds>>;
};
const maxImageText = 4000;

export function ImagePrediction() {
  const [scan,setScan] = useState<Scan>({phase:"idle"});
  const [draft,setDraft] = useState("");
  const [selected,setSelected] = useState<Record<string,string>>({});
  const operation = useRef<AbortController|null>(null);
  useEffect(()=>()=>operation.current?.abort(),[]);
  const busy = scan.phase==="reading"||scan.phase==="sources";
  const matches = scan.phase==="ready" ? scan.matches.slice(0,maxImageSelections) : [];
  const result = scan.phase==="ready" ? interpretImage(scan.text,matches,selected,scan.checkedAt) : null;
  const truncated = scan.phase==="ready" && scan.matches.length>maxImageSelections;

  function showAnalysis(text: string, sources: Awaited<ReturnType<typeof loadFeeds>>, cutOff=false) {
    const checkedAt = Date.now();
    setSelected({});
    setScan({phase:"ready",text,cutOff,checkedAt,sources,matches:findImageMatches(text,sources.feeds,checkedAt)});
  }

  async function scanFile(file: File) {
    if (operation.current) return;
    if (!file.type.startsWith("image/") || file.size>10*1024*1024) {
      setScan({phase:"error",message:"10 MB veya daha küçük bir görsel seç."});
      return;
    }
    const controller = new AbortController();
    operation.current = controller;
    setScan({phase:"reading",progress:null});
    setDraft("");
    try {
      const {readCouponImage} = await import("./ocr");
      if (controller.signal.aborted) return;
      const sourcesPending = loadFeeds();
      const raw = await readCouponImage(file,progress=>{
        if (!controller.signal.aborted) setScan({phase:"reading",progress});
      },controller.signal);
      const text = raw.slice(0,maxImageText);
      if (controller.signal.aborted) return;
      if (text.trim().length<3) {
        setScan({phase:"error",message:"Görselde metin okunamadı. Takım adlarının göründüğü daha net bir ekran görüntüsü seç."});
        return;
      }
      setScan({phase:"sources"});
      const sources = await sourcesPending;
      if (controller.signal.aborted) return;
      setDraft(text);
      showAnalysis(text,sources,raw.length>maxImageText);
    } catch {
      if (!controller.signal.aborted) setScan({phase:"error",message:"Görsel okunamadı. PNG veya JPG biçiminde daha net bir ekran görüntüsü dene."});
    } finally {
      if (operation.current===controller) operation.current = null;
    }
  }

  async function retrySources(text: string, cutOff:boolean) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setScan({phase:"sources"});
    try {
      const sources = await loadFeeds();
      if (!controller.signal.aborted) showAnalysis(text,sources,cutOff);
    } finally {
      if (operation.current===controller) operation.current = null;
    }
  }

  return <section className="image-forecast" aria-labelledby="image-forecast-title">
    <div className="image-forecast-head">
      <div><h3 id="image-forecast-title">Görselden tahmin ve yorum</h3>
        <p>Maç veya kupon görselini seç. Panel metni okuyup kaynak verileriyle yorumlar.</p></div>
      <label className="button primary image-forecast-upload">
        <FileImage size={17} aria-hidden="true"/> Görsel ekle
        <input className="sr-only" type="file" accept="image/*" disabled={busy} aria-label="Tahmin görseli ekle"
          onChange={event=>{
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value="";
            if (file) void scanFile(file);
          }}/>
      </label>
    </div>
    {busy&&<p className="analysis-hint" role="status">{scan.phase==="sources"?"Fikstür kaynakları kontrol ediliyor…"
      : scan.progress===null?"Görsel okuma hazırlanıyor…":`Görsel okunuyor · %${scan.progress}`}</p>}
    {scan.phase==="error"&&<p className="analysis-warning" role="alert">{scan.message}</p>}
    {scan.phase==="ready"&&result&&<>
      <h3 className="image-forecast-result-title">Otomatik yorum</h3>
      <p className="sr-only" role="status">Görsel analizi hazır.</p>
      {!scan.sources.feeds.length&&<p className="analysis-warning">Görsel okundu. Fikstür kaynaklarına şu anda ulaşılamıyor.</p>}
      {scan.sources.feeds.length>0&&!matches.length&&<p className="analysis-warning">Görseldeki iki takım birlikte eşleşmedi. Okunan metinde takım adlarını kontrol et.</p>}
      {truncated&&<p className="analysis-warning">İlk {maxImageSelections} maç gösteriliyor. Toplam olasılık için kuponun tamamı gerekli.</p>}
      {(scan.cutOff||result.incomplete)&&<p className="analysis-warning">Kuponun tamamı okunamadı veya maçların bir kısmı eşleşmedi. Toplam olasılık hesaplanmadı.</p>}
      {matches.map(match=>{
        const active = selected[match.id]??match.automatic;
        if (active && match.options.length<2) return null;
        return <div key={match.id} className="image-match-choice">
          {match.options.length ? <label>{match.name} · Fikstürü doğrula
            <select value={active} onChange={event=>setSelected(prior=>({...prior,[match.id]:event.target.value}))}>
              <option value="">Fikstür seç</option>
              {match.options.map(({fixture,feed})=><option key={fixture.id} value={fixture.id}>
                {fixture.home} – {fixture.away} · {formatKickoff(fixture.kickoff)} · {feed.league.name}
              </option>)}
            </select>
          </label>:<p className="analysis-warning">{match.name} için görseldeki {match.date} tarihinde kaynak eşleşmesi bulunamadı.</p>}
        </div>;
      })}
      {result.analyses.map(({candidate,forecast,reason,markets,orderMatches})=>{
        const {fixture,feed} = candidate;
        const probabilities = forecast ? (["home","draw","away"] as const).map(market=>eventProbability(forecast,[market])) : null;
        const probable = probabilities?.indexOf(Math.max(...probabilities));
        return <article key={fixture.id} className="image-match-report">
          <h4>{fixture.home} – {fixture.away}</h4>
          <p className="analysis-hint">{feed.league.name} · {formatKickoff(fixture.kickoff)} TSİ · {fixtureStatusLabels[fixtureStatus(fixture,scan.checkedAt)]}</p>
          {fixture.score&&<p>Kaynakta kayıtlı skor <b>{fixture.score.join("–")}</b>.</p>}
          {forecast&&probabilities&&probable!==undefined ? <>
            <p>{forecast.status==="archive"?"Geriye dönük hesapta":"Modelde"} en yüksek maç sonucu olasılığı <b>{[fixture.home+" galibiyeti","beraberlik",fixture.away+" galibiyeti"][probable]} · {formatProbability(probabilities[probable])}</b>.</p>
            <p className="image-outcomes"><span>1 <b>{formatProbability(probabilities[0])}</b></span><span>X <b>{formatProbability(probabilities[1])}</b></span><span>2 <b>{formatProbability(probabilities[2])}</b></span></p>
            {markets.length>0&&<p>Görselde okunan seçimler · {markets.map(market=>marketLabel(market)+" "+formatProbability(eventProbability(forecast,[market]))).join(" · ")}.</p>}
            <p className="analysis-hint">{formLine(fixture.home,forecast.homeForm)} {formLine(fixture.away,forecast.awayForm)}</p>
            <p className="analysis-hint">{forecast.leagueSample} lig maçı kullanıldı. Son işlenen maç {formatKickoff(forecast.latestScore)} TSİ.</p>
          </>:<p className="analysis-hint">{reason}</p>}
          {!orderMatches&&<p className="analysis-hint">Görseldeki takım sırası kaynakla farklı. Bu eşleşmede görseldeki seçimler kullanılmadı.</p>}
          <p className="analysis-hint"><LinkOut href={feed.source.url}>{feed.source.name}</LinkOut>{feed.source.upstream&&<> · <LinkOut href={feed.source.upstream.url}>{feed.source.upstream.name}</LinkOut></>} · Alındı {formatKickoff(feed.fetchedAt)} TSİ</p>
        </article>;
      })}
      {!truncated&&!scan.cutOff&&result.estimate&&<div className="image-match-report image-coupon-report">
        <p>Okunan seçimlerin model olasılığı <b>{formatProbability(result.estimate.p)}</b>.</p>
        {result.odds&&<p>Görseldeki oran <b>{formatNumber(result.odds)}</b> · Başabaş eşiği <b>{formatProbability(1/result.odds)}</b> · Model ile eşik arası <b>{formatNumber((result.estimate.p-1/result.odds)*100,1)} yüzde puan</b>.</p>}
        {result.estimate.matches.length>1&&<p className="analysis-hint">Farklı maçlar bağımsız kabul edildi.</p>}
        {result.estimate.matches.some(match=>match.marketIds.length>1)&&<p className="analysis-hint">Aynı maçtaki seçimler ortak skor dağılımıyla hesaplandı.</p>}
      </div>}
      {result.unsupported&&<p className="analysis-hint">Desteklenmeyen seçimler var. Toplam olasılık hesaplanmadı.</p>}
      {result.extra&&<p className="analysis-hint">En fazla {maxImageSelections} seçim hesaplanabilir. Toplam olasılık hesaplanmadı.</p>}
      {result.unclear&&<p className="analysis-hint">Bazı seçimler net okunmadı. Toplam olasılık için okunan metni kontrol et.</p>}
      {scan.sources.missing.length>0&&<div className="image-source-retry">
        <p className="analysis-hint">Erişilemeyen kaynaklar · {scan.sources.missing.join(", ")}.</p>
        <button type="button" className="button secondary" onClick={()=>void retrySources(scan.text,scan.cutOff)}>Kaynakları yeniden dene</button>
      </div>}
      <details className="analysis-scope">
        <summary>Görselden okunan metin</summary>
        <label>Takım, tarih veya seçim yanlış okunduysa düzelt
          <textarea rows={4} value={draft} maxLength={maxImageText} onChange={event=>setDraft(event.target.value)}/>
        </label>
        <button type="button" className="button secondary" disabled={!draft.trim()||draft===scan.text||!scan.sources.feeds.length}
          onClick={()=>showAnalysis(draft.trim(),scan.sources)}>Metni yeniden yorumla</button>
      </details>
    </>}
    <p className="analysis-hint">Görsel tarayıcıda işlenir. Yorum kayıt formundan ayrı gösterilir.</p>
  </section>;
}
