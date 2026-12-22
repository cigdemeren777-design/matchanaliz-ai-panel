"use client";

import {useState} from "react";
import type {FormEvent} from "react";
import {supportsLiveRefresh} from "./feed-source";
import {fixtureStatus,formatKickoff,liveState} from "./fixtures";
import type {Candidate,LiveState,Score} from "./fixtures";

function scorePair(form:FormData,home:string,away:string):Score|null {
  const values=[form.get(home),form.get(away)];
  if (!values.every(value=>typeof value==="string"&&/^\d{1,2}$/.test(value)&&Number(value)<=30)) return null;
  return [Number(values[0]),Number(values[1])];
}

export function LivePanel({candidate,now,save,refresh,refreshing}:{
  candidate:Candidate;now:number;save:(state:LiveState)=>void;refresh:()=>void;refreshing:boolean;
}) {
  const {fixture,feed}=candidate;
  const status=fixtureStatus(fixture,now);
  const live=liveState(fixture,now);
  const [error,setError]=useState("");
  if (status!=="live"&&status!=="live-pending") return null;
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const score=scorePair(form,"home","away");
    const minuteText=String(form.get("minute")??"");
    const minute=Number(minuteText);
    const hasHalf=!!form.get("halfHome")||!!form.get("halfAway");
    const halfTime=scorePair(form,"halfHome","halfAway");
    if (!score||!/^\d{1,2}$/.test(minuteText)||minute>89||
        hasHalf&&(!halfTime||minute<45||halfTime[0]>score[0]||halfTime[1]>score[1])) {
      setError("Dakika 0–89 olmalı. Devre skoru girilecekse iki taraf da girilmeli ve mevcut skoru aşmamalı.");
      return;
    }
    setError("");
    save({score,minute,source:"Manuel",observedAt:Date.now(),halfTime:halfTime??undefined});
  }
  return <section className="team-news live-match" aria-label="Canlı skor ve dakika">
    <h3>Canlı skor ve dakika</h3>
    {live?<p className="live-score"><strong>{live.score.join("–")}</strong> · {live.displayClock??(live.source==="OpenLigaDB"?"≈":"")+live.minute+". dakika"} · {live.source}</p>:
      <p>Kaynağın güncel skoru doğrulanamadı. Skoru ve dakikayı elle girebilirsin.</p>}
    {live&&<p>{formatKickoff(new Date(live.observedAt).toISOString())} TSİ kaydı. {live.source==="OpenLigaDB"
      ?"Dakika, başlama ve skor güncelleme saatlerinden yaklaşık hesaplanır. Uzatma ve devre arası süreleri bu değeri etkileyebilir."
      :live.source==="ESPN"?"Skor ve dakika ESPN maç akışından alındı.":live.source==="SuperLiga România"?"Skor ve dakika Romanya liginin resmî maç akışından alındı.":"Girdiğin skor ve dakika kullanılıyor. Dakika ilerledikçe güncelle."}</p>}
    {supportsLiveRefresh(feed.league)&&<button className="button secondary" type="button" disabled={refreshing} onClick={refresh}>
      {refreshing?"Kaynak okunuyor…":"Canlı kaynağı yenile"}
    </button>}
    <details className="analysis-scope" open={live?undefined:true}>
      <summary>Skoru ve dakikayı gir</summary>
      <form className="team-news-form" onSubmit={submit}>
        <label className="analysis-field">Dakika (0–89)<input name="minute" type="number" inputMode="numeric" min={0} max={89} required/></label>
        <div className="live-form-score">
          <label className="analysis-field">{fixture.home} gol<input name="home" type="number" inputMode="numeric" min={0} max={30} required/></label>
          <label className="analysis-field">{fixture.away} gol<input name="away" type="number" inputMode="numeric" min={0} max={30} required/></label>
        </div>
        <label className="analysis-field">Devre ev skoru (isteğe bağlı)<input name="halfHome" type="number" inputMode="numeric" min={0} max={30}/></label>
        <label className="analysis-field">Devre deplasman skoru (isteğe bağlı)<input name="halfAway" type="number" inputMode="numeric" min={0} max={30}/></label>
        <div className="team-news-wide"><button type="submit" className="button primary">Canlı tahmini hesapla</button>
          {error&&<p role="status">{error}</p>}</div>
      </form>
    </details>
  </section>;
}
