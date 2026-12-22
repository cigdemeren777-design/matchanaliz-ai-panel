"use client";
import {useEffect,useMemo,useState} from "react";
import {LockKeyhole,ArrowDownToLine} from "lucide-react";
import meta from "../data/daily-series-meta.json";
import {normalize,sameTeam} from "./fixtures";
import {profitScenario,type DailySeries,type SeriesMatch} from "./daily-series";
import {formatPercent} from "../../lib/probability";
import {buildDailyAudit} from "./daily-audit";
import {auditLabels,DailyAuditPanel,observedOutcome,type AuditRow} from "./daily-audit-panel";

const date=(day:string)=>new Date(day+"T12:00:00Z").toLocaleDateString("tr-TR",{day:"numeric",month:"short",year:"numeric",timeZone:"Europe/Istanbul"});
const clock=(iso:string)=>new Date(iso).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const number=(n:number,digits=2)=>n.toLocaleString("tr-TR",{minimumFractionDigits:digits,maximumFractionDigits:digits});
const parsed=(text:string)=>text.trim()!==""?Number(text.replace(",",".")):null;

export default function DailySeriesPanel(){
  const [loaded,setLoaded]=useState<{data:DailySeries;at:number}|null>(null),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
  const data=loaded?.data??null;
  const [day,setDay]=useState(meta.startDay),[query,setQuery]=useState(""),[limit,setLimit]=useState(20),[stakeText,setStakeText]=useState("100"),[oddText,setOddText]=useState("");
  useEffect(()=>{
    const abort=new AbortController();
    void (async()=>{
      try{
        const response=await fetch(meta.path,{cache:"no-cache",signal:abort.signal});if(!response.ok)throw new Error();
        const text=await response.text();if(text.length>6_000_000)throw new Error();
        const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,"0")).join("");
        if(hash!==meta.sha256)throw new Error();
        const result=JSON.parse(text) as DailySeries;
        if(result.count!==500||result.matches.length!==500||result.id!==meta.id)throw new Error();
        if(!abort.signal.aborted)setLoaded({data:result,at:Date.now()});
      }catch{if(!abort.signal.aborted)setError("Kilitli seri yüklenemedi veya dosya doğrulanamadı. Tekrar dene.");}
    })();return()=>abort.abort();
  },[attempt]);
  const audit=useMemo(()=>loaded ? buildDailyAudit(loaded.data,loaded.at,meta.endDay) : null,[loaded]);
  const outcomes=useMemo(()=>new Map(audit?.rows.map(row=>[row.match.id,row])),[audit]);
  const words=normalize(query).split(" ").filter(Boolean);
  const rows=(data?.matches??[]).filter(row=>(!day||row.day===day)&&words.every(word=>normalize(row.home+" "+row.away+" "+row.league+" "+row.id).includes(word)));
  const stake=parsed(stakeText),odd=parsed(oddText),valid=stake!==null&&profitScenario(.5,odd,stake)!==null;
  function exportCsv(resultReport=false){
    if(!data)return;
    const csv=(value:unknown)=>'"'+String(value??"").replaceAll('"','""')+'"';
    const fields=["Kayıt","Gün (TSİ)","Başlangıç (UTC)","Ev sahibi","Deplasman","Lig","Model","Tercih","Model olasılığı","Gerçek oran","Başa baş oranı","Kilit zamanı","Kaynak"];
    if(resultReport)fields.push("Maç durumu","90 dakika","İlk yarı","İlk yarı ev korneri","İlk yarı dep. korneri","Tercih durumu","Kararı belirleyen veri","Sonuç kaynağı 1","Sonuç kaynağı 2","Ayrıntı kaynağı","Kontrol zamanı","Sonuç notu","İlk yarı toplam kart","Dönem istatistiği kaynağı","Dönem kontrol zamanı","Devre skoru kontrol zamanı","Güncel maç saati (UTC)","Güncel program kaynağı");
    const lines=data.matches.filter(row=>!resultReport||outcomes.has(row.id)).flatMap(row=>row.selections.map((selection,index)=>{
      const values:unknown[]=[row.id,row.day,row.kickoff,row.home,row.away,row.league,row.model,selection.label,selection.p,"",1/selection.p,data.generatedAt,row.source];
      const audited=outcomes.get(row.id);
      if(resultReport&&audited){
        const evidence=audited.evidence, outcome=evidence?.outcome, record=evidence?.record;
        values.push(auditLabels[audited.status],outcome?.score?.join("-"),outcome?.halfScore?.join("-"),
          outcome?.counts?.home_corners_1h,outcome?.counts?.away_corners_1h,auditLabels[audited.selections[index].status],
          observedOutcome(audited,selection.market),record?.source1,record?.source2,record?.detailSource,record?.checkedAt,record?.note,
          outcome?.firstHalfCardTotal,record?.periodSource,record?.periodCheckedAt,record?.detailCheckedAt,record?.actualKickoff,record?.scheduleSource);
      }
      return values;
    }));
    const blob=new Blob(["\ufeff"+[fields,...lines].map(line=>line.map(csv).join(";")).join("\r\n")],{type:"text/csv;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=resultReport?"matchanaliz-gunluk-seri-sonuclari.csv":"matchanaliz-yeni-500-mac.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <>
    <section className="panel daily-series-summary">
      <div className="panel-heading"><div><h2><LockKeyhole size={18}/> Yeni 500 kilitli maç</h2><p>{date(meta.startDay)} – {date(meta.endDay)} · {meta.days.length} gün · {meta.leagues} lig</p></div><strong className="count-pill">500 + 500 = 1.000 maç</strong></div>
      <p>İlk 500 ileri tahmin korunuyor. Bu seride eski maçlarla çakışmayan 500 yeni karşılaşma ve maç başına 1–3 alternatif var. Alternatifler aynı maçın ayrı kayıtları sayılmaz.</p>
      <p className="panel-note">Kayıt zamanı: {clock(meta.generatedAt)} TSİ. Tahminler bu andaki model ve verilerle sabitlendi; ileri tarihli maçlara kadar form, kadro ve fikstür değişebilir.</p>
      <p className="analysis-warning">17–18 Kasım için veri koşullarını sağlayan maç bulunmadığından kesintisiz günlük seri 19 Kasım&apos;da başlar. Gerçek İddaa oranları doğrulanamadı. Bu tercihler oynanabilirlik veya kâr onayı taşımaz.</p>
      <div className="report-actions"><a className="button secondary" href="#forward">İlk 500 maçı gör</a><a className="button secondary" href={meta.path} download><ArrowDownToLine size={15}/>500 maçı JSON indir</a><button className="button secondary" type="button" onClick={()=>exportCsv()} disabled={!data}>Tercihleri CSV indir</button></div>
      <details className="analysis-scope"><summary>Günlere göre kayıt sayısı ve kaynaklar</summary><div className="series-days">{meta.days.map(item=><button className="button secondary" type="button" key={item.day} onClick={()=>{setDay(item.day);setLimit(20);}}>{date(item.day)} · {item.count} maç</button>)}</div>
        <a href="/daily-series-sources-20261116.tar.gz" download>Hesaplamada kullanılan kaynak CSV arşivi</a>
        {data&&<><p>Model özeti: <code>{data.engineHash}</code></p><ul>{data.limitations.map(text=><li key={text}>{text}</li>)}</ul><ul>{data.sources.map(source=><li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.leagueId} · {source.url.split("/").at(-1)}</a> · Alınma: {clock(source.fetchedAt)} TSİ</li>)}</ul></>}
      </details>
    </section>
    {audit&&<DailyAuditPanel audit={audit} checkedAt={audit.checkedAt} download={()=>exportCsv(true)}/>}
    <section className="panel series-scenario">
      <h2>Varsayımsal kâr / zarar hesabı</h2>
      <p>Oran olmadan başa baş oranı hesaplanır. Bir varsayımsal oran girersen modelin koşullu beklentisini gösteririz. Bu oran gerçek İddaa fiyatı sayılmaz ve seçim sıralamasını değiştirmez.</p>
      <div className="series-fields"><label>Tek alternatif için tutar (TL)<input aria-label="Tek alternatif için tutar (TL)" inputMode="decimal" value={stakeText} onChange={e=>setStakeText(e.target.value)} aria-describedby="scenario-limit"/></label><label>Varsayımsal ondalık oran (isteğe bağlı)<input aria-label="Varsayımsal ondalık oran (isteğe bağlı)" inputMode="decimal" placeholder="Ör. 1,80" value={oddText} onChange={e=>setOddText(e.target.value)} aria-describedby="scenario-limit"/></label></div>
      <p id="scenario-limit" className="panel-note">Beklenen net = tutar × (model olasılığı × varsayımsal oran − 1). Kaybeden bir tercihte yatırılan tutarın tamamı kaybedilir. Ham model yüzdelerindeki hata bu beklentiyi de değiştirir. Tutar 0–100.000 TL, oran 1–10.000 arasında olmalı; alt sınırlar dahil değildir.</p>
      {!valid&&<p role="alert" className="loss-text">Geçerli tutar ve varsa 1&apos;den büyük ondalık oran gir.</p>}
    </section>
    <section className="panel">
      <div className="series-fields"><label>Maç günü<select aria-label="Maç günü" value={day} onChange={e=>{setDay(e.target.value);setLimit(20);}}><option value="">Tüm 500 maç</option>{meta.days.map(item=><option key={item.day} value={item.day}>{date(item.day)} · {item.count} maç</option>)}</select></label><label>Takım veya lig ara<input aria-label="Takım veya lig ara" type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(20);}} placeholder="Takım, lig veya kayıt numarası"/></label></div>
      {!data&&!error&&<p role="status">500 maçlık kilitli seri yükleniyor…</p>}{error&&<p role="alert">{error} <button className="link-button" onClick={()=>{setError("");setAttempt(x=>x+1);}}>Tekrar dene</button></p>}
      {data&&<p className="panel-note">{rows.length} eşleşen maç. Oran eksikken gerçekleşmiş kâr ve yatırım getirisi raporlanmaz.</p>}
      {data&&!rows.length&&<p>Aramaya uygun kayıt yok.</p>}
      {data&&rows.slice(0,limit).map(row=><SeriesCard key={row.id} row={row} data={data} stake={valid?stake:null} odd={odd} audit={outcomes.get(row.id)}/>)}
      {rows.length>limit&&<button className="button secondary" onClick={()=>setLimit(x=>x+20)}>20 maç daha göster</button>}
    </section>
  </>;
}

function SeriesCard({row,data,stake,odd,audit}:{row:SeriesMatch;data:DailySeries;stake:number|null;odd:number|null;audit?:AuditRow}){
  const evidence=audit?.evidence;
  const outcome=evidence?.outcome;
  const corners=outcome?.counts&&[outcome.counts.home_corners_1h,outcome.counts.away_corners_1h].filter(value=>value!==undefined);
  const cards=outcome?.firstHalfCardTotal;
  const periodSource=evidence?.record.periodSource??evidence?.record.detailSource;
  return <article className="series-match">
    <h3>{row.home} – {row.away}</h3><p className="panel-note">{row.league} · {clock(row.kickoff)} TSİ · {row.id} · {auditLabels[audit?.status??"pending"]}{evidence?.outcome?.score ? " · MS "+evidence.outcome.score.join("–") : ""}{evidence?.outcome?.halfScore ? " · İY "+evidence.outcome.halfScore.join("–") : ""}</p>
    {evidence&&<p className="panel-note">{evidence.record.note&&evidence.record.note+" "}<a href={evidence.record.source1} target="_blank" rel="noreferrer">Kaynak 1</a> · <a href={evidence.record.source2} target="_blank" rel="noreferrer">Kaynak 2</a>{evidence.record.scheduleSource&&<> · <a href={evidence.record.scheduleSource} target="_blank" rel="noreferrer">Güncel program</a></>}{evidence.record.detailSource&&<> · <a href={evidence.record.detailSource} target="_blank" rel="noreferrer">Devre skoru kaynağı</a></>}</p>}
    {(corners?.length===2||cards!==undefined)&&<p className="panel-note">
      {[corners?.length===2?`İlk yarı korneri ${corners.join("–")}`:null,cards!==undefined?`İlk yarı ${cards} kart`:null].filter(Boolean).join(" · ")}
      {periodSource&&<> · <a href={periodSource} target="_blank" rel="noreferrer">İstatistik kaynağı</a></>}
    </p>}
    <ol className="series-selections">{row.selections.map((selection,index)=>{
      const scenario=stake===null?null:profitScenario(selection.p,odd,stake);
      const status=audit?.selections[index]?.status;
      const settled=status==="correct"||status==="incorrect";
      return <li key={selection.market}>
        <div className="series-selection-heading">
          <div className="series-selection-label">
            <strong>{selection.label}</strong>
            {settled&&<span className={"badge "+(status==="correct"?"badge-won":"series-miss")}>{status==="correct"?"İsabetli":"İsabetsiz"}</span>}
          </div>
          <b>{formatPercent(selection.p)}</b>
        </div>
        <p className="panel-note">Ham model olasılığı · Gerçek oran: doğrulanmadı · Başa baş oranı ≈ {number(1/selection.p,3)}</p>
        {audit&&status&&<p className="panel-note">
          {!settled&&<><strong>{auditLabels[status]}</strong>{" · "}</>}{observedOutcome(audit,selection.market)}
        </p>}
        {scenario?.expectedNet!==null&&scenario?.expectedNet!==undefined&&<p className="series-expectation">Varsayım: {number(stake!)} TL × {number(odd!,3)} oran · Modelin beklenen neti: <b>{number(scenario.expectedNet)} TL</b>. Tutarsa net {number(scenario.winNet!)} TL, tutmazsa {number(scenario.lossNet)} TL.</p>}
        <details><summary>Tercihin gerekçesi ve sınırlamaları</summary><ul>{selection.reasons.map((reason,i)=><li key={i}>{reason}</li>)}</ul></details>
      </li>;
    })}</ol>
    <details className="series-evidence"><summary>Son 5 maç ve model verisi</summary>
      <p>{row.model} · {row.basis==="history"?"Uzun dönem önbilgisi + güncel sezon":"Mevcut sezon verisi"}. Lig örneklemi {row.leagueSample}, ev sahibi saha örneklemi {row.homeSample}, deplasman saha örneklemi {row.awaySample}. Beklenen gol {number(row.expectedGoals[0])} – {number(row.expectedGoals[1])}.</p>
      {([row.home,row.away] as const).map((team,side)=><div key={team}><h4>{team} · Son 5 tamamlanmış lig maçı</h4><ul>{row.history[side].map(id=>{
        const past=data.history[id],home=sameTeam(past.home,team),s=past.shots;
        return <li key={id}>{clock(past.kickoff)} TSİ · {past.home} – {past.away} {past.score.join("–")} · İlk yarı {past.halfScore?.join("–")??"veri yok"} · İsabetli şut {s?s[home?0:1]+" / rakip "+s[home?1:0]:"veri yok"}</li>;
      })}</ul></div>)}
      <a href={row.source} target="_blank" rel="noreferrer">Fikstür kaynağı</a><p className="panel-note">Tamamlanmış maç verileri ve alınma zamanları yukarıdaki kaynak arşivinde kayıtlıdır. Model, kilit zamanından sonraki sonuçları kullanmaz.</p>
    </details>
  </article>;
}
