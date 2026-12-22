"use client";
import {useState} from "react";
import type {Forecast,Market} from "./model";
import {formatNumber,formatProbability} from "./model";
import {formatKickoff,formatHistoryDate} from "./fixtures";
import {iddaaSource,observationAge,oddsFreshness,matchedIddaaFixture} from "./iddaa-odds";
import {recommendations,matchRecommendations,recommendationLabel} from "./recommendations";
import {recommendationEvidence} from "./recommendation-evidence";
import type {Recommendation} from "./recommendations";
import {useOddsContext} from "./iddaa-odds-panel";
import {higherOddsAlternatives} from "./recommendation-explorer";
import type {IddaaMatchedEvent} from "./iddaa-odds";

export function matchedListing(fixture:{home:string;away:string;kickoff:string},event?:IddaaMatchedEvent){
  return matchedIddaaFixture(event,fixture.home,fixture.away,Date.parse(fixture.kickoff))?event:undefined;
}

function BookmakerSearch({event}:{event:IddaaMatchedEvent}) {
  const [message,setMessage]=useState("");
  async function copy(name:string){
    try {await navigator.clipboard.writeText(name);setMessage(`${name} kopyalandı. İddaa aramasına yapıştır.`);}
    catch {setMessage(`Kopyalama kullanılamadı. Bu adı seçip kopyala: ${name}`);}
  }
  return <div className="bookmaker-search">
    <strong>İddaa’da bu adla ara</strong>
    <div className="analysis-buttons">{[event.home,event.away].map((name,i)=><button type="button" className="button secondary" key={i} onClick={()=>void copy(name)} aria-label={`${name} adını kopyala`}>{name} · Kopyala</button>)}</div>
    {message&&<p role="status">{message}</p>}
    <details><summary>Uygulamada bulamıyor musun?</summary>
      <p>Takımları tek tek, yukarıdaki bülten adlarıyla ara. “Popüler” dahil tüm filtreleri temizle; Futbol bülteninde {formatKickoff(event.kickoff)} TSİ tarihini kontrol et. Maç başlamadıysa canlı liste yerine maç öncesi bülteni kullan.</p>
      <p>Bu adlar alınan İddaa bültenine aittir; uygulamadaki anlık görünürlük ayrıca doğrulanmadı. Pazar kapanmış veya listeden kaldırılmış olabilir.</p>
      <a href={iddaaSource} target="_blank" rel="noreferrer">Resmî futbol bültenini aç</a>
    </details>
  </div>;
}

export function RecommendationDetails({row,showMatch=false,now,bookmakerEvent}:{row:Recommendation;showMatch?:boolean;now:number;bookmakerEvent?:IddaaMatchedEvent}) {
  const age=observationAge(row.observedAt,now,row.quoteClock);
  const fresh=age!==null&&age<=oddsFreshness;
  const evidence=recommendationEvidence(row.forecast,row.market,now);
  const corner=row.market.startsWith("count:corners");
  const listing=matchedListing(row.forecast.fixture,bookmakerEvent);
  return <>
    {showMatch&&<><h4>{listing?.home??row.forecast.fixture.home} – {listing?.away??row.forecast.fixture.away}</h4><p>{formatKickoff(row.forecast.fixture.kickoff)} TSİ · {row.forecast.feed.league.name}</p></>}
    {showMatch&&listing&&(listing.home!==row.forecast.fixture.home||listing.away!==row.forecast.fixture.away)&&<p className="analysis-hint">İstatistik kaynağındaki ad: {row.forecast.fixture.home} – {row.forecast.fixture.away}</p>}
    <b>{recommendationLabel(row.market)} · {formatProbability(row.p)}</b>
    <p>İddaa: {fresh&&row.odd!==null?formatNumber(row.odd,2):"Güncel oran alınamadı"}
      {fresh&&row.observedAt!==undefined&&<> · {new Date(row.observedAt).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul"})} TSİ</>}</p>
    <p><a href={iddaaSource} target="_blank" rel="noreferrer">İddaa kaynağı</a> · <a href={evidence.sourceUrl??"#analysis"} target="_blank" rel="noreferrer">{evidence.source}</a></p>
    {listing&&<BookmakerSearch key={JSON.stringify([listing.id,listing.home,listing.away,listing.kickoff])} event={listing}/>}
    {row.minimumSelections!==undefined&&<p className="analysis-hint">Kaynak maç sayısı kısıtı: {row.minimumSelections??"Doğrulanamadı; otomatik kupona alınmaz"}.</p>}
    {fresh&&row.marketReference!==undefined&&<p className="analysis-hint">Tam pazarın fiyatlarından marj orantılı çıkarılarak bulunan piyasa referansı: {formatProbability(row.marketReference)}. Modelden farkı {formatNumber(Math.abs(row.p-row.marketReference)*100,1)} yüzde puan.{Math.abs(row.p-row.marketReference)>=.2?" Büyük ayrışma: yalnız analizde gösterilir, otomatik kupona alınmaz. Bu tek başına fırsat veya kâr kanıtı değildir.":" Bu, bağımsız bir tahmin değildir."}</p>}
    <details><summary>Neden bu tercih? · Son 5 maç ve riskler</summary>
      <ul>{row.reasons.filter(reason=>!evidence.support.includes(reason)&&!evidence.contrary.includes(reason)).map(reason=><li key={reason}>{reason}</li>)}</ul>
      <p><b>Destekleyen bulgular</b></p><ul>{evidence.support.map((reason,i)=><li key={i}>{reason}</li>)}</ul>
      <p><b>Zayıflatan bulgular ve sınırlar</b></p><ul>{evidence.contrary.map((reason,i)=><li key={i}>{reason}</li>)}</ul>
      <p>{evidence.scope}</p>
      {evidence.teams.map(team=><div key={team.name} className="recommendation-evidence">
        <h4>{team.name} · {team.sample}/5 maç</h4>
        <p>Attığı/yediği gol: {team.gf}/{team.ga} · 2,5 üst: {team.over25}/{team.sample} · 2,5 alt: {team.under25}/{team.sample} · KG Var: {team.btts}/{team.sample}.</p>
        <p>Son beş kaydın ilgili ev/deplasman koşulundaki {team.venueSample} maçı (tarafsız saha hariç): {team.venueGf} gol attı, {team.venueGa} gol yedi. İlk yarı skoru {team.halfSample}, isabetli şut verisi {team.shotsSample} kayıtta mevcut. Toplam şut verisi bu kaynakta ayrı doğrulanmadı.</p>
        <div className="scroll-table"><table className="goal-table"><thead><tr><th>Tarih · maç</th><th>Saha</th><th>Skor</th><th>İlk yarı</th><th>İsabetli şut</th>{corner&&<th>{row.market.includes("cornersFirstHalf")?"İlk yarı korneri":"Maç korneri"}</th>}<th>Rakip lig puan/maç</th></tr></thead><tbody>
          {team.records.map(record=><tr key={record.id}><th scope="row">{formatHistoryDate(record)}<br/>{record.sourceUrl?<a href={record.sourceUrl} target="_blank" rel="noreferrer">{record.home} – {record.away}</a>:<>{record.home} – {record.away}</>}</th><td>{record.venue==="neutral"?"Tarafsız":record.venue==="home"?"Ev":"Deplasman"}</td><td>{record.score.join("–")}</td><td>{record.halfScore?.join("–")??"Veri yok"}</td><td>{record.shotsOnTarget?.join("–")??"Veri yok"}</td>{corner&&<td>{(row.market.includes("cornersFirstHalf")?record.cornersFirstHalf:record.corners)?.join("–")??"Veri yok"}</td>}<td>{record.opponentPpg===null?"Veri yok":`${formatNumber(record.opponentPpg,2)} (${record.opponentSample} maç)`}</td></tr>)}
        </tbody></table></div>
        <p className="analysis-hint">Skor ve şut sütunları ev sahibi–deplasman sırasındadır. Rakip puan ortalaması, ilgili geçmiş karşılaşmadan önceki kayıtlardan hesaplanır; küçük örneklem güçlü rakip kanıtı değildir.</p>
      </div>)}
      <p className="analysis-hint">Son beş maçın görülme sıklığı model yüzdesi değildir. Model uzun dönem takım/lig verisini kullanır; tablolar tercih dayanağını ve sınırlarını incelemek içindir.</p>
    </details>
  </>;
}

export function MatchRecommendationPanel({forecast,scenario,add,full,selected,at}:{forecast:Forecast;scenario:boolean;add:(id:string,market:Market)=>void;full:boolean;selected:Market[];at?:number}) {
  const context=useOddsContext();
  const [open,setOpen]=useState(false);
  const [minimumOdd,setMinimumOdd]=useState("1,50"),[visible,setVisible]=useState(6);
  const key=[forecast.fixture.id,forecast.fixture.kickoff,forecast.homeGoals,forecast.awayGoals,scenario].join("|");
  const [previousKey,setPreviousKey]=useState(key);
  if(previousKey!==key){setPreviousKey(key);setOpen(false);}
  const [observedAt]=useState(Date.now);
  const now=context?.now??at??observedAt;
  const allRows=recommendations(forecast,context?.data??null,now);
  const rows=matchRecommendations(allRows,true);
  const threshold=Number(minimumOdd.replace(",","."));
  const validThreshold=Number.isFinite(threshold)&&threshold>1;
  const sourceMatched=matchedIddaaFixture(context?.data?.event,forecast.fixture.home,forecast.fixture.away,Date.parse(forecast.fixture.kickoff));
  const higher=validThreshold&&sourceMatched?higherOddsAlternatives(allRows,now,{minimumOdd:threshold,excludeMarkets:rows.map(row=>row.market)}):[];
  if(!rows.length)return <section className="analysis-scope"><h3>Maça özel kupon önerileri</h3><p>Öneriler yalnız yeterli model verisi bulunan ve henüz başlamamış maçlarda oluşturulur.</p></section>;
  return <section className="analysis-scope recommendation-panel">
    <h3>Maça özel kupon önerileri</h3>
    <button type="button" className="button primary" onClick={()=>setOpen(true)}>Kupon oluştur</button>
    {open&&<><p>Güncel İddaa oranı bulunan seçimler önce gösterilir. {scenario?"Etkin kadro senaryosu kullanıldı.":"Temel model kullanıldı."} Her kart ayrı bir alternatiftir.</p>
      <div className="recommendation-grid">{rows.map(row=><article className="recommendation-card" key={row.market}>
        <small>{row.family}</small><RecommendationDetails row={row} now={now} bookmakerEvent={context?.data?.event}/>
        <button type="button" className="button secondary" disabled={full||selected.includes(row.market)} onClick={()=>{if(Date.now()<Date.parse(forecast.fixture.kickoff))add(forecast.fixture.id,row.market);}}>{selected.includes(row.market)?"Kupona eklendi":"Kupona ekle"}</button>
      </article>)}</div>
      <h4>Daha yüksek oranlı alternatifler</h4>
      <label className="analysis-field">En düşük gerçek oran<input inputMode="decimal" value={minimumOdd} onChange={e=>{setMinimumOdd(e.target.value);setVisible(6);}}/></label>
      <p className="analysis-hint">Üst oran sınırı yok. Yalnız güncel gerçek fiyatı bulunan ek tercihler listelenir. Sıralama model olasılığını da dikkate alır; yüksek oran, daha güçlü tahmin veya kâr anlamına gelmez.</p>
      {!validThreshold&&<p role="alert">1&apos;den büyük bir alt oran gir.</p>}
      {validThreshold&&!higher.length&&<p>Bu eşikte güncel gerçek fiyatla doğrulanmış ek tercih bulunamadı. Oran uydurulmadı.</p>}
      <div className="recommendation-grid">{higher.slice(0,visible).map(row=><article className="recommendation-card" key={row.market}>
        <small>{row.family} · {row.p<.6?"Daha yüksek risk":"Ek alternatif"}</small><RecommendationDetails row={row} now={now} bookmakerEvent={context?.data?.event}/>
        <p className="analysis-hint">Modelde gerçekleşmeme ihtimali: {formatProbability(1-row.p)}.</p>
        <button type="button" className="button secondary" disabled={full||selected.includes(row.market)} onClick={()=>{if(Date.now()<Date.parse(forecast.fixture.kickoff))add(forecast.fixture.id,row.market);}}>{selected.includes(row.market)?"Kupona eklendi":"Kupona ekle"}</button>
      </article>)}</div>
      {higher.length>visible&&<button type="button" className="button secondary" onClick={()=>setVisible(n=>n+6)}>Daha fazla alternatif göster ({higher.length-visible})</button>}
      <p className="analysis-hint">Yüksek olasılık kâr garantisi değildir. Aynı maçtan birden fazla seçim kuponda ortak olay hesabıyla değerlendirilir; ayrı oranlar birleşik bahis oranı olarak çarpılmaz.</p>
    </>}
  </section>;
}
