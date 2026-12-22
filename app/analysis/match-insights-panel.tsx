"use client";

import {useEffect,useState} from "react";
import type {Candidate} from "./fixtures";
import {formatKickoff} from "./fixtures";
import type {Forecast} from "./model";
import {eventProbability,formatProbability} from "./model";
import {marketLens,shin} from "./marketlens";
import {espnLeagues} from "./match-insights";
import type {MatchInsights} from "./match-insights";
import {DetailSourceNotice} from "./detail-source-notice";
import {SourceStorageNotice} from "./source-storage-notice";
import {officialMatchLineup} from "./official-match-lineups";

export function MatchInsightsPanel({candidate,forecast=null,upcoming,playersOnly=false,now}:{
  candidate:Candidate;forecast?:Forecast|null;upcoming:boolean;playersOnly?:boolean;now?:number;
}) {
  const {fixture,feed}=candidate;
  const supported=!fixture.dateOnly&&Boolean(espnLeagues[feed.league.slug]);
  const params=new URLSearchParams({league:feed.league.slug,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff}).toString();
  const [state,setState]=useState<{params:string;value:MatchInsights}|null>(null);
  const [attempt,setAttempt]=useState(0);
  const [observedAt,setObservedAt]=useState(Date.now);
  useEffect(()=>{
    if (!supported) return;
    const controller=new AbortController();
    const load=async()=>{
      try {
        const response=await fetch("/api/match-insights?"+params+(attempt>0?"&refresh=1":""),{signal:controller.signal});
        const value:MatchInsights=await response.json();
        if (!controller.signal.aborted) {setObservedAt(Date.now());setState({params,value});}
      } catch {
        if (!controller.signal.aborted) {setObservedAt(Date.now());setState({params,value:{status:"unavailable"}});}
      }
    };
    void load();
    const timer=upcoming?window.setInterval(()=>void load(),5*60_000):null;
    return ()=>{controller.abort();if(timer!==null)window.clearInterval(timer);};
  },[params,supported,upcoming,attempt]);

  const data=state?.params===params?state.value:null;
  const official=officialMatchLineup(candidate,now??observedAt);
  const showMarket=supported&&upcoming&&!playersOnly&&!!data?.market;
  const market=showMarket?data?.market:null;
  const reference=market?shin(market.odds):null;
  const rows=reference?[
    ...(forecast?[{label:forecast.modelName??(forecast.basis==="claude"?"Takım gücü · Dixon–Coles":"Poisson · Lig ve saha"),
      p:(["home","draw","away"] as const).map(id=>eventProbability(forecast,[id]))}]:[]),
    {label:"MarketLens v0.1.9",p:marketLens(reference)},
    {label:"Shin · Piyasa referansı",p:reference},
  ]:[];
  const teamNames=[fixture.home,fixture.away];

  return <section className="analysis-scope" aria-label="Oyuncu isabetli şut tahmini">
    {!playersOnly&&<h3>Oyuncu isabetli şut tahmini · {fixture.home} – {fixture.away}</h3>}
    <DetailSourceNotice issues={data?.sourceIssues} reload={()=>{setState(null);setAttempt(value=>value+1);}}/>
    <SourceStorageNotice usage={data?.sourceStorage}/>
    {!supported?<p>Bu organizasyonun oyuncu verisi henüz bağlı değil.</p>
      :!data&&!official?<p role="status">Kadro ve son maç istatistikleri alınıyor…</p>
      :data?.status!=="ready"&&!official?<p role="status">{data?.status==="unmatched"?"Oyuncu kaynağında aynı takımlar ve başlama saatiyle eşleşen maç bulunamadı.":"Oyuncu kaynağına şu anda ulaşılamadı."}</p>
      :<div className="player-squad-grid">{teamNames.map((team,index)=>{
        const players=data?.players?.[index]??[];
        const clubLineup=!data?.lineup?.[index]?official:null;
        const squad=data?.lineup?.[index]&&data.squads?.[index]?.length?data.squads[index]:players;
        const unique=clubLineup?clubLineup.starters[index].map(name=>({id:"official-display:"+name,name})):
          [...new Map(squad.map(player=>[player.id,player])).values()];
        return <div key={team}><h4>{team}</h4>
          {data?.playerWindows?.[index]&&<p className="analysis-hint">Son {data.playerWindows[index].matches}/5 maç · İlk 11 kaydı {data.playerWindows[index].available}/5. Tam yedek kulübesi kapsamı garanti edilmez; isabetli şut ve süre ayrıca doğrulanır.</p>}
          <p>{clubLineup?<><a href={clubLineup.source} target="_blank" rel="noreferrer">Kulübün doğruladığı ilk 11</a> · Kontrol {formatKickoff(clubLineup.checkedAt)} TSİ.</>:data?.lineup?.[index]?"Açıklanan ilk 11":"Kadro açıklanmadı · Şut adayları"}</p>
          {unique.length?<div className="scroll-table"><table className="goal-table" aria-label={team+" kadro ve şut tahmini"}>
            <thead><tr><th scope="col">Oyuncu</th><th scope="col">1+ isabet</th><th scope="col">2+ isabet</th><th scope="col">3+ isabet</th></tr></thead>
            <tbody>{unique.map(player=>{const prediction=clubLineup?undefined:players.find(row=>row.id===player.id);return <tr key={player.id}><th scope="row">{player.name}</th>
              <td>{prediction?formatProbability(prediction.atLeastOne):"—"}</td><td>{prediction?formatProbability(prediction.atLeastTwo):"—"}</td><td>{prediction?formatProbability(prediction.atLeastThree):"—"}</td>
            </tr>;})}</tbody>
          </table></div>:<p>Doğrulanmış oyuncu isabetli şut tahmini için yeterli maç, süre veya kadro verisi alınamadı. Eksik kayıtlar sıfır sayılmadı.</p>}
          {clubLineup&&<><p className="analysis-hint">Oyuncu şut yüzdesi için doğrulanmış şut ve süre geçmişi gerekiyor.</p>
            <details><summary>Resmî yedekler · {clubLineup.bench[index].length} oyuncu</summary><ul>{clubLineup.bench[index].map(name=><li key={name}>{name}</li>)}</ul></details></>}
        </div>;
      })}<small className="player-squad-note">—: Tahmin için veri yetersiz. Yüzdeler tahmini oynama süresine bağlıdır.</small></div>}
    {showMarket&&<details><summary>Ortak model karşılaştırması</summary>
      {market&&rows.length?<><p>ESPN üzerinden {market.provider} · Gözlem {formatKickoff(market.observedAt)} TSİ.</p>
        <div className="scroll-table"><table className="goal-table"><thead><tr><th scope="col">Model</th><th scope="col">1</th><th scope="col">X</th><th scope="col">2</th></tr></thead>
          <tbody>{rows.map(row=><tr key={row.label}><th scope="row">{row.label}</th>{row.p.map((value,index)=><td key={index}>{formatProbability(value)}</td>)}</tr>)}</tbody>
        </table></div></>:<p>MarketLens ve Shin için aynı kaynaktan üç maç sonucu oranı bekleniyor.</p>}
    </details>}
    {data?.source&&<a href={data.source} target="_blank" rel="noreferrer">ESPN maç kaynağı</a>}
  </section>;
}
