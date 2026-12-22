"use client";

import {useEffect, useState} from "react";
import type {Candidate} from "./fixtures";
import {pilotCompetitions, pilotInterval, pilotWindow} from "./integrity-market-pilot";
import type {PilotCoverage, PilotReadStatus} from "./integrity-market-pilot";

type Status = PilotCoverage | {status: "outside-pilot" | "unavailable"};

const statusLabels: Record<PilotReadStatus, string> = {
  recorded: "oran kaydedildi",
  "not-listed": "maç eşleşmedi",
  "no-complete-market": "tam ve güncel oran bulunamadı",
  unavailable: "kaynağa ulaşılamadı",
};

export function IntegrityMarketPilotPanel({candidate}: {candidate: Candidate}) {
  const {fixture, feed} = candidate;
  const kickoff = Date.parse(fixture.kickoff);
  const eligible = !fixture.dateOnly && Object.values(pilotCompetitions).includes(feed.league.slug) &&
    !fixture.dateOnly && Number.isFinite(kickoff);
  const params = eligible ? new URLSearchParams({league: feed.league.slug, home: fixture.home, away: fixture.away, kickoff: fixture.kickoff}).toString() : "";
  const [state, setState] = useState<{key: string; result: Status}>();
  const result = state?.key === params ? state.result : undefined;

  useEffect(()=>{
    if (!params) return;
    const abort = new AbortController();
    let busy = false, outsidePilot = false;
    async function check(){
      if (abort.signal.aborted || busy || outsidePilot || document.hidden) return;
      busy = true;
      const now = Date.now();
      const method = now < kickoff && now >= kickoff - pilotWindow ? "POST" : "GET";
      try {
        const response = await fetch("/api/integrity-market-pilot?"+params,
          {method, signal:abort.signal, cache:"no-store"});
        const data: Status = response.ok ? await response.json() as Status : {status:"unavailable"};
        outsidePilot = data.status === "outside-pilot";
        if (!abort.signal.aborted) setState({key:params, result:data});
      } catch {
        if (!abort.signal.aborted) setState({key:params, result:{status:"unavailable"}});
      } finally { busy = false; }
    }
    void check();
    const timer = Date.now() < kickoff ? window.setInterval(()=>void check(),pilotInterval) : null;
    const visible = () => { if (!document.hidden) void check(); };
    document.addEventListener("visibilitychange",visible);
    return ()=>{
      abort.abort();
      if (timer!==null) window.clearInterval(timer);
      document.removeEventListener("visibilitychange",visible);
    };
  },[params,kickoff]);

  return <div className="integrity-section">
    <h4>Oran geçmişi</h4>
    {!eligible || result?.status === "outside-pilot" ?
      <p>Oran pilotu, günlük arşivde başlama saati belli olan seçili maçları kapsar. Bu maç için oran toplanmıyor.</p> :
      !result ? <p>Kayıt durumu okunuyor…</p> :
      "providers" in result ? <>
        <p>Maçtan önceki son 48 saatte analiz açıkken beş dakikada bir ölçüm denenir.</p>
        {result.status==="waiting" && <p>Toplama penceresi maçtan 48 saat önce açılır.</p>}
        {result.status==="closed" && <p>Bu maçın toplama penceresi kapandı.</p>}
        <dl className="integrity-history">
          {(["iddaa","draftkings"] as const).map(provider=>{
            const row=result.providers[provider];
            return <div key={provider}>
              <dt>{provider==="iddaa"?"İddaa":"DraftKings · ESPN"}</dt>
              <dd>{row.quotes} kayıt · {row.latest ? statusLabels[row.latest] :
                result.status==="closed" ? "maç öncesi ölçüm yok" : "henüz ölçüm yok"}
                {row.lastObservedAt!==null && <> · Son kayıt {new Date(row.lastObservedAt).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})} TSİ</>}
              </dd>
            </div>;
          })}
          <div><dt>Karşılaştırılabilir 1X2 ölçümü</dt><dd>{result.pairedWindows} zaman aralığı</dd></div>
        </dl>
        <p>{result.shadowReady ? "Maçtan 90 ve 60 dakika önceki ölçümler karşılaştırmaya hazır." :
          "Karşılaştırma için maçtan 90 ve 60 dakika önce her iki kaynaktan da kayıt gerekiyor."}</p>
      </> : <p>Pilot kayıtlarına şu anda ulaşılamadı.</p>}
  </div>;
}
