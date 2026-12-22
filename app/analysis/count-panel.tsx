"use client";
import {useEffect,useMemo,useState} from 'react';
import {estimateCountTotals,jointProbabilityBounds,poissonCountOver} from './count-model';
import {countHistorySample,countMatchTotal,minimumCountMatches,targetCountMatches,recentCountWindow,recentFirstHalfCards} from './count-history';
import type {CountHistory, RecentCountMatch} from './count-history';
import {cornerForm,recentCornerEstimate} from './corner-form';
import {espnLeagues} from './match-insights';
import {formatKickoff,predictionCutoff,sameTeam} from './fixtures';
import type {Candidate,Score} from './fixtures';
import {over,preferLeagueCornerTotals} from './set-pieces';
import type {SetPieceForecast} from './set-pieces';
import {calculateForecast,eventProbability,formatProbability,formatNumber} from './model';
import type {Forecast} from './model';
import {IddaaQuote,useOddsContext} from './iddaa-odds-panel';
import {countMarketId} from './iddaa-odds';
import {CountComparisonPanel} from './count-comparison-panel';

import {automaticCountLines} from './automatic-count-lines';
import {DetailSourceNotice} from './detail-source-notice';
import {SourceStorageNotice} from './source-storage-notice';
import {TeamShotPanel} from './team-shot-panel';
import type {AutomaticCountKind} from './automatic-count-lines';
import {championsLeagueCardHistory} from './champions-league-cards';
import {championsLeagueCountHistory,europeanLeagueCountHistory,leagueCardTotal,leagueCountForecast,leagueCountHistory,leagueTeamCorners} from './league-count-history';
import {countCalibrationFrom} from './count-calibration';
import {reviewedCountHistory} from './reviewed-count-history';
import {finalMatchCounts} from './final-counts';
import {LinkOut} from '../reporting';
import {CountJournalPanel,useCountJournal} from './count-journal-panel';
import {combineCountResults} from './count-journal';
import {countKinds} from './count-history';
function cardMissingReason(reason?:string) {
 const messages:Record<string,string>={
  "missing-card-totals":"Kaynakta toplam kart istatistiği eksik",
  "missing-event-log":"Kaynak kart olaylarını sunmadı",
  "incomplete-commentary":"Maç anlatımı ilk yarıyı doğrulamaya yetmiyor",
  "unsupported-card-convention":"İkinci sarı/kırmızı kart sayımı belirsiz",
  "invalid-card-event":"Kartın takımı veya devresi eksik",
  "conflicting-card-event":"Kart olayları çelişiyor",
  "card-total-mismatch":"Kart olayları ile maç toplamı uyuşmuyor",
  "conflicting-sources":"Olay listesi ile maç anlatımı uyuşmuyor",
  "extra-time":"Uzatmalı maçın kartları normal süreden ayrılamadı",
  "unverified-zero":"Sıfır kart kaydı için istatistik kapsamı yetersiz",
 };
 return reason?messages[reason]??"İlk yarı kart verisi doğrulanamadı":"Maç istatistikleri kaynaktan alınamadı";
}

export function CountPanel({candidate,automatic,teamShotsAt,forecast,baseForecast=forecast,now}:{
 candidate:Candidate;automatic?:SetPieceForecast|null;compact?:boolean;teamShotsAt?:number;forecast?:Forecast|null;baseForecast?:Forecast|null;now?:number;
}){
 const {fixture,feed}=candidate;
 const {home,away}=fixture;
 const [historyState,setHistoryState]=useState<{params:string;value:CountHistory}|null>(null);
 const [domesticState,setDomesticState]=useState<{params:string;value:CountHistory}|null>(null);
 const [attempt,setAttempt]=useState(0);
 const [initialClock]=useState(Date.now);
 const at=now??teamShotsAt??initialClock;
 const supported=!fixture.dateOnly&&Object.hasOwn(espnLeagues,feed.league.slug);
 const params=new URLSearchParams({league:feed.league.slug,home,away,kickoff:fixture.kickoff,
   referee:"1",
   ...(teamShotsAt !== undefined ? {shots:"1"} : {})}).toString();
 const history=historyState?.params===params?historyState.value:null;
 const allowDomestic=fixture.championsLeaguePhase===true||fixture.europeanLeaguePhase===true;
 const cutoff=predictionCutoff(fixture,at);
 const teamCorners=useMemo(()=>leagueTeamCorners(candidate,cutoff,automatic?.corners),[candidate,cutoff,automatic]);
 const goals=useMemo(():Score|undefined=>{
  if(cutoff<countCalibrationFrom)return undefined;
  const before=baseForecast?.status==='live'?calculateForecast(candidate,cutoff-1).forecast:baseForecast;
  return before?[before.homeGoals,before.awayGoals]:undefined;
 },[candidate,cutoff,baseForecast]);
 const cardTotal=useMemo(()=>automatic?.cards?.strengthBaseline?null:leagueCardTotal(candidate,cutoff,goals),[automatic, candidate,cutoff,goals]);
 const domestic=allowDomestic ? (domesticState?.params===params?domesticState.value:null) : leagueCountHistory(feed,home,away,cutoff);
 const reviewed=reviewedCountHistory(candidate,cutoff);
 const phase=championsLeagueCountHistory(candidate,cutoff)??europeanLeagueCountHistory(candidate,cutoff);
 const missingLeagueModel=!automatic?.cards||!automatic.corners||!automatic.cornersFirstHalf;
 const archiveForecast=!allowDomestic&&domestic&&missingLeagueModel ? leagueCountForecast(candidate,cutoff) : null;
 const countForecast=archiveForecast&&automatic ? {...automatic,cards:automatic.cards??archiveForecast.cards,
   corners:automatic.corners??archiveForecast.corners,cornersFirstHalf:automatic.cornersFirstHalf??archiveForecast.cornersFirstHalf} : automatic??archiveForecast;
 const retry=()=>{setHistoryState(null);setDomesticState(null);setAttempt(value=>value+1);};

 useEffect(()=>{
  if(!supported) return;
  const controller=new AbortController();
  fetch("/api/match-count-history?"+params+(attempt>0?"&refresh=1":""),{signal:controller.signal})
    .then(async response=>await response.json() as CountHistory)
    .then(value=>{if(!controller.signal.aborted) setHistoryState({params,value});})
    .catch(()=>{if(!controller.signal.aborted) setHistoryState({params,value:{status:"unavailable"}});});
  if (allowDomestic) {
   fetch("/api/match-count-history?"+params+"&domestic=1",{signal:controller.signal})
    .then(async response=>await response.json() as CountHistory)
    .then(value=>{if(!controller.signal.aborted)setDomesticState({params,value});})
    .catch(()=>{if(!controller.signal.aborted)setDomesticState({params,value:{status:"unavailable"}});});
  }
  return ()=>controller.abort();
 },[params,supported,attempt,allowDomestic]);

 const detailHistory=[reviewed,history,phase,domestic].find(source=>source?.teams?.some(rows=>rows.length));
 const phaseCards=championsLeagueCardHistory(candidate,at);
 const report=finalMatchCounts(candidate,at,history);
 const kickoff=Date.parse(fixture.kickoff);
 const journalMatch=!fixture.dateOnly&&Number.isFinite(kickoff)&&Number.isInteger(feed.season)&&feed.league.id&&fixture.id
   ? {id:fixture.id,leagueId:feed.league.id,season:feed.season,home,away,kickoff:fixture.kickoff} : null;
 const shouldRecover=kickoff+2*3_600_000<=at&&at<kickoff+10*86_400_000&&fixture.regularTimeVerified!==false&&
   countKinds.some(kind=>typeof report?.[kind]?.value!=="number");
 const journal=useCountJournal(journalMatch,shouldRecover);
 const saved=journal.data?.match?.resolved;
 const final=saved?combineCountResults(saved,report??{}):report;
 const referee=history?.referee;
 return <>{teamShotsAt !== undefined && <TeamShotPanel candidate={candidate} now={teamShotsAt} goals={goals} history={history} supplemental={[domestic,phase]}
   checking={supported && !history && (!allowDomestic||!domestic)}/>}
 <section className="analysis-scope">
  <h3>Korner ve kart analizi</h3>
  {final&&countKinds.some(kind=>final[kind])&&<div className="scroll-table"><table className="goal-table" aria-label="Gerçekleşen kart ve korner sayıları">
   <caption>Gerçekleşen sayılar · normal süre</caption>
   <thead><tr><th scope="col">İstatistik</th><th scope="col">Toplam</th><th scope="col">Kaynak</th></tr></thead>
   <tbody>{([
     ["cornersFirstHalf","İlk yarı korneri"],["corners","Maç korneri"],
     ["cardsFirstHalf","İlk yarı kart adedi"],["cards","Maç kart adedi"],
   ] as const).map(([kind,label])=>{
    const row=final[kind];
    return row&&<tr key={kind}><th scope="row">{label}</th><td>{row.value??"Çelişkili"}</td>
     <td>{row.sources.map((source,index)=><span key={source}>{index?" · ":""}<LinkOut href={source}>Kaynak {index+1}</LinkOut></span>)}</td></tr>;
   })}</tbody>
  </table></div>}
  {referee&&<p><strong>Hakem profili</strong> · <LinkOut href={referee.source}>{referee.name}</LinkOut>
   {referee.average!==null?<> · Aynı organizasyonda {referee.matches} maç, maç başına {formatNumber(referee.average,1)} kart</>
    :<> · Kart ortalaması için doğrulanmış geçmiş bulunamadı</>}</p>}
  <CountJournalPanel strength={!!baseForecast?.strength} journal={journal} upcoming={!!journalMatch&&!fixture.score&&kickoff>at}/>
  <DetailSourceNotice issues={history?.sourceIssues} reload={retry}/>
  <SourceStorageNotice usage={history?.sourceStorage}/>
  <details className="analysis-scope"><summary>Takımların kart ve korner karşılaştırması</summary>
  <CountComparisonPanel home={home} away={away} automatic={countForecast} teamCorners={teamCorners} history={history} phase={phase} domestic={reviewed??domestic} cutoff={cutoff}/>
  </details>
  {(['cards','cardsFirstHalf','corners','cornersFirstHalf'] as const).map(kind=>{
    const samples=(source:CountHistory)=>countHistorySample(source,kind,cutoff,phaseCards);
    const hasSamples=(source:CountHistory|null,min=minimumCountMatches)=>!!source&&samples(source)>=min;
    const reviewedTotals=kind==="corners"||kind==="cards"?reviewed:null;
    const primary=[history,domestic,reviewedTotals].find(source=>hasSamples(source));
    const evidence=primary??(hasSamples(phase,2)?phase:null)??[history,phase,domestic,reviewedTotals]
      .filter((source):source is CountHistory=>!!(kind==='cardsFirstHalf'?source?.recent:source?.teams))
      .sort((a,b)=>samples(b)-samples(a))[0]??history??domestic??reviewedTotals;
    return <CountMetric key={params+kind} candidate={candidate} automatic={countForecast} cardTotal={kind==='cards'?cardTotal:null} kind={kind} history={evidence} at={at}
      phaseArchive={!!phase&&evidence===phase} supported={supported||!!domestic||!!reviewed||!!phase} reload={retry} forecast={forecast}/>;
  })}
  {!!detailHistory?.teams?.some(rows=>rows.length)&&<details>
    <summary>Kaynaklı geçmiş maçlar</summary>
    {detailHistory.teams.map((rows,index)=><div key={index}>
      <h4>{index===0?home:away}</h4>
      {rows.length?<div className="scroll-table"><table className="goal-table">
        <thead><tr><th scope="col">Maç</th><th scope="col">Sarı</th><th scope="col">Kırmızı</th><th scope="col">Korner</th><th scope="col">İY toplam korner</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.id}>
          <th scope="row"><a href={row.sourceUrl??"https://www.espn.com/soccer/match/_/gameId/"+row.id} target="_blank" rel="noreferrer">{row.home} – {row.away}</a>{row.corroborationUrl&&<> · <a href={row.corroborationUrl} target="_blank" rel="noreferrer">İkinci kaynak</a></>}<br/><small>{formatKickoff(row.kickoff)} TSİ · {row.competition}</small></th>
          <td>{row.yellow?.join("–")??"—"}</td><td>{row.red?.join("–")??"—"}</td><td>{row.corners?.join("–")??"—"}</td><td>{row.cornersFirstHalf??"—"}</td>
        </tr>)}</tbody>
      </table></div>:<p>Takımın doğrulanmış maç istatistiği bulunamadı.</p>}
    </div>)}
  </details>}
 </section></>;
}

export function CountMetric({candidate,automatic,cardTotal,kind,history,supported,reload,forecast,phaseArchive=false,at}:{candidate:Candidate;automatic?:SetPieceForecast|null;cardTotal?:ReturnType<typeof leagueCardTotal>;kind:AutomaticCountKind;history:CountHistory|null;phaseArchive?:boolean;supported:boolean;reload:()=>void;forecast?:Forecast|null;at?:number}){
 const {fixture}=candidate,{home,away}=fixture;
 const odds=useOddsContext();
 const [initialClock]=useState(Date.now);
 const now=at??initialClock;
 const options=[
  {key:"cards" as const,label:"Sarı + kırmızı kart adedi",value:automatic?.cards},
  {key:"cardsFirstHalf" as const,label:"İlk yarı kart adedi",value:undefined},
  {key:"corners" as const,label:"Maç korneri",value:automatic?.corners},
  {key:"cornersFirstHalf" as const,label:"İlk yarı korneri",value:automatic?.cornersFirstHalf},
 ];
 const selected=options.find(option=>option.key===kind)??options[0];
 const firstHalf=selected.key==="cornersFirstHalf";
 const halfCards=selected.key==="cardsFirstHalf";
 const isCorner=selected.key==="corners"||selected.key==="cornersFirstHalf";
 const cutoff=predictionCutoff(fixture,now);
 const cornerWindow=(rows:RecentCountMatch[])=>recentCountWindow(rows,cutoff,
   row=>(firstHalf?row.stats?.firstHalfByTeam:row.stats?.corners)??null);
 const cornerWindows:[RecentCountMatch[],RecentCountMatch[]]|undefined=isCorner&&history?.recent
   ?[cornerWindow(history.recent[0]),cornerWindow(history.recent[1])]:undefined;
 const forms=cornerWindows?.map(rows=>cornerForm(rows,firstHalf));
 const leagueMean=cardTotal?.expected??(selected.value?selected.value.home+selected.value.away:undefined);
 const preferLeague=leagueMean!==undefined&&(selected.value?.strengthBaseline||history?.domestic||preferLeagueCornerTotals(candidate.feed.league.slug,firstHalf));
 const recent=forms&&!preferLeague?recentCornerEstimate(forms[0],forms[1],leagueMean):null;
 const phaseCards=halfCards?championsLeagueCardHistory(candidate,now):[];
 const cardRecords=halfCards?history?.recent?.map(rows=>recentFirstHalfCards(rows,cutoff,phaseCards)):undefined;
 const usesPhaseCards=cardRecords?.some(rows=>rows.some(row=>row.phaseEvidence));
 const totals=halfCards?cardRecords?.map(rows=>rows.flatMap(row=>row.total===null?[]:[row.total])):history?.teams?.map(rows=>rows.flatMap(row=>{
  const total=countMatchTotal(row,selected.key);
  return total===null?[]:[total];
 }).slice(0,targetCountMatches));
 const count=totals?totals.map(values=>values.length):[0,0];
 const samples=!cardTotal&&!selected.value&&totals&&count.every(n=>n>=(phaseArchive?2:minimumCountMatches))?totals:null;
 const expected=recent?.lambda??leagueMean??(samples?estimateCountTotals(samples[0],samples[1],4.5):null)?.lambda;
 const chanceAt=(limit:number)=>recent?poissonCountOver(recent.lambda,limit):
  cardTotal?over(cardTotal.total,limit):selected.value?over(selected.value.total,limit):samples?estimateCountTotals(samples[0],samples[1],limit).over:undefined;
 const cornersOver=kind==="corners"&&forecast?.status==="upcoming"&&Date.parse(fixture.kickoff)>now?chanceAt(8.5):undefined;
 const combo=cornersOver!==undefined&&forecast?jointProbabilityBounds(eventProbability(forecast,["over-2.5"]),cornersOver):null;
 const lines=automaticCountLines(kind,chanceAt,fixture,odds?.data,odds?.now??now);
 const central=lines.central;
 const sample=cardTotal?.sample??selected.value?.sample;
 return <section className="analysis-scope" aria-label={selected.label+' otomatik tahmin'}>
  <h4>{selected.label}</h4>
  {combo&&<p><b>3+ gol ve 9+ korner</b> · {formatProbability(combo.lower)}–{formatProbability(combo.upper)}. Birleşik olasılığın alt ve üst sınırları.</p>}
  {expected!==undefined?<>
    <p>Beklenen toplam <b>{formatNumber(expected)}</b></p>
    {central&&<p className="automatic-count-summary"><strong>{formatNumber(central.line,1)} {central.over>=central.under?'Üst':'Alt'} · {formatProbability(Math.max(central.over,central.under))}</strong>
      <span className="analysis-hint"> · {lines.bookmaker?'İddaa çizgisi':'Model çizgisi'}</span></p>}
    <div className="scroll-table"><table className="goal-table" aria-label={selected.label+' alt üst olasılıkları'}>
      <thead><tr><th scope="col">Çizgi</th><th scope="col">Üst</th><th scope="col">Alt</th></tr></thead>
      <tbody>{lines.rows.map(row=><tr key={row.line}><th scope="row">{formatNumber(row.line,1)}</th>
        <td>{formatProbability(row.over)}{isCorner&&lines.bookmaker&&<IddaaQuote marketId={countMarketId(firstHalf?'cornersFirstHalf':'corners','over',row.line)}/>}</td>
        <td>{formatProbability(row.under)}{isCorner&&lines.bookmaker&&<IddaaQuote marketId={countMarketId(firstHalf?'cornersFirstHalf':'corners','under',row.line)}/>}</td></tr>)}</tbody>
    </table></div>
  </>:supported&&!history?null:<p role="status">Yeterli doğrulanmış veri yok; bu istatistik için olasılık hesaplanmadı.</p>}
  {phaseArchive&&samples&&<p className="analysis-hint">Sınırlı örneklem · UEFA lig aşaması</p>}
  {expected!==undefined&&<details>
    <summary>Veri ve hesaplama</summary>
    {recent?<p>{history?.sourceLabel??(history?.domestic?"Ulusal lig":"ESPN")} · Takım başına son 5 maç. Deneysel Poisson tahmini.</p>
      :cardTotal||selected.value?<>
        <p>{fixture.championsLeaguePhase||fixture.europeanLeaguePhase?"UEFA lig aşaması":"Open Matchday"} · Lig ortalaması, takım ve rakip verileri.</p>
        {selected.value?.strengthBaseline&&<p>{isCorner?"Şut, isabetli şut ve faul geçmişi":"Faul ve şut geçmişi"} ile rakip gücü hesaba katıldı.</p>}
        {sample&&<p>Lig {sample?.league} maç · {home} {sample?.home} · {away} {sample?.away}</p>}
      </>:samples&&<p>{history?.sourceLabel??(usesPhaseCards?"UEFA ve ESPN":history?.domestic?"Ulusal lig":"ESPN")} · {home} {count[0]}, {away} {count[1]} maç. Deneysel Poisson tahmini.</p>}
    <p>Merkez çizgisinde alt ve üst olasılıkları birbirine en yakındır.</p>
  </details>}
  {selected.key==="cards"&&<p className="analysis-hint">90 dakika · Sarı ve kırmızı kart adedi. İddaa kart puanı farklı olabilir.</p>}
  {halfCards&&<>
    {phaseCards.length>0&&<details open={!samples} className="first-half-card-records">
      <summary>Şampiyonlar Ligi · İlk yarı kart geçmişi</summary>
      {[home,away].map(team=>{
        const records=phaseCards.filter(row=>sameTeam(row.home,team)||sameTeam(row.away,team));
        if (!records.length) return null;
        return <div key={team}><h4>{team} · {records.length} maç</h4>
          <div className="scroll-table"><table className="goal-table"><thead><tr><th scope="col">Karşılaşma</th><th scope="col">İlk yarı kartı</th><th scope="col">Kaynaklar</th></tr></thead>
            <tbody>{records.map(row=><tr key={row.id}>
              <th scope="row">{row.home} – {row.away}<br/><small>{formatKickoff(row.kickoff)} TSİ</small></th>
              <td>{row.firstHalf.join("–")}</td>
              <td><a href={row.sources[0]} target="_blank" rel="noreferrer">Maç kaydı</a> · <a href={row.sources[1]} target="_blank" rel="noreferrer">Kart toplamı</a></td>
            </tr>)}</tbody></table></div>
        </div>;
      })}
    </details>}
    <p>İlk yarı kart tahmini küçük bir örnekleme dayanıyor. İleri testteki isabeti henüz bilinmiyor.</p>
    <p>Model her kartı bir adet sayar. İddaa’da kırmızı kart iki puan değerindedir. <a href="https://www.iddaa.com/yardim/futbol/detay/ilk-yari-toplam-kart-alti-ustu-0-35345?category=sporlar" target="_blank" rel="noreferrer">Resmî kart sayım kuralı</a></p>
    <p><a href="/statsbomb-card-audit.json" className="text-link" target="_blank" rel="noreferrer">İlk yarı kartı geçmiş veri kontrolü</a> · Euro 2024 olay arşivindeki 51 maç incelendi. Bu inceleme, genel tahmin başarısı veya kalibrasyon kanıtı değildir.</p>
    {cardRecords&&<details className="first-half-card-records"><summary>İlk yarı kartı · Son 5 maçın kanıtları</summary>
      <h4>{phaseArchive?"İlk yarı kartı · UEFA lig aşaması geçmişi":"İlk yarı kartı · Takım başına son 5 maç"}</h4>
      <p>Maç öncesinde tamamlanmış en son beş karşılaşma kullanılır. Veri eksikse daha eski bir maçla değiştirilmez. Sayılar, o karşılaşmadaki iki takımın ilk yarı toplam kart adedidir.</p>
      {cardRecords.map((rows,index)=><div key={index}><h4>{index===0?home:away} · {rows.filter(row=>row.total!==null).length}/{phaseArchive?rows.length:5} doğrulanmış kayıt</h4>
        {rows.length?<div className="scroll-table"><table className="goal-table"><thead><tr><th>Tarih</th><th>Karşılaşma</th><th>İlk yarı kart</th><th>1,5 çizgisi</th></tr></thead>
          <tbody>{rows.map(row=><tr key={row.id}><td>{formatKickoff(row.kickoff)} TSİ</td><td><a href={row.phaseEvidence?.sources[0]??row.stats?.periodSourceUrl??row.sourceUrl??"https://www.espn.com/soccer/commentary/_/gameId/"+row.id} target="_blank" rel="noreferrer">{row.home} – {row.away}</a></td>
            <td>{row.total??cardMissingReason(row.phaseConflict?"conflicting-sources":row.stats?.cardsFirstHalfDetails?.reason)}
              {row.total!==null&&<small className="iddaa-quote">{row.phaseEvidence?"İki kaynaktan doğrulandı":phaseArchive?"UEFA maç raporu":row.stats?.periodSourceUrl?"Kart olayları ve oyuncu kayıtları":row.stats?.cardsFirstHalfDetails?.source==="keyEvents"?"Kart olaylarıyla kontrol edildi":"Maç anlatımıyla kontrol edildi"}</small>}
            </td><td>{row.total===null?"—":row.total>=2?"Üst":"Alt"}</td></tr>)}</tbody></table></div>:<p>Geçmiş karşılaşma kaydı alınamadı.</p>}
      </div>)}
      <button type="button" className="button secondary" onClick={()=>{reload();}}>Kart kayıtlarını yeniden kontrol et</button>
      <button type="button" className="button secondary" onClick={()=>{
        const data={match:{id:fixture.id,home,away,kickoff:fixture.kickoff},recordedAt:new Date().toISOString(),kind:"first-half-card-count",
          note:"Sarı ve kırmızı birer adet; eksik kayıt sıfır değildir. İddaa ödeme kuralı eşleşmesi doğrulanmadı.",
          teams:cardRecords.map((rows,index)=>({team:index===0?home:away,matches:rows.map(row=>({id:row.id,kickoff:row.kickoff,home:row.home,away:row.away,total:row.total,
            verification:row.phaseEvidence??row.stats?.cardsFirstHalfDetails??null,observedAt:row.stats?.periodObservedAt?new Date(row.stats.periodObservedAt).toISOString():undefined,phaseConflict:row.phaseConflict,
            source:row.phaseEvidence?.sources[0]??row.stats?.periodSourceUrl??row.sourceUrl??"https://www.espn.com/soccer/commentary/_/gameId/"+row.id}))}))};
        const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
        const link=document.createElement("a");link.href=url;link.download="ilk-yari-kart-son-5.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }}>Son 5 maç kaydını indir</button>
    </details>}
    <p>İlk yarı 1,5 üst: en az 2 kart. İlk yarı 1,5 alt: 0 veya 1 kart. 45. dakikanın uzatmaları ilk yarıya dahildir. Sarı ve kırmızı kart birer adet sayılır; İddaa kart puanı ile eşleşmesi doğrulanmadı.</p>
    {!samples&&<p role="status">İlk yarı kart tahmini için her takımın en az {phaseArchive?2:minimumCountMatches} doğrulanmış geçmiş maçına ihtiyaç var. Eksik veri sıfır sayılmaz ve maç sonu kartları ikiye bölünmez.</p>}
  </>}
  {!supported&&!selected.value&&<p>Bu organizasyonun ayrıntılı geçmiş kaynağı bağlı değil.</p>}
  {supported&&!history&&<p role="status">Geçmiş maçların kart ve korner istatistikleri taranıyor…</p>}
  {history?.status==="unmatched"&&!selected.value&&<p>ESPN’de aynı takımlarla ve başlama saatiyle eşleşen fikstür bulunamadı.</p>}
  {history?.status==="unavailable"&&<p role="status">ESPN geçmişi şu anda alınamadı. <button type="button" className="button secondary" onClick={()=>{reload();}}>Tekrar dene</button></p>}
  {totals&&!recent&&!selected.value&&count.some(n=>n<(phaseArchive?2:minimumCountMatches))&&<p>{home} {count[0]}, {away} {count[1]} {firstHalf?"ilk yarı korneri doğrulanmış maç":"doğrulanmış maç"}. Olasılık için takım başına en az {phaseArchive?2:minimumCountMatches} kayıt gerekir.</p>}
  {history?.partial&&!history.sourceIssues?.length&&<p>Geçmiş kaynak isteklerinin bir bölümü yanıt vermedi. <button type="button" className="button secondary" onClick={()=>{reload();}}>Tekrar tara</button></p>}
  {forms&&cornerWindows&&<CornerDetails teams={[home,away]} recent={cornerWindows} firstHalf={firstHalf} forms={forms}/>}

 </section>;
}

function CornerDetails({teams,recent,firstHalf,forms}:{
 teams:[string,string];recent:[RecentCountMatch[],RecentCountMatch[]];firstHalf:boolean;forms:ReturnType<typeof cornerForm>[];
}){
 const cells=(values:[number,number]|null|undefined,side:number)=>values?`${values[side]} / ${values[1-side]}`:"—";
 return <details>
   <summary>Son 5 maç · Kanat ve korner analizi</summary>
   <p>{firstHalf?"Kornerler, bloklar ve oyuncu pozisyonları ilk yarıya ait. Toplam orta sayısı yalnızca maç geneli için mevcut.":
     "Kornerler, ortalar ve bloklar maç geneline ait."} Çizgi, kaynakta o istatistiğin eksik olduğunu gösterir.</p>
   {recent.map((rows,index)=>{
     const form=forms[index];
     return <div key={teams[index]}>
       <h4>{teams[index]} · Korner dağılımı {form.corners.length}/{rows.length}</h4>
       {rows.length>0&&<div className="scroll-table"><table className="goal-table">
         <thead><tr><th scope="col">Maç</th><th scope="col">Korner (aldı / verdi)</th>
           <th scope="col">Orta (takım / rakip){firstHalf?" · MS":""}</th><th scope="col">Şut bloku (takım / rakip)</th></tr></thead>
         <tbody>{rows.map(({id,home,away,kickoff,competition,side,stats,sourceUrl})=><tr key={id}>
           <th scope="row"><a href={sourceUrl??"https://www.espn.com/soccer/commentary/_/gameId/"+id} target="_blank" rel="noreferrer">{home} – {away}</a>
             <br/><small>{formatKickoff(kickoff)} TSİ · {competition}</small></th>
           <td>{cells(firstHalf?stats?.firstHalfByTeam:stats?.corners,side)}</td>
           <td>{cells(stats?.crosses,side)}</td><td>{cells(firstHalf?stats?.firstHalfBlocks:stats?.blocks,side)}</td>
         </tr>)}</tbody>
       </table></div>}
       {!!form.leaders.length&&<p><b>Şuta dönüşen açık oyun ortaları</b> · {form.leaders.map(player=>
         `${player.name}${player.wide?" (kanat/bek)":""} ${player.chances} orta · ${player.games.size} maç`).join(" | ")}</p>}
       {!form.leaders.length&&<p>Maç anlatımında oyuncuya bağlanabilen açık oyun ortası kaydı bulunamadı.</p>}
       {form.directCrossCorners>0&&<p>Kaynakta açıkça bloklanan veya seken ortaya bağlanan korner: <b>{form.directCrossCorners}</b></p>}
     </div>;
   })}
   <p>Oyuncu listesi, anlatımda adı geçen ve şuta dönüşen ortaları kapsar. Ortadan gelen korner sayısı yalnızca kaynak pozisyonu açıkça tarif ettiğinde gösterilir.</p>
 </details>;
}
