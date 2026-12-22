"use client";
import {useState} from "react";
import {formatProbability,marketAvailable,markets} from "./model";
import type {Forecast} from "./model";
import {formContext} from "./form-context";
import report from "../data/market-validation.json";

type Metric={n:number;b:number[];ll:number[];interval:number[]};
const results:Record<string,Record<string,Metric>>=report;
const decimal=(v:number)=>v.toFixed(5).replace(".",",");
const pools=[
  ["original","İlk 5 lig"],["external","Diğer 3 lig"],
  ["oldOriginal","2023/24 · İlk 5"],["oldExternal","2023/24 · Diğer 3"]
];
const leagueCodes:Record<string,string>={ENG:"E0",TUR:"T1",ESP:"SP1",NED:"N1",GER:"D1",FRA:"F1",ITA:"I1",POR:"P1"};

const popular=["btts","away-over-1.5","iy-away","over-2.5","home","draw","away"];
export function FormPanel({forecast,selected,now,scenario}:{forecast:Forecast;selected:string[];now:number;scenario:boolean}){
  const [choice,setChoice]=useState("");
  if(forecast.live||forecast.fixture.dateOnly||forecast.feed.league.cup||forecast.fixture.neutral||forecast.basis==="national")return null;
  const choices=markets.filter(m=>m.segment!=="rest"&&marketAvailable(forecast,m.id));
  const priority=[...new Set([...selected,...popular])];
  const top=priority.flatMap(id=>choices.filter(m=>m.id===id));
  const id=choices.find(m=>m.id===choice)?.id??top[0]?.id;
  const result=id&&formContext(forecast,id,now);
  if(!result)return null;
  const {home,away,local,visitor,pair,base,candidate,firstResult,leagueN,leagueRate}=result;
  const ratio=(s:typeof home)=>s.n?s.hits+" / "+s.n:"Veri yok";
  const metric=results.external[id];
  const [country,tier]=forecast.feed.league.slug?.split("_")??[];
  const code=tier==="1"?leagueCodes[country]:undefined;
  const groups=code&&results[code]?[...pools,[code,"Bu lig"]]:pools;
  const evidence=!metric?"Bu seçenek için karşılaştırmalı test yok.":
    metric.interval[1]<0?"Üç ek ligde deneysel tahminin hatası daha düşüktü.":
    metric.interval[0]>0?"Üç ek ligde deneysel tahminin hatası daha yüksekti.":
    "Üç ek ligde iki yöntemin farkı belirsiz.";
  return <section className="team-news" aria-label="Seçimin geçmişi">
    <h3>Seçimin geçmişi</h3>
    <label className="analysis-field">Gol veya sonuç pazarı
      <select style={{maxWidth:"100%",width:"100%"}} value={id} onChange={e=>setChoice(e.target.value)}>
        {[...top,...choices.filter(m=>!priority.includes(m.id))].map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
      </select>
    </label>
    <div className="team-news-grid">
      <div className="team-news-side"><strong>{forecast.fixture.home}</strong><p>Son 10 maç · {ratio(home)}<br/>İç sahada · {ratio(local)}</p></div>
      <div className="team-news-side"><strong>{forecast.fixture.away}</strong><p>Son 10 maç · {ratio(away)}<br/>Deplasmanda · {ratio(visitor)}</p></div>
    </div>
    <p>Son 5 karşılaşmaları · <b>{ratio(pair)}</b></p>
    <div className="team-news-scenario">
      <div className="market-comparison">
        <div><span>{scenario?"Kadro senaryosu":"Ana model"} · Kupon hesabı</span><strong>{formatProbability(base)}</strong></div>
        <div><span>{firstResult?"Lig dengesi":"Form dahil"} · Deneysel</span><strong>{formatProbability(candidate)}</strong></div>
      </div>
      <p>{candidate===null?(firstResult?"En az 60 geçerli devre skoru gerekiyor.":"Her takım için en az 5 geçerli skor gerekiyor."):
        firstResult?("Ligdeki "+leagueN+" maçta bu devre sonucunun oranı "+formatProbability(leagueRate)+"."):result.unique+" farklı maç kullanıldı."}</p>
      <p>{evidence} Deneysel yüzde kuponu değiştirmez.</p>
      <details><summary>Hesaplama ve 8 liglik test</summary>
        {metric&&<>
          <p>Ortalama Brier hatası · Düşük değer daha iyi. Sonuçlar tek seçim içindir ve kadro etkisi içermez.</p>
          <div className="scroll-table"><table className="team-news-comparison">
            <thead><tr><th>Grup</th><th>Maç</th><th>Ana</th><th>Deneysel</th></tr></thead>
            <tbody>{groups.map(([key,label])=>{
              const entry=results[key]?.[id];
              return entry?<tr key={key}><th>{label}</th><td>{entry.n} maç</td><td>{decimal(entry.b[0])}</td><td>{decimal(entry.b[2])}</td></tr>:null;
            })}</tbody>
          </table></div>
          <p>İlk 5 lig İngiltere, İspanya, Türkiye, Hollanda ve Almanya. Üç ek lig İtalya, Fransa ve Portekiz. İlk iki satır 2025/26 ve arşivdeki 2026/27 dönemini gösterir. 2023/24 ayrıca sınandı. Aynı günün skorları çıkarıldı.</p>
          <p>Ek liglerde hata farkı için yaklaşık %95 aralık {decimal(metric.interval[0])} ile {decimal(metric.interval[1])}. Aynı günün maçları birlikte değerlendirildi. Aralık sıfırı kapsıyorsa fark belirsizdir. Çoklu karşılaştırma düzeltmesi yapılmadı.</p>
        </>}
        <p>Takımlar bugünkü taraflarına yerleştirilir. Örneğin deplasman 2+ gol için ev sahibinin yediği, rakibinin attığı goller sayılır. Son üç yılda kaynağa giren maçlar kullanılır. Eksik devre skorları devre hesabına girmez.</p>
        {firstResult?<p>İlk yarı sonucunda ana modele %90, ligin devre sıklığına %10 ağırlık verilir. Takım ve ikili geçmiş sayıları bilgi amaçlıdır.</p>:
          <p>Son 10 maçın ağırlığı 1, aynı saha koşulundaki son 10 maçın 1,25 ve son 5 ikili maçın 1,5. Çakışan maç yalnızca en yüksek ağırlığı alır. Sıklık ile model arasındaki farkın en çok %20’si uygulanır.</p>}
      </details>
    </div>
  </section>;
}
