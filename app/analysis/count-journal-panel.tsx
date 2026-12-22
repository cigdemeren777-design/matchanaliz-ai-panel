"use client";
import {useEffect,useRef,useState} from "react";
import {countKinds} from "./count-history";
import {countFixtureKey,countLabels,countPickHit,shotJournalKinds,teamShotJournalLine} from "./count-journal";
import type {countJournalMetrics,CountFixture,CountKind,CountPick,CountResults} from "./count-journal";
import {countDefaultLines} from "./automatic-count-lines";
import {formatNumber,formatProbability} from "./model";
import {leagues} from "./fixtures";
import {teamShotSideValidated} from "./team-shot-model";

const journalLines={...countDefaultLines,homeShots:[teamShotJournalLine],awayShots:[teamShotJournalLine]};
const lineLabel=(kind:CountKind,line:number)=>kind==="homeShots"||kind==="awayShots"?"4+":formatNumber(line,1);

type JournalData={signedIn:boolean;match?:{resolved:CountResults|null;checkedAt:number|null;done:boolean};
  picks:(CountPick&{fixture:CountFixture;matchKey:string;model:string;done:boolean})[];metrics:ReturnType<typeof countJournalMetrics>};
export function useCountJournal(match:CountFixture|null,shouldRecover:boolean) {
  const key=match?countFixtureKey(match):"";
  const [state,setState]=useState<{key:string;data:JournalData|null;failed?:boolean}>({key:"",data:null});
  const [refresh,setRefresh]=useState(0);
  const recovered=useRef("");
  const [error,setError]=useState<{key:string;text:string}|null>(null);
  const data=state.key===key?state.data:null;
  useEffect(()=>{
    const abort=new AbortController();
    fetch("/api/count-journal?key="+encodeURIComponent(key),{signal:abort.signal})
      .then(async response=>{
        if(!response.ok)throw Error("journal unavailable");
        return await response.json() as JournalData;
      })
      .then(data=>{if(!abort.signal.aborted)setState({key,data});})
      .catch(()=>{if(!abort.signal.aborted)setState({key,data:null,failed:true});});
    return ()=>abort.abort();
  },[key,refresh]);
  const fixtureJson=match?JSON.stringify(match):"";
  useEffect(()=>{
    if(!shouldRecover||!data?.signedIn||!key||recovered.current===key||data.match)return;
    const abort=new AbortController();
    void fetch("/api/count-journal",{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({action:"recover",fixture:JSON.parse(fixtureJson)}),signal:abort.signal})
      .then(response=>{
        if(abort.signal.aborted)return;
        if(!response.ok)throw Error("recovery unavailable");
        recovered.current=key;
        setRefresh(value=>value+1);
      }).catch(()=>{if(!abort.signal.aborted)setError({key,text:"Maçın istatistik taraması başlatılamadı."});});
    return ()=>abort.abort();
  },[key,fixtureJson,shouldRecover,data]);
  async function lock(kind:CountKind,line:number){
    if(!match)return;
    setError(null);
    try{
      const response=await fetch("/api/count-journal",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action:"lock",fixture:match,kind,line})});
      if(!response.ok){
        const payload=await response.json() as {error?:string};
        setError({key,text:payload.error??"Tahmin kilitlenemedi."});
        return;
      }
      setRefresh(value=>value+1);
    }catch{setError({key,text:"Tahmin kilitlenemedi."});}
  }
  function reload(){setError(null);setRefresh(value=>value+1);}
  return {key,data,error:error?.key===key?error.text:"",loadFailed:state.key===key&&state.failed,lock,match,reload};
}

export function CountJournalPanel({journal,upcoming,strength}:{strength?:boolean;journal:ReturnType<typeof useCountJournal>;upcoming:boolean}) {
  const [kind,setKind]=useState<CountKind>("corners");
  const [line,setLine]=useState(9.5);
  const [busy,setBusy]=useState(false);
  const {data,error,loadFailed,lock,match,reload}=journal;
  if(loadFailed)return <div className="report-actions"><p role="status">Performans günlüğüne ulaşılamadı.</p>
    <button type="button" className="button secondary" onClick={reload}>Tekrar dene</button></div>;
  if(!data?.signedIn)return null;
  const slug=leagues.find(league=>league.id===match?.leagueId)?.slug??"";
  const available=[...countKinds,...shotJournalKinds.filter((_,side)=>strength||teamShotSideValidated(slug,side))];
  const selected=available.includes(kind)?kind:"corners";
  const selectedLine=journalLines[selected].includes(line)?line:journalLines[selected][0];
  return <details className="analysis-scope">
    <summary>Kart, korner ve şut performans günlüğü</summary>
    {upcoming&&<div className="report-actions">
      <label>İstatistik <select value={selected} onChange={event=>{
        const key=event.target.value as CountKind;setKind(key);setLine(journalLines[key][0]);
      }}>{available.map(key=><option key={key} value={key}>{countLabels[key]}</option>)}</select></label>
      <label>Çizgi <select value={selectedLine} onChange={event=>setLine(Number(event.target.value))}>
        {journalLines[selected].map(value=><option key={value} value={value}>{lineLabel(selected,value)}</option>)}
      </select></label>
      <button type="button" className="button secondary" disabled={busy} onClick={async()=>{
        setBusy(true);try{await lock(selected,selectedLine);}finally{setBusy(false);}
      }}>Tahmini kilitle</button>
    </div>}
    {error&&<div className="report-actions"><p role="status">{error}</p>
      {!upcoming&&<button type="button" className="button secondary" onClick={reload}>Tekrar dene</button>}</div>}
    {!upcoming&&data.match&&!data.match.done&&<p>Eksik sonuçlar kaynaklardan yeniden taranıyor.</p>}
    {!upcoming&&data.match?.done&&<p>{countKinds.every(kind=>typeof data.match?.resolved?.[kind]?.value==="number")
      ?"Bu maçın sonuç taraması tamamlandı.":"Yeniden tarama süresi doldu. Doğrulanan sonuçlar tabloda."}</p>}
    {data.picks.length>0&&<div className="scroll-table"><table className="goal-table">
      <caption>Son kilitli tahminler</caption>
      <thead><tr><th>Maç</th><th>Seçim</th><th>Tahmin</th><th>Sonuç</th></tr></thead>
      <tbody>{data.picks.slice(0,20).map(pick=>{
        const hit=countPickHit(pick);
        return <tr key={pick.matchKey+pick.kind+pick.line}>
          <th scope="row">{pick.fixture.home} – {pick.fixture.away}</th>
          <td>{pick.label} {lineLabel(pick.kind,pick.line)}{pick.kind!=="homeShots"&&pick.kind!=="awayShots"&&(pick.direction==="over"?" Üst":" Alt")}</td>
          <td>{formatProbability(pick.p)}<br/><small>{pick.model}</small></td>
          <td>{hit===null?(pick.outcome?"Çelişkili":pick.done?"Veri eksik":"Bekliyor"):<span className={"badge "+(hit?"badge-won":"series-miss")}>{hit?"İsabetli":"İsabetsiz"}</span>}
            {hit!==null&&<> · {pick.outcome?.value}</>}</td>
        </tr>;
      })}</tbody>
    </table></div>}
    {!data.picks.length&&<p>Henüz kilitli tahmin yok.</p>}
    {data.metrics.length>0&&<div className="scroll-table"><table className="goal-table">
      <caption>Lig ve çizgiye göre doğrulanan tahminler</caption>
      <thead><tr><th>Lig ve çizgi</th><th>Doğru</th><th>Ort. tahmin</th><th>Brier</th><th>Log-loss</th></tr></thead>
      <tbody>{data.metrics.map(row=><tr key={JSON.stringify([row.league,row.kind,row.line,row.model])}>
        <th scope="row">{leagues.find(league=>league.id===row.league)?.name??row.league} · {countLabels[row.kind]} {lineLabel(row.kind,row.line)}{row.model&&<><br/><small>{row.model}</small></>}</th>
        <td>{row.hits}/{row.n}</td><td>{formatProbability(row.expectation)}</td><td>{formatNumber(row.brier,3)}</td><td>{formatNumber(row.logLoss,3)}</td>
      </tr>)}</tbody>
    </table></div>}
  </details>;
}
