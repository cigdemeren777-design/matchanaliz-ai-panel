"use client";

import {useCallback,useEffect,useRef,useState} from "react";
import {LinkOut,PanelTitle} from "../reporting";
import {formatKickoff} from "./fixtures";
import {formatProbability,marketLabel} from "./model";
import {minimumCalibration,settlement,trackedCouponSummary,trackingThreshold} from "./tracking";
import type {TrackedCoupon,trackingMetrics} from "./tracking";

export const trackingEndpoint="/api/tracked-coupons";

export function AutomaticCouponTracking({payload,manual=false}:{payload:string;manual?:boolean}) {
  const [result,setResult]=useState<{payload:string; message:string; guest?:boolean; saved?:TrackedCoupon}|null>(null);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    if (!payload || (manual && !attempt)) return;
    const abort=new AbortController();
    async function save() {
      try {
        const response=await fetch(trackingEndpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:payload,signal:abort.signal});
        const data=await response.json();
        if (abort.signal.aborted) return;
        setResult(response.ok
          ? {payload,message:"Kupon maç öncesinde kilitlendi.",saved:data as TrackedCoupon}
          : {payload,message:(data as {error?:string}).error??"Kupon kaydedilemedi.",guest:response.status===401});
      } catch {
        if (!abort.signal.aborted) setResult({payload,message:"Kupon kaydedilemedi. Kuponu yeniden hesaplayarak tekrar dene."});
      }
    }
    void save();
    return ()=>abort.abort();
  },[payload,manual,attempt]);
  if (!payload) return null;
  const current=result?.payload===payload?result:null;
  return <div className="tracked-coupon-feedback" role="status">
    {manual && !current?.saved && !current?.guest &&
      <button className="button secondary" type="button" disabled={attempt>0&&!current}
        onClick={()=>{setResult(null);setAttempt(value=>value+1);}}>Sonuç takibine al</button>}
    {current?.guest ? <a href="/signin-with-chatgpt?return_to=%2F%23analysis" target="_top">Kupon takibi için ChatGPT ile giriş yap</a>
      : (!manual || attempt>0) && <p>{current?.message??"Model tahmini maç öncesinde kaydediliyor…"}</p>}
    {current?.saved&&<>
      <p>Kilitli model olasılığı <b>{formatProbability(current.saved.probability)}</b>.
        {current.saved.calibrated!==null&&<> Deneysel düzeltilmiş olasılık <b>{formatProbability(current.saved.calibrated)}</b>.</>}
      </p>
      <a href="#coupons">Takip edilen kuponları gör</a>
    </>}
  </div>;
}

export function TrackedCouponsPanel() {
  type Data={coupons:TrackedCoupon[];metrics:ReturnType<typeof trackingMetrics>};
  const [data,setData]=useState<Data|null>(null);
  const [status,setStatus]=useState<"loading"|"guest"|"ready"|"error">("loading");
  const refreshSequence=useRef(0);

  const refresh=useCallback(async(sync=false)=>{
    const sequence=++refreshSequence.current;
    setStatus("loading");
    try {
      if (sync) {
        const check=await fetch(trackingEndpoint+"/sync",{method:"POST"});
        if (!check.ok) throw new Error();
      }
      const response=await fetch(trackingEndpoint,{cache:"no-store"});
      if(sequence!==refreshSequence.current)return;
      if (response.status===401) { setData(null); setStatus("guest"); return; }
      if (!response.ok) throw new Error();
      const next=await response.json() as Data;
      if(sequence!==refreshSequence.current)return;
      setData(next);
      setStatus("ready");
    } catch {
      if(sequence===refreshSequence.current)setStatus("error");
    }
  },[]);
  useEffect(()=>{
    let active=true;
    const auto=async()=>{
      try { await fetch(trackingEndpoint+"/sync",{method:"POST"}); } catch {}
      if(active)await refresh();
    };
    void auto();
    const timer=window.setInterval(()=>void auto(),15*60_000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[refresh]);
  const metrics=data?.metrics;
  const summary=data?trackedCouponSummary(data.coupons):null;
  return <section className="panel tracking-panel">
    <PanelTitle title="Modelin takip ettiği kuponlar" description="Maç öncesi kilitlenen olasılıkları, sonuçları ve modelin hatasını izle."
      action={data&&<button className="button secondary" disabled={status==="loading"} onClick={()=>void refresh(true)}>Sonuçları güncelle</button>}/>
    <p className="analysis-hint">Model olasılığı en az {formatProbability(trackingThreshold)} olan uygun maç öncesi kuponlar otomatik kaydedilir. Daha düşük olasılıklı kuponları hesapladıktan sonra sonuç takibine alabilirsin.</p>
    <p className="analysis-hint">Yarı seçimleri maç bittikten sonra kaynakta devre skoru bulunduğunda sonuçlanır. Özet, takip edilen skor ve gol seçimlerini kapsar.</p>
    {status==="loading"&&<p role="status">Kupon takibi yükleniyor…</p>}
    {status==="guest"&&<a href="/signin-with-chatgpt?return_to=%2F%23coupons" target="_top">Kendi kuponlarını görmek için ChatGPT ile giriş yap</a>}
    {status==="error"&&<p role="alert">Takip verisi alınamadı. <button className="link-button" onClick={()=>void refresh()}>Tekrar dene</button></p>}
    {metrics&&<>
      <p><b>{metrics.hits} / {metrics.n}</b> sonuçlanan kupon isabetli.
        {metrics.brier!==null&&<> Brier hatası <b>{metrics.brier.toLocaleString("tr-TR",{maximumFractionDigits:4})}</b>.</>}
      </p>
      <p className="analysis-hint">Deneysel olasılık düzeltmesi aynı olasılık aralığında en az {minimumCalibration} sonuç biriktiğinde yeni kuponlarda gösterilir.
        {metrics.calibrationN>0&&<> Karşılaştırılan yeni kupon sayısı {metrics.calibrationN}. Aynı örnekte ham Brier {metrics.baselineBrier?.toFixed(4)}, deneysel Brier {metrics.calibratedBrier?.toFixed(4)}.</>}
      </p>
    </>}
    {data && summary && summary.sizes.length>0 && <div className="analysis-scope">
      <h3>Kupon performansı</h3>
      <p>Son {data.coupons.length} kaydın içinde sonucu belli olan kuponlar.</p>
      <div className="scroll-table">
        <table className="goal-table">
          <thead><tr><th scope="col">Kupon</th><th scope="col">Model ortalaması</th><th scope="col">Gerçekleşen isabet</th></tr></thead>
          <tbody>{summary.sizes.map(row=><tr key={row.matches}>
            <th scope="row">{row.matches} maçlı</th>
            <td>{formatProbability(row.expectedHits/row.played)}</td>
            <td>{row.hits}/{row.played} · {formatProbability(row.hits/row.played)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {summary.misses.length>0 && <>
        <h4>En sık tutmayan seçimler</h4>
        <ul>{summary.misses.map(row=><li key={row.market}>{marketLabel(row.market)} · {row.played} seçimin {row.misses}’i tutmadı.</li>)}</ul>
        <p className="analysis-hint">Aynı maç ve pazar birden fazla kuponda geçse de bir kez sayılır.</p>
      </>}
      <details>
        <summary>Pazar bazında model ve sonuç</summary>
        {summary.calibration.length ? <div className="scroll-table">
          <table className="goal-table">
            <thead><tr><th scope="col">Pazar</th><th scope="col">Model ortalaması</th><th scope="col">Gerçekleşen isabet</th></tr></thead>
            <tbody>{summary.calibration.map(row=><tr key={row.market}>
              <th scope="row">{marketLabel(row.market)}</th>
              <td>{formatProbability(row.expectedHits/row.played)}</td>
              <td>{row.hits}/{row.played} · {formatProbability(row.hits/row.played)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>Seçim olasılığı kaydedilen yeni kuponlar sonuçlandığında burada görünecek.</p>}
      </details>
    </div>}
    {data&&!data.coupons.length&&<p className="muted">Henüz takip edilen kupon yok.</p>}
    {data?.coupons.map(coupon=><article className="change-request-card" key={coupon.id}>
      <div className="change-request-title"><b>{formatKickoff(new Date(coupon.savedAt).toISOString())} TSİ</b>
        <span className="private-tag">{coupon.hit===null?"Sonuç bekliyor":coupon.hit?"İsabetli":"İsabetsiz"}</span>
      </div>
      <p>{coupon.modelVersion} · {formatProbability(coupon.probability)}
        {coupon.calibrated!==null&&<> · Deneysel {formatProbability(coupon.calibrated)}</>}
      </p>
      <ul>{coupon.matches.map(match=>{
        const final=coupon.outcomes?.find(item=>item.fixtureId===match.fixtureId);
        return <li key={match.fixtureId}>{match.home} – {match.away}
          {final&&<> · {final.score.join("–")} · <LinkOut href={final.source}>Skor kaynağı</LinkOut></>}
          {final?.conflict&&<> · Sonuç kanıtı çelişkili · <LinkOut href={final.conflict.source}>Son kaynak yanıtı</LinkOut></>}
          {final?.halfScore&&<> · İY {final.halfScore.join("–")}{final.halfSource&&<> · <LinkOut href={final.halfSource}>Devre skoru kaynağı</LinkOut></>}</>}
          <ul>{match.markets.map(market=>{
            const outcome=final&&!final.conflict?settlement([market],final.score,final.halfScore):null;
            const probability=match.probabilities?.[market];
            return <li key={market}>{marketLabel(market)}
              {typeof probability==="number"&&<> · Model {formatProbability(probability)}</>}
              {final&&!final.conflict&&outcome===null&&<> · Devre skoru bekleniyor</>}
              {outcome!==null&&<> · <b>{outcome?"Tuttu":"Tutmadı"}</b></>}</li>;
          })}</ul>
        </li>;
      })}</ul>
    </article>)}
  </section>;
}
