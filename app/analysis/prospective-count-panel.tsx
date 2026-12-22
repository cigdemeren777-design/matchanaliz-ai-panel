"use client";

import {useEffect,useState} from "react";
import {leagues} from "./league-catalog";
import {prospectiveCountLabels} from "./prospective-counts";
import type {summarizeProspectiveCounts} from "./prospective-counts";

type Summary=ReturnType<typeof summarizeProspectiveCounts>;
const number=new Intl.NumberFormat("tr-TR",{minimumFractionDigits:3,maximumFractionDigits:3});
const metric=(value:number|null)=>value===null?"—":number.format(value);

export default function ProspectiveCountPanel() {
  const [open,setOpen]=useState(false);
  const [attempt,setAttempt]=useState(0);
  const [result,setResult]=useState<{summary?:Summary;failed?:boolean}|null>(null);
  useEffect(()=>{
    if(!open)return;
    const abort=new AbortController();
    fetch("/api/model-count-pilot",{signal:abort.signal,cache:"no-store"}).then(async response=>{
      if(!response.ok)throw Error("pilot unavailable");
      const summary=await response.json() as Summary;
      if(!abort.signal.aborted)setResult({summary});
    }).catch(()=>{if(!abort.signal.aborted)setResult({failed:true});});
    return ()=>abort.abort();
  },[open,attempt]);
  const summary=result?.summary;
  return <details className="analysis-scope" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Maç sonucu, gol, korner, kart ve şut · ileri test</summary>
    <p>Süper Lig, Serie A ve Premier League pilotunda iki model aynı maçlarda, maç başlamadan kaydedilir.</p>
    {!result&&<p role="status">İleri test yükleniyor…</p>}
    {result?.failed&&<div className="report-actions"><p role="status">İleri test verisine ulaşılamadı.</p>
      <button type="button" className="button secondary" onClick={()=>{setResult(null);setAttempt(value=>value+1);}}>Tekrar dene</button></div>}
    {summary&&<>
      <p>{summary.settled} / {summary.locked} seçim sonuçlandı.{!summary.locked&&" İlk uygun maçlar bekleniyor."}</p>
      {summary.metrics.length>0&&<div className="scroll-table"><table className="goal-table">
        <caption>Aynı maçlarda referans model ve aday model</caption>
        <thead><tr><th scope="col">Lig ve seçim</th><th scope="col">Sonuçlandı</th><th scope="col">Doğru</th>
          <th scope="col">Brier</th><th scope="col">Log-loss</th></tr></thead>
        <tbody>{summary.metrics.map(row=><tr key={JSON.stringify([row.leagueId,row.market,row.model])}>
          <th scope="row">{leagues.find(league=>league.id===row.leagueId)?.name??row.leagueId} · {prospectiveCountLabels[row.market]}<br/><small>{row.model}</small></th>
          <td>{row.settled}/{row.locked}<br/><small>{row.pending} bekliyor · {row.excluded} değerlendirilemedi</small></td>
          <td>{row.settled?`${row.previous.correct} → ${row.current.correct}`:"—"}</td>
          <td>{row.settled?`${metric(row.previous.brier)} → ${metric(row.current.brier)}`:"—"}</td>
          <td>{row.settled?`${metric(row.previous.logLoss)} → ${metric(row.current.logLoss)}`:"—"}</td>
        </tr>)}</tbody>
      </table></div>}
      {summary.metrics.length>0&&<p className="panel-note">Brier ve log-loss için düşük değer daha iyi. Son 600 kilitli seçim içinde sonuçlananlar hesaba katılır.</p>}
    </>}
  </details>;
}
