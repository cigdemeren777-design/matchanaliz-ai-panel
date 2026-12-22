"use client";
import {useEffect,useState} from "react";
import {ScenarioTable} from "./scenario-table";
import {NbaArchiveBacktest} from "./archive-backtest";
import archive from "./archive-backtest.json";
import {nbaSource,turkeyDay} from "./model";
import type {Scenarios} from "./scenarios";
import type {Board,Card} from "./model";
const signed=new Intl.NumberFormat("tr-TR",{maximumFractionDigits:1,signDisplay:"exceptZero"});
const score=new Intl.NumberFormat("tr-TR",{maximumFractionDigits:1});
const percent=new Intl.NumberFormat("tr-TR",{style:"percent",maximumFractionDigits:1});
const time=new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
const displayDate=new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"long",weekday:"long"});
const stateLabels={upcoming:"Başlamadı",live:"Canlı",final:"Bitti",postponed:"Ertelendi / iptal",unknown:"Durum doğrulanmadı"};
function shift(date:string,step:number){return new Date(Date.parse(date+"T12:00:00Z")+step*86_400_000).toISOString().slice(0,10);}
function validScenarios(s:Scenarios|undefined){
 if(s===undefined)return true;
 const matrix=(v:unknown,n:number)=>Array.isArray(v)&&v.length===n&&v.every(row=>
  Array.isArray(row)&&row.length===2&&row.every(p=>Number.isFinite(p)&&p>=0&&p<=1));
 return !!s&&matrix(s.half,3)&&matrix(s.total,2)&&matrix(s.margin,2);
}
function validBoard(data:unknown):data is Board {
 if(!data||typeof data!=="object")return false;
 const b=data as Partial<Board>;
 return typeof b.date==="string"&&typeof b.checkedAt==="string"&&typeof b.partial==="boolean"&&
   Array.isArray(b.games)&&b.games.every(g=>g&&typeof g.id==="string"&&typeof g.home?.name==="string"&&
     typeof g.away?.name==="string"&&Number.isFinite(Date.parse(g.tipoff))&&Object.hasOwn(stateLabels,g.state)&&
     (g.score===null||Array.isArray(g.score)&&g.score.length===2&&g.score.every(Number.isFinite))&&
     (g.projection===null||Number.isFinite(g.projection?.homeChance)&&Number.isFinite(g.projection?.awayChance)&&
     Number.isFinite(g.projection?.homePoints)&&Number.isFinite(g.projection?.awayPoints)&&g.projection?.homeForm&&g.projection?.awayForm));
}
export default function BasketballPanel(){
 const [today]=useState(()=>turkeyDay(Date.now()));
 const [date,setDate]=useState(today),[retry,setRetry]=useState(0);
 const [result,setResult]=useState<{date:string;board?:Board;error?:string}|null>(null);
 useEffect(()=>{
   const ctrl=new AbortController();
   fetch("/api/basketball?date="+encodeURIComponent(date),{signal:ctrl.signal})
    .then(async response=>{
      const json=await response.json();
      if(!response.ok)throw new Error(json&&typeof json==="object"&&"error" in json&&typeof json.error==="string"?json.error:"NBA verisi alınamadı.");
      if(!validBoard(json)||json.date!==date)throw new Error("NBA verisi doğrulanamadı.");
      if(!ctrl.signal.aborted)setResult({date,board:json});
    })
    .catch((err:unknown)=>{if(!ctrl.signal.aborted)setResult({date,error:err instanceof Error?err.message:"NBA verisi alınamadı."});});
   return ()=>ctrl.abort();
 },[date,retry]);
 const current=result?.date===date?result:null;
 const reload=()=>{setResult(null);setRetry(x=>x+1);};
 return <section className="nba-page" aria-label="NBA maçları ve tahminleri">
  <div className="panel nba-intro">
   <span className="eyebrow">BASKETBOL · NBA</span>
   <h2>NBA maç önü analizi</h2>
   <p>Türkiye saatine göre fikstür, skor ve deneysel maç önü tahmini.</p>
   <div className="nba-controls">
    <button type="button" className="button secondary" onClick={()=>setDate(today)}>Bugün</button>
    <button type="button" className="button secondary" onClick={()=>setDate(shift(today,1))}>Yarın</button>
    <label>Tarih <input type="date" aria-label="NBA maç tarihi" min={shift(today,-7)} max={shift(today,7)} value={date}
      onChange={e=>{if(e.target.value&&e.target.validity.valid)setDate(e.target.value);}}/></label>
    <button type="button" className="button secondary" onClick={reload}>Yenile</button>
   </div>
   <p className="nba-note">Kaynak: <a href={nbaSource} target="_blank" rel="noreferrer">ESPN NBA</a>. Başlayan maç için yeni tahmin üretilmez.</p>
  </div>
  <div className="panel">
   <h2>{displayDate.format(Date.parse(date+"T12:00:00Z"))}</h2>
   {!current&&<p role="status">NBA fikstürü ve takım formu yükleniyor…</p>}
   {current?.error&&<p role="status">{current.error}</p>}
   {current?.board&&<>
    {current.board.partial&&<p role="status">Kaynağın bir bölümü yanıt vermedi; liste veya analiz eksik olabilir.</p>}
    {!current.board.games.length&&<p role="status">{current.board.partial?"Bu tarih için maç listesi doğrulanamadı.":"Bu tarihte Türkiye saatine göre listelenen NBA maçı yok."}</p>}
    <div className="nba-grid">{current.board.games.map(g=><GameCard key={g.id} game={g}/>)}</div>
    <p className="nba-note">Son veri kontrolü: {time.format(new Date(current.board.checkedAt))} TSİ.</p>
   </>}
  </div>
  <NbaArchiveBacktest report={archive.report} eras={archive.eras}/>
  <details className="panel nba-method">
   <summary>Tahmin nasıl hesaplanıyor?</summary>
   <p>Her takımın tamamlanmış son 10 normal sezon maçından attığı ve yediği sayı kullanılır. Takım başına en az 5 maç gerekir. Ortalamalar 114 sayılık sabit başlangıç değerine doğru yumuşatılır; tarafsız saha yoksa ev sahibine küçük bir avantaj tanınır.</p>
   <p>Galibiyet ve sayı farkı hesabında sezon formu, dinlenme süresi ve varsa sezon başındaki rakip gücü dikkate alınır. İki takım da en az 10 maç oynadığında beklenen toplam sayıda son 10 maçın tahmini ile en fazla 20 maçın ortalaması eşit ağırlık taşır.</p>
   <p>230,5 çizgisi bu karma tahmin ve 19 sayılık standart sapmayla hesaplanır. 220,5 çizgisinde son 10 maç tahmini, takımların sezon boyunca lig ortalamasından ne kadar ayrıldığıyla birlikte değerlendirilir. Güncel lig verisi yoksa 228 sayı referans alınır. 210,5 çizgisi ve kısa geçmişli maçlar geçmiş hata dağılımını kullanır. Uzatmalar dahildir.</p>
   <p>Devre ve fark olasılıkları, her iki takımın kazanması durumunda geçmişteki benzer güç farklarına göre hesaplanır. Galip ve 220,5 alt/üst tahmini, galibiyet ile toplam sayı arasındaki ilişkiyi de hesaba katar.</p>
   <p>Tarafsız sahada mevcut formül kullanılır. Tahminler sakatlık, ilk beş veya oyuncu performansını içermez; gösterilen skor kesin sonuç değildir.</p>
  </details>
 </section>;
}
function GameCard({game:g}:{game:Card}){
 const m=g.projection;
 return <article className="nba-game">
  <div className="nba-meta"><span>{time.format(new Date(g.tipoff))} TSİ</span><span>{stateLabels[g.state]}</span></div>
  <h3><a href={"https://www.espn.com/nba/game/_/gameId/"+g.id} target="_blank" rel="noreferrer">{g.home.name} – {g.away.name}</a></h3>
  {g.score&&<p className="nba-result"><strong>{g.score[0]} – {g.score[1]}</strong><span>{g.state==="live"?"Canlı skor":"Maç sonucu"}</span></p>}
  {m?<>
    <div className="nba-prob" aria-label="Galibiyet olasılıkları">
     <div><small>Ev sahibi</small><strong>{percent.format(m.homeChance)}</strong></div>
     <div><small>Deplasman</small><strong>{percent.format(m.awayChance)}</strong></div>
    </div>
    <p className="nba-result"><strong>{score.format(m.homePoints)} – {score.format(m.awayPoints)}</strong><span>Beklenen skor</span></p>
    <p className="nba-note">Beklenen toplam: {score.format(m.homePoints+m.awayPoints)} sayı</p>
    <p className="nba-note">İlk yarı toplam sayı tahmini: {m.halfForecast?<><strong>{m.halfForecast.points} sayı</strong> · {m.halfForecast.quote?
      <>İddaa {score.format(m.halfForecast.quote.line)} çizgisi · Alt {score.format(m.halfForecast.quote.under)} / Üst {score.format(m.halfForecast.quote.over)} · {time.format(m.halfForecast.quote.observedAt)} TSİ</>:
      "Geçmiş devre skorlarına göre"}</>:"Yeterli devre skoru yok"}</p>
    {m.method==="validated-form"&&Number.isFinite(m.expectedMargin)&&<>
      <p className="nba-note">Beklenen fark (ev − deplasman): {signed.format(m.expectedMargin!)} sayı</p>
      {m.totalInterval?.length===2&&m.totalInterval.every(Number.isFinite)&&
       <p className="nba-note">Toplam sayı için yaklaşık %80 aralık: {score.format(m.totalInterval[0])}–{score.format(m.totalInterval[1])}</p>}
      {m.marginInterval?.length===2&&m.marginInterval.every(Number.isFinite)&&
       <p className="nba-note">Sayı farkı için yaklaşık %80 aralık: {signed.format(m.marginInterval[0])} ile {signed.format(m.marginInterval[1])}</p>}
      {m.pointThresholds&&<details>
        <summary>Sayı eşiği olasılıkları</summary>
        {m.pointThresholds.total.map(({points,chance})=><p key={points}>Toplam {score.format(points)} sayıyı aşar: <strong>{percent.format(chance)}</strong></p>)}
        <p>Ev sahibi en az 6 farkla kazanır: <strong>{percent.format(m.pointThresholds.homeBySix)}</strong></p>
      </details>}
    </>}
    {m.scenarios&&validScenarios(m.scenarios)&&<ScenarioTable home={g.home.name} away={g.away.name} data={m.scenarios}/>}
    <details><summary>Takım formu</summary>
     {[{team:g.home,form:m.homeForm},{team:g.away,form:m.awayForm}].map(({team,form})=><p key={team.id}>{team.name}: {form.games} maçta {form.wins} galibiyet, ortalama {score.format(form.scored)} sayı attı ve {score.format(form.allowed)} yedi.</p>)}
    </details>
   </>:g.state!=="final"&&<p className="nba-note">{g.reason}</p>}
 </article>;
}
