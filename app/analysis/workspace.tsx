"use client";

import {useEffect, useLayoutEffect, useRef, useState} from "react";
import type {FormEvent} from "react";
import {Activity, ArrowRight, CircleHelp, Clock3, Database, Search, Sparkles, Ticket} from "lucide-react";
import {LinkOut, PanelTitle} from "../reporting";
import {CouponPanel} from "./coupon-panel";
import {couponEstimate, couponFixtureQueries} from "./coupon";
import type {Leg} from "./coupon";
import {loadFeeds,readFixtureBackup,readLiveFixture,supportsLiveRefresh} from "./feed-source";
import {fixtureCompetition, fixtureStatus, fixtureStatusLabels, formatHistoryDate, formatKickoff, leagues, mentionsTeam, normalize, searchFixtures} from "./fixtures";
import type {Candidate, LiveState} from "./fixtures";
import {leaguesByCountry} from "./league-catalog";
import {calculateForecast, eventProbability, formatNumber, formatProbability, marketLabel} from "./model";
import type {Analysis, Market} from "./model";
import {answerQuestion,questionPrompt,contextualQuestion,questionFixtureIds} from "./questions";
import type {QuestionMatch,QuestionTurn} from "./questions";
import {LivePanel} from "./live-panel";
import {TeamShotPanel} from "./team-shot-panel";
import {verifiedCupPreview} from "./cup-preview";
import {CountPanel} from "./count-panel";
import {MatchIntegrityPanel} from "./match-integrity-panel";
import {isIntegrityArchiveCandidate,searchIntegrityArchive} from "./match-integrity-notices";
import {MatchInsightsPanel} from "./match-insights-panel";
import {FormDetails,GoalDetails} from "./goal-details";
import {FormPanel} from "./form-panel";
import {TeamNewsPanel,mergeTeamNews} from "./team-news-panel";
import {SourceDataPanel} from "./source-data-panel";
import {IddaaOddsPanel,IddaaOddsProvider,IddaaQuote} from "./iddaa-odds-panel";
import {publishedNews,squadScenario} from "./team-news";
import type {MatchNews,TeamNews} from "./team-news";
import {MatchRecommendationPanel} from "./recommendation-panel";
import {DailyCouponPanel} from "./daily-coupon-panel";
import type {GeneratedCoupon} from "./recommendations";
import {updateManualMatches} from "./manual-coupon-selection";
import {firstMatchOccurrences} from "./unique-matches";
import {canApplyLiveUpdate,sameAnalysisFixture} from "./workspace-context";
import {fixtureNoMatchMessage, fixtureSourceSummary} from "./fixture-search-status";
import {recoverFixtureSearch} from "./fixture-recovery";
import {measuredMatchXg} from "./measured-xg";

type SearchSlot = {query:string; choices:Candidate[]; result:Analysis | null; message:string; useScenario?:boolean};
const blankSlot = (query=""): SearchSlot => ({query,choices:[],result:null,message:""});
const game = ({home,away}:Candidate["fixture"]) => home+" – "+away;

function recentNamedPair(query:string, matches:Candidate[], now:number) {
  const recent=matches.filter(({fixture})=>Math.abs(Date.parse(fixture.kickoff)-now)<12*3600_000&&
    mentionsTeam(query,fixture.home)&&mentionsTeam(query,fixture.away));
  return recent.length===1?recent[0]:null;
}

function matchSlot(query: string, coverage: Awaited<ReturnType<typeof loadFeeds>>, now: number): SearchSlot {
  if (!query.trim()) return blankSlot();
  const {matches,auto} = searchFixtures(query,coverage.feeds,now);
  const chosen=auto??recentNamedPair(query,matches,now);
  return {
    query,choices:matches,result:chosen ? calculateForecast(chosen,now) : null,
    message:!matches.length ? fixtureNoMatchMessage(coverage)
      : !chosen ? "Doğru karşılaşmayı aşağıdaki listeden seç." : "",
  };
}

export default function AnalysisWorkspace({initialCandidate=null}:{initialCandidate?:Candidate|null}) {
  const [slots,setSlots] = useState<SearchSlot[]>(()=>[
    initialCandidate?{...blankSlot(game(initialCandidate.fixture)),choices:[initialCandidate],
      result:calculateForecast(initialCandidate,Date.now())}:blankSlot(),
    blankSlot(),
  ]);
  const [second,setSecond] = useState(false);
  const [busy,setBusy] = useState(false);
  const [sourceMessage,setSourceMessage] = useState("");
  const [legs,setLegs] = useState<Leg[]>([]);
  const [couponCandidates,setCouponCandidates]=useState<Candidate[]>([]);
  const [manualMatches,setManualMatches]=useState<Candidate[]>([]);
  const [couponMode,setCouponMode]=useState<"today"|"manual"|"tonight">("today");
  const [odds,setOdds] = useState("");
  const [calculated,setCalculated] = useState(false);
  const [now,setNow] = useState(()=>Date.now());
  const [listed,setListed] = useState<{live:boolean; choices:Candidate[]}|null>(null);
  const [leagueId,setLeagueId] = useState("");
  const [leagueQuery,setLeagueQuery] = useState("");
  const [refreshing,setRefreshing] = useState(false);
  const [addedNews,setAddedNews] = useState<Record<string,MatchNews>>({});
  const sourceRevision=useRef(0),liveRevision=useRef(0),currentSlots=useRef(slots);
  useLayoutEffect(()=>{currentSlots.current=slots;},[slots]);
  useEffect(()=>()=>{sourceRevision.current++;liveRevision.current++;},[]);
  const selectedLeague = leagues.find(league=>league.id===leagueId);
  const leagueWords=normalize(leagueQuery).split(" ").filter(Boolean);
  const matchingLeagueIds=new Set(leagues.filter(league=>{
    const alias=league.slug==="UEFA_1_conference-league"?"Konferans Ligi":"";
    const name=normalize(league.name+" "+alias);
    return leagueWords.every(word=>name.includes(word));
  }).map(league=>league.id));
  const activeSlots = second ? slots : slots.slice(0,1);
  const matches: (QuestionMatch|null)[] = activeSlots.map(slot=>{
    const analysis=slot.result&&!isIntegrityArchiveCandidate(slot.result.candidate)
      ? calculateForecast(slot.result.candidate,now) : slot.result;
    if (!analysis) return null;
    const news=addedNews[analysis.candidate.fixture.id]??publishedNews(analysis.candidate);
    const scenario=analysis.forecast?squadScenario(analysis.forecast,news,now):null;
    return {analysis,news,scenario,forecast:slot.useScenario&&scenario?scenario.forecast:analysis.forecast};
  });
  const forecastSlots = matches.map(match=>match?.forecast?.fixture.dateOnly?null:match?.forecast??null);
  const showPlayerInsights=firstMatchOccurrences(matches.map(match=>match?.analysis.candidate??null));
  const extraForecasts=couponCandidates.flatMap(candidate=>{const f=calculateForecast(candidate,now).forecast;return f?[f]:[];});
  const forecasts = [...new Map([...extraForecasts,...forecastSlots.flatMap(forecast=>forecast?[forecast]:[])].map(f=>[f.fixture.id,f])).values()];
  const estimate = couponEstimate(legs,forecasts);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30_000);return()=>clearInterval(timer);},[]);

  function importGeneratedCoupon(coupon:GeneratedCoupon,time:number) {
    cancelPendingSources();
    setNow(time);setCouponCandidates(coupon.selections.map(row=>row.forecast));
    setLegs(coupon.selections.map(row=>({fixtureId:row.forecast.fixture.id,market:row.market})));
    setOdds(String(Number(coupon.odd.toFixed(10))));setCalculated(false);
    setSlots(prior=>prior.map(slot=>{
      const row=coupon.selections.find(row=>row.forecast.fixture.id===slot.result?.candidate.fixture.id);
      return row?{...slot,result:calculateForecast(row.forecast,time),useScenario:false}:slot;
    }));
    document.getElementById("coupon-analysis")?.scrollIntoView({behavior:"smooth"});
  }

  function addToGenerator(candidate:Candidate) {
    setManualMatches(prior=>updateManualMatches(prior,{type:"add",candidate}));setCouponMode("manual");
    document.getElementById("coupon-generator")?.scrollIntoView({behavior:"smooth"});
  }

  async function data(queries:readonly string[] = []) {
    const now=new Date();
    const verify=(result:Awaited<ReturnType<typeof loadFeeds>>)=>
      recoverFixtureSearch(result,queries,now.getTime(),selectedLeague,(league,prior)=>readFixtureBackup(league,now,prior));
    if(selectedLeague)return verify(await loadFeeds(now,[selectedLeague]));
    const pairs=queries.filter(query=>query.trim());
    if(!pairs.length)return loadFeeds(now);
    const priority=leagues.slice(0,12);
    const first=await loadFeeds(now,priority);
    // Avoid searching every provider when a named pair has a unique,
    // imminent fixture in the first group. Single-team searches stay global.
    if(pairs.every(query=>{
      const {matches,auto}=searchFixtures(query,first.feeds,now.getTime());
      const match=recentNamedPair(query,matches,now.getTime());
      return match&&!match.feed.partial&&(!auto||auto.fixture.id===match.fixture.id&&auto.feed.league.id===match.feed.league.id);
    })) return {...first,missing:[],partial:[]};
    const rest=await loadFeeds(now,leagues.slice(priority.length));
    return verify({feeds:[...first.feeds,...rest.feeds],missing:[...first.missing,...rest.missing],partial:[...first.partial,...rest.partial]});
  }

  function cancelPendingSources(){sourceRevision.current++;liveRevision.current++;setBusy(false);setRefreshing(false);}

  useEffect(()=>{
    const watch=slots.slice(0,second?2:1).flatMap(slot=>slot.result?[slot.result.candidate]:[]);
    if (!watch.length) return;
    let stopped=false;
    let checking=false;
    const timer=window.setInterval(async()=>{
      const time=Date.now();
      setNow(time);
      if (checking) return;
      const active=watch.filter(({fixture,feed})=>supportsLiveRefresh(feed.league)&&!fixture.score&&!fixture.dateOnly&&fixture.live?.source!=="Manuel"&&
        time>=Date.parse(fixture.kickoff)&&time-Date.parse(fixture.kickoff)<=3*3600_000);
      if (!active.length) return;
      checking=true;
      const updates=await Promise.allSettled(active.map(candidate=>readLiveFixture(candidate)));
      checking=false;
      if (stopped) return;
      const read=new Map(updates.flatMap((update,index)=>update.status==="fulfilled"&&update.value!==active[index]
        ?[[update.value.fixture.id,{requested:active[index],updated:update.value}] as const]:[]));
      if (!read.size) return;
      const observedAt=Date.now();
      setNow(observedAt);
      setSlots(prior=>prior.map(slot=>{
        const selected=slot.result?.candidate;
        const check=selected&&read.get(selected.fixture.id);
        return check&&canApplyLiveUpdate(check.requested,selected)?{...slot,result:calculateForecast(check.updated,observedAt)}:slot;
      }));
    },60_000);
    return ()=>{stopped=true;window.clearInterval(timer);};
  },[slots,second]);

  async function listFixtures(live:boolean) {
    if (busy) return;
    const revision=++sourceRevision.current;
    setBusy(true);
    try {
      const result=await data();
      if(revision!==sourceRevision.current)return;
      reportSources(result);
      const time=Date.now();
      setNow(time);
      const choices=result.feeds.flatMap(feed=>feed.fixtures.flatMap(fixture=>{
        const state=fixtureStatus(fixture,time);
        return (live ? state==="live"||state==="live-pending" : state==="upcoming"||state==="date-only") ? [{fixture,feed}] : [];
      })).sort((a,b)=>Number(fixtureStatus(b.fixture,time)==="live")-Number(fixtureStatus(a.fixture,time)==="live")||
        a.fixture.kickoff.localeCompare(b.fixture.kickoff));
      setListed({live,choices:live?choices:choices.slice(0,24)});
    } finally {
      if(revision===sourceRevision.current)setBusy(false);
    }
  }

  function selectListed(candidate:Candidate,time:number) {
    cancelPendingSources();
    setNow(time);
    setSlots(prior=>[{...blankSlot(game(candidate.fixture)),choices:[candidate],result:calculateForecast(candidate,time)},prior[1]]);
    setCalculated(false);
  }

  function updateLive(index:number,candidate:Candidate,time:number) {
    setNow(time);
    setCalculated(false);
    setSlots(prior=>prior.map((slot,i)=>i===index&&sameAnalysisFixture(slot.result?.candidate,candidate)
      ? {...slot,result:calculateForecast(candidate,time),useScenario:false}:slot));
  }

  async function refreshLive(index:number,candidate:Candidate,requestedAt:number) {
    const revision=++liveRevision.current;
    setRefreshing(true);
    try {
      const updated=await readLiveFixture(candidate);
      if(revision!==liveRevision.current||!canApplyLiveUpdate(candidate,currentSlots.current[index]?.result?.candidate))return;
      updateLive(index,updated,Math.max(requestedAt,updated.fixture.live?.observedAt??requestedAt));
    } catch {
      if(revision===liveRevision.current)setSourceMessage("Canlı kaynağa ulaşılamadı. Kaynak döndüğünde yeniden dene veya skor ile dakikayı gir.");
    } finally {
      if(revision===liveRevision.current)setRefreshing(false);
    }
  }

  function reportSources(result:Awaited<ReturnType<typeof loadFeeds>>) {
    setSourceMessage(fixtureSourceSummary(result,selectedLeague?.name));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !activeSlots.some(slot=>slot.query.trim())) return;
    const revision=++sourceRevision.current;
    setBusy(true);
    setCalculated(false);
    try {
      const queries = activeSlots.map(slot=>slot.query);
      const archiveMatches = queries.map(query=>searchIntegrityArchive(query,Date.now(),selectedLeague?.slug));
      let coverage: Awaited<ReturnType<typeof loadFeeds>>|undefined;
      if(queries.some((query,index)=>query.trim()&&!archiveMatches[index])){
        const result = await data(queries.filter((_,index)=>!archiveMatches[index]));
        if(revision!==sourceRevision.current)return;
        reportSources(result);
        coverage=result;
      } else setSourceMessage("");
      const now = Date.now();
      setNow(now);
      setSlots([0,1].map(index=>{
        const query=queries[index]??"";
        const candidate=archiveMatches[index];
        if(candidate)return {...blankSlot(query),result:{candidate,forecast:null}};
        return coverage?matchSlot(query,coverage,now):blankSlot(query);
      }));
    } finally {
      if(revision===sourceRevision.current)setBusy(false);
    }
  }

  async function findFromCoupon(text: string) {
    if (busy) return "Süren arama tamamlanınca yeniden dene.";
    const revision=++sourceRevision.current;
    setBusy(true);
    try {
      const result = await data();
      if(revision!==sourceRevision.current)return "Maç veya kupon değişti; eski arama sonucu uygulanmadı.";
      reportSources(result);
      const now = Date.now();
      setNow(now);
      const queries = couponFixtureQueries(text,result.feeds,now);
      if (!queries.length) return !result.feeds.length || result.missing.length || result.partial.length
        ? fixtureNoMatchMessage(result)
        : "Metindeki iki takım adı birlikte eşleşmedi. Maç adlarını yukarıdan girebilirsin.";
      if (queries.length > 2) return "Metinde ikiden fazla maç bulundu. İncelemek istediğin iki maçı yukarıdan seç.";
      setSlots([0,1].map(index => matchSlot(queries[index]??"",result,now)));
      setSecond(queries.length===2);
      setCalculated(false);
      return `${queries.length} maç için adaylar bulundu. Maçları kontrol edip “Seçimleri eşleştir” düğmesini kullan.`;
    } finally {
      if(revision===sourceRevision.current)setBusy(false);
    }
  }

  function choose(index: number, candidate: Candidate,time:number) {
    cancelPendingSources();
    setNow(time);
    setCalculated(false);
    setSlots(prior=>prior.map((slot,i)=>i===index?{...slot,result:calculateForecast(candidate,time),message:"",useScenario:false}:slot));
  }

  function saveNews(candidate:Candidate,side:"home"|"away",added:TeamNews) {
    const id=candidate.fixture.id;
    setAddedNews(prior=>({...prior,[id]:mergeTeamNews(prior[id]??publishedNews(candidate),side,added)}));
    setCalculated(false);
    setOdds("");
  }

  function toggleScenario(index:number) {
    setSlots(prior=>prior.map((slot,i)=>i===index?{...slot,useScenario:!slot.useScenario}:slot));
    setCalculated(false);
    setOdds("");
  }

  function addMarket(fixtureId: string, market: Market) {
    if (legs.some(leg=>leg.fixtureId===fixtureId&&leg.market===market)) return;
    setLegs([...legs,{fixtureId,market}]);
    setOdds("");
    setCalculated(false);
  }

  return <div className="analysis-workspace">
    <section className="panel match-search">
      <div className="analysis-intro">
        <div><span className="analysis-kicker"><Activity size={15}/> MAÇ ÖNCESİ VE CANLI MODEL</span>
          <h2>Maç adını yaz, olasılıkları gör</h2>
          <p>Bir veya iki karşılaşmayı bul. Canlı analizde mevcut skora, kalan sürenin tahmini eklenir.</p>
        </div>
        <button className="button secondary" type="button" onClick={()=>document.getElementById("coupon-analysis")?.scrollIntoView({behavior:"smooth"})}><Ticket size={17}/> Kupon görseli oku</button>
      </div>
      <form onSubmit={submit} className="analysis-search-form">
        <label className="analysis-field">Lig ara
          <input type="search" placeholder="Örn. Konferans Ligi" value={leagueQuery} maxLength={100}
            onChange={event=>setLeagueQuery(event.target.value)}
            onKeyDown={event=>{if(event.key==="Enter")event.preventDefault();}}/>
        </label>
        {matchingLeagueIds.size===0&&<p className="analysis-hint" role="status">Bu adla eşleşen lig bulunamadı.</p>}
        <label className="analysis-field">Lig kapsamı
          <select value={leagueId} disabled={busy} onChange={event=>{setLeagueId(event.target.value);setListed(null);setSourceMessage("");}}>
            <option value="">Tüm ligler ve kupalar ({leagues.length})</option>
            {leaguesByCountry.map(group=>{
              const options=group.leagues.filter(league=>league.id===leagueId||matchingLeagueIds.has(league.id));
              return options.length>0&&<optgroup key={group.country} label={group.country}>
                {options.map(league=><option key={league.id} value={league.id}>{league.name}</option>)}
              </optgroup>;
            })}
          </select>
          <span>Maç ve kupon metni araması seçili kapsamı kullanır.</span>
        </label>
        <div className="analysis-inputs">
          {activeSlots.map((slot,index)=><label key={index} className="analysis-field">Maç {index+1}
            <input value={slot.query} placeholder={index===0?"Örn. Alavés Espanyol":"Örn. Liverpool – Manchester United"}
              maxLength={100} disabled={busy} onChange={event=>{
                const query=event.target.value;
                setSlots(prior=>prior.map((item,i)=>i===index?blankSlot(query):item));
                setCalculated(false);
              }}/>
          </label>)}
        </div>
        <div className="analysis-buttons">
          <button className="button primary" type="submit" disabled={busy||!activeSlots.some(slot=>slot.query.trim())}><Search size={16}/>{busy?"Kaynaklar okunuyor…":"Maçları bul ve hesapla"}</button>
          <button className="button secondary" type="button" disabled={busy} onClick={()=>void listFixtures(true)}>Canlı maçları bul</button>
          {selectedLeague&&<button className="button secondary" type="button" disabled={busy} onClick={()=>void listFixtures(false)}>Lig fikstürünü göster</button>}
          <button className="button secondary" type="button" disabled={busy} onClick={()=>{setSecond(!second);setCalculated(false);}}>
            {second?"Tek maça dön":"+ İkinci maç ekle"}
          </button>
        </div>
      </form>
      {sourceMessage&&<p className="analysis-warning" role="status">{sourceMessage}</p>}
      <details className="analysis-scope"><summary>Veri kapsamı ve kaynaklar</summary>
        <p>Seçili resmî karar arşivi için iki takımı ve maç tarihini yaz. Örnek: <strong>Güney Afrika Senegal 12.11.2016</strong>.</p>
        <p>Kaynak kataloğunda {leagues.length} organizasyon var. Yeterli geçmiş skoru olan liglerde olasılık hesaplanır. Kupa maçları fikstürde gösterilir. Canlı skor desteği lige göre değişir. Kaynak güncel skor ve maç dakikasını sağlamıyorsa panel canlı durumun beklendiğini gösterir.</p>
        <p><LinkOut href="https://github.com/oladeeayo/open-matchday/blob/master/LEAGUE_INDEX.md">open-matchday lig kataloğu</LinkOut> · <LinkOut href="https://www.openligadb.de/">OpenLigaDB</LinkOut> · <LinkOut href="https://www.uefa.com/uefanationsleague/fixtures-results/">UEFA Uluslar Ligi</LinkOut>. Fikstür ve skorlar kaynak güncellemelerine bağlıdır. Maç ve kupon girdileri tarayıcıda işlenir.</p>
      </details>
    <SourceDataPanel candidates={matches.flatMap(match=>match&&!isIntegrityArchiveCandidate(match.analysis.candidate)?[match.analysis.candidate]:[])}/>
      {listed&&<div className="fixture-choices live-list" aria-label="Listelenen fikstürler">
        <h3>{listed.live?"Canlı ve skor bekleyen maçlar":"Yaklaşan lig fikstürü"}</h3>
        {listed.choices.length?<div>{listed.choices.map(candidate=><button key={candidate.fixture.id} type="button" disabled={busy} onClick={()=>selectListed(candidate,Date.now())}>
          <b>{game(candidate.fixture)}</b>
          <small>{fixtureCompetition(candidate)} · {formatHistoryDate(candidate.fixture)} · {fixtureStatusLabels[fixtureStatus(candidate.fixture,now)]}</small>
        </button>)}</div>:<p>{listed.live?"Seçili kapsamda canlı pencerede kalan maç bulunamadı.":"Kaynakta bu lig için yaklaşan maç bulunamadı."}</p>}
      </div>}
    </section>
    <div className="analysis-results" aria-busy={busy}>
      {activeSlots.map((slot,index)=> (slot.result||slot.choices.length||slot.message) ? <div key={index} className="analysis-slot">
        {matches[index]&&<ForecastCard match={matches[index]} showPlayerInsights={showPlayerInsights[index]} legs={legs} add={addMarket} addToGenerator={addToGenerator}
          toggle={()=>toggleScenario(index)} save={saveNews} now={now} refreshing={refreshing}
          saveLive={(candidate,state)=>{liveRevision.current++;setRefreshing(false);updateLive(index,{...candidate,fixture:{...candidate.fixture,live:state}},state.observedAt);}}
          refreshLive={candidate=>void refreshLive(index,candidate,Date.now())}/>}
        {!slot.result&&slot.message&&<div className="panel analysis-hint" role="status"><b>Maç {index+1}.</b> {slot.message}</div>}
        {slot.choices.length>0&&<details className="panel fixture-choices" open={slot.result?undefined:true}>
          <summary>{slot.result?"Başka fikstür seç":"Bulunan fikstürler"}</summary>
          <div>{slot.choices.map(candidate=><button key={candidate.fixture.id} type="button" disabled={busy}
            aria-pressed={slot.result?.candidate.fixture.id===candidate.fixture.id} onClick={()=>choose(index,candidate,Date.now())}>
            <b>{game(candidate.fixture)}</b>
            <small>{fixtureCompetition(candidate)} · {formatHistoryDate(candidate.fixture)} · {fixtureStatusLabels[fixtureStatus(candidate.fixture,now)]}</small>
          </button>)}</div>
        </details>}
      </div>:null)}
    </div>
    <DailyCouponPanel hasLegs={legs.length>0} couponStateKey={JSON.stringify([legs,odds])} importCoupon={coupon=>importGeneratedCoupon(coupon,Date.now())} mode={couponMode} changeMode={setCouponMode}
      manualMatches={manualMatches} changeManualMatches={setManualMatches}/>
    <CouponPanel forecasts={forecasts} legs={legs} changeLegs={value=>{setLegs(value);setOdds("");setCalculated(false);}}
      odds={odds} changeOdds={value=>{setOdds(value);setCalculated(false);}} estimate={estimate} calculated={calculated} trackingAllowed={!activeSlots.some(slot=>slot.useScenario)}
      calculate={()=>setCalculated(true)} findMatches={findFromCoupon}/>
    <QuestionPanel matches={matches.map(match=>match&&!isIntegrityArchiveCandidate(match.analysis.candidate)?match:null)}
      coupon={calculated?estimate:null} odds={odds}/>
  </div>;
}

export function ForecastCard({match,showPlayerInsights,legs,add,addToGenerator,toggle,save,now,saveLive,refreshLive,refreshing}:{
  showPlayerInsights:boolean;
  match:QuestionMatch;legs:Leg[];add:(id:string,market:Market)=>void;toggle:()=>void;
  addToGenerator:(candidate:Candidate)=>void;
  save:(candidate:Candidate,side:"home"|"away",news:TeamNews)=>void;
  now:number;refreshing:boolean;
  saveLive:(candidate:Candidate,state:LiveState)=>void;refreshLive:(candidate:Candidate)=>void;
}) {
  const {analysis,news,scenario}=match;
  const {candidate,reason}=analysis;
  const useScenario=!!scenario&&match.forecast===scenario.forecast;
  const {fixture,feed} = candidate;
  const status = fixtureStatus(fixture,now);
  if(status==="postponed")return <article className="panel forecast-card">
    <header className="forecast-heading">
      <span className="analysis-status">{fixtureStatusLabels[status]}</span>
      <h2>{game(fixture)}</h2>
      <p>{formatHistoryDate(fixture)} · {feed.league.name}</p>
    </header>
    <p className="analysis-warning" role="status">{reason}</p>
    {fixture.sourceUrl&&<LinkOut href={fixture.sourceUrl}>Erteleme kaynağı</LinkOut>}
  </article>;
  if(isIntegrityArchiveCandidate(candidate)){
    const day=fixture.kickoff.slice(0,10).split("-").reverse().join(".");
    return <article className="panel forecast-card">
      <header className="forecast-heading">
        <span className="analysis-status">Resmî karar arşivi</span>
        <h2>{game(fixture)}</h2>
        <p>{day} · {feed.league.name}</p>
      </header>
      {fixture.score&&<p className="archive-score">Sahada kaydedilen skor <strong>{fixture.score.join("–")}</strong></p>}
      <LinkOut href={feed.source.url}>Resmî maç kaydı</LinkOut>
      <MatchIntegrityPanel candidate={candidate} now={now}/>
      <TeamShotPanel candidate={candidate} now={now}/>
    </article>;
  }
  const kickoff=Date.parse(fixture.kickoff);
  const snapshot=!match.forecast&&(status==="live-pending"||status==="unconfirmed")&&now-kickoff<24*3600_000
    ? calculateForecast({fixture:{...fixture,live:undefined},feed},kickoff-1).forecast : null;
  const forecast=match.forecast??snapshot;
  const cupPreview=verifiedCupPreview(candidate);
  const xg=measuredMatchXg(candidate,now);
  return <IddaaOddsProvider candidate={candidate}><article className="panel forecast-card">
    <header className="forecast-heading">
      <span className="analysis-status">{fixtureStatusLabels[status]}</span>
      <h2>{game(fixture)}</h2>
      <p><Clock3 size={14}/> {formatHistoryDate(fixture)} · {fixtureCompetition(candidate)}</p>
      {status==="upcoming"&&<button type="button" className="button secondary" onClick={()=>addToGenerator(candidate)}>Kupon üretimine ekle</button>}
    </header>
    <LivePanel key={"live-"+fixture.id} candidate={candidate} now={now} save={state=>saveLive(candidate,state)}
      refresh={()=>refreshLive(candidate)} refreshing={refreshing}/>
    {fixture.score&&<p className="archive-score">{feed.league.cup&&fixture.regularTimeVerified?"90 dakika skoru":"Kaynak skoru"} <strong>{fixture.score.join("–")}</strong></p>}
    {xg&&<p className="archive-score">Maç xG’si <strong>{xg.values.map(n=>formatNumber(n)).join(" – ")}</strong> · <LinkOut href={xg.source}>Football-Data</LinkOut></p>}
    <MatchIntegrityPanel key={"integrity-"+fixture.id} candidate={candidate} now={now}/>
    {cupPreview&&<section className="analysis-scope" aria-label="Kaynaklı kupa analizi">
      <h3>Kaynaklı kupa analizi</h3>
      <p><strong>Maç önü değerlendirmesi:</strong> {cupPreview.headline}</p>
      {cupPreview.observations.map(o=><p key={o.label}><strong>{o.label}:</strong> {o.text} <LinkOut href={o.url}>{o.source}</LinkOut></p>)}
      <p>{cupPreview.rule} <LinkOut href={cupPreview.ruleUrl}>{cupPreview.ruleSource}</LinkOut></p>
    </section>}
    {!forecast?<p className="analysis-warning" role="status">{cupPreview?"Maç doğrulandı. 90 dakika ve tur atlama tahmini için doğrulanmış ligler arası model yok. Kart, korner ve isabetli şut tahminleri aşağıda kendi geçmiş verileriyle ayrı hesaplanır.":reason}</p>:<>
      {snapshot&&<p className="analysis-hint">Başlama vuruşu öncesindeki verilere göre hesaplanan tahmin. Canlı skor ve dakika bekleniyor.</p>}
      {forecast.status==="live"&&<p className="analysis-hint">90 dakika sonu tahmini. Kalan süreye sabit gol hızı uygulandı. Kart ve maç içi baskı verisi bu hesapta yok.</p>}
      {useScenario&&<p className="analysis-status">Kadro senaryosu etkin</p>}
      <p className="analysis-hint">Bu yüzdeler yalnızca bu maçın model tahminidir; geçmiş isabet oranı değildir.</p>
      <div className="probability-grid" aria-label="Maç sonucu olasılıkları">
        {(["home","draw","away"] as const).map((market,index)=>{
          const p=eventProbability(forecast,[market]);
          return <div key={market} className="probability">
            <small>{["1 · Ev sahibi","X · Beraberlik","2 · Deplasman"][index]}</small>
            <strong>{formatProbability(p)}</strong><progress value={p} max={1} aria-label={marketLabel(market)}/>
            <IddaaQuote marketId={market}/>
          </div>;
        })}
      </div>
      <GoalDetails forecast={forecast}/>
      <div className="forecast-markets">
        {(["1x","x2","over-2.5","under-2.5","btts","no-btts"] as const).map(market=>{
          const added = legs.some(leg=>leg.fixtureId===fixture.id&&leg.market===market);
          return <button className="market-chip" key={market} type="button" disabled={added||!!snapshot||fixture.dateOnly}
            aria-label={`${game(fixture)} ${marketLabel(market)} seçimini kupona ekle`} onClick={()=>add(fixture.id,market)}>
            <span>{marketLabel(market)}</span><b>{formatProbability(eventProbability(forecast,[market]))}</b><IddaaQuote marketId={market}/><span aria-hidden="true">{added?"✓":"+"}</span>
          </button>;
        })}
      </div>
      {!snapshot&&<FormPanel key={fixture.id+"-"+legs.filter(l=>l.fixtureId===fixture.id).map(l=>l.market).join(",")} forecast={forecast} selected={legs.flatMap(l=>l.fixtureId===fixture.id&&l.market?[l.market]:[])} now={now} scenario={useScenario}/>}
      <FormDetails forecast={forecast}/>
      {!snapshot&&!fixture.dateOnly&&<MatchRecommendationPanel forecast={forecast} scenario={useScenario} add={add} full={false} at={now}
        selected={legs.flatMap(leg=>leg.fixtureId===fixture.id&&leg.market?[leg.market]:[])}/>}
    </>}
    {forecast?.modelName?.startsWith("Kadınlar")&&<div className="analysis-warning"><strong>{forecast.modelName}</strong><p>Yalnız bu kadınlar organizasyonunun doğrulanmış 90 dakika geçmişi kullanılır. Modelin bu organizasyondaki ileriye dönük başarısı ve kalibrasyonu henüz ölçülmedi. İlk yarı, kart, korner ve oyuncu yüzdeleri gol modelinden türetilmez.</p></div>}
    {forecast?.modelName&&fixture.championsLeaguePhase&&<p className="analysis-hint">{forecast.modelName} · {forecast.leagueSample} tamamlanmış lig aşaması maçı.</p>}
    {forecast?.basis==="national"&&<div className="analysis-warning"><strong>{forecast.modelName}</strong><p>90 dakika geçmişi ve rakip gücünden hesaplanan ham olasılıklar; bu organizasyonda kalibre başarı veya kâr kanıtı değildir. İlk yarı, kart, korner ve oyuncu yüzdeleri bu modelden türetilmez.</p><p>{feed.nationalHistory?.coverage}</p><p>Geçmiş veri kesimi: {feed.nationalHistory?.asOf}. <a href={feed.nationalHistory?.source} target="_blank" rel="noreferrer">Geçmiş sonuç kaynağı</a></p></div>}
    <IddaaOddsPanel/>
    <section className="analysis-scope" aria-label="Penaltı tahmini">
      <h4>Penaltı tahmini</h4>
      <p>Maç içinde penaltı verilmesi için doğrulanmış bir tahmin modeli yok. Kupa maçındaki seri penaltılar ayrı değerlendirilir; bunlar için de olasılık hesaplanmaz.</p>
    </section>
    <CountPanel key={"counts-"+fixture.id} candidate={candidate} automatic={forecast?.setPieces} teamShotsAt={now} forecast={forecast} baseForecast={useScenario?analysis.forecast:forecast}/>
    {showPlayerInsights&&<MatchInsightsPanel key={"players-"+fixture.id} candidate={candidate} forecast={forecast} upcoming={status==="upcoming"} now={now}/>}
    <TeamNewsPanel key={"news-"+fixture.id} candidate={candidate} news={news} base={analysis.forecast} scenario={scenario}
      useScenario={useScenario} toggle={toggle} save={(side,added)=>save(candidate,side,added)}/>
    <div className="forecast-source"><Database size={15} aria-hidden="true"/><LinkOut href={feed.source.url}>{feed.source.name}</LinkOut>
      {fixture.sourceUrl&&fixture.sourceUrl!==feed.source.url&&fixture.sourceUrl!==feed.source.upstream?.url&&<LinkOut href={fixture.sourceUrl}>Maçın kaynağı</LinkOut>}
      {feed.source.upstream&&<LinkOut href={feed.source.upstream.url}>{feed.source.upstream.name}</LinkOut>}
      {feed.source.license&&<LinkOut href={feed.source.license}>ODbL</LinkOut>}
      <span>Alındı {formatKickoff(feed.fetchedAt)} TSİ</span>
    </div>
  </article></IddaaOddsProvider>;
}

function QuestionPanel({matches,coupon,odds}:{matches:(QuestionMatch|null)[];coupon:ReturnType<typeof couponEstimate>;odds:string}) {
  const [question,setQuestion] = useState("");
  const [turns,setTurns] = useState<QuestionTurn[]>([]);
  const [copyMessage,setCopyMessage] = useState("");
  const [copyText,setCopyText] = useState("");
  const contextKey=JSON.stringify(questionFixtureIds(matches));
  const [previousContext,setPreviousContext]=useState(contextKey);
  if(previousContext!==contextKey){setPreviousContext(contextKey);setCopyMessage("");setCopyText("");}
  const samples = ["Kadro ve eksikler tahmini nasıl etkiliyor?","Ev sahibi gol yemeden bitirir mi?","En olası üç skor ne?"];
  function ask(value:string) {
    const clean=value.trim();
    if (!clean) return;
    const resolved=contextualQuestion(clean,turns,matches);
    const fixtureIds=questionFixtureIds(matches);
    const contextLabel=matches.flatMap(match=>match?[game(match.analysis.candidate.fixture)]:[]).join(" / ")||"Maç seçilmedi";
    setTurns(prior=>[...prior.slice(-19),{question:clean,contextQuestion:resolved,fixtureIds,contextLabel,answeredAt:Date.now(),answer:answerQuestion(resolved,matches,coupon,odds)}]);
    setQuestion("");
    setCopyMessage("");
    setCopyText("");
  }

  async function copy() {
    const ids=questionFixtureIds(matches);
    const last=turns.findLast(turn=>JSON.stringify(turn.fixtureIds)===JSON.stringify(ids));
    const value=question.trim()||last?.contextQuestion;
    if (!value) {setCopyMessage("Kopyalamak için bu maç bağlamında bir soru yaz.");return;}
    const prompt=questionPrompt(contextualQuestion(value,turns,matches),matches,coupon,odds);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopyMessage("Kopyalandı. ChatGPT’yi açıp metni yapıştır.");
    } catch {
      setCopyText(prompt);
      setCopyMessage("Aşağıdaki metni seçip kopyala.");
    }
  }

  return <section className="panel match-questions">
    <PanelTitle title="Maçı sor" description="Seçili maçın kaynaklarını ve hesaplarını konuşarak incele. Takip soruları aynı maç bağlamını kullanır; bu bölüm genel amaçlı bir dil modeli değildir." action={<CircleHelp size={21}/>}/>
    <details className="analysis-scope"><summary>Örnek sorular</summary>
      <div className="question-samples">{samples.map(sample=><button key={sample} type="button" className="market-chip" onClick={()=>ask(sample)}>{sample}</button>)}</div>
    </details>
    {turns.length>0&&<div role="log" aria-label="Maç soruları ve yanıtları" aria-live="polite">
      {turns.map((turn,index)=><div className="question-reply" key={index}><strong>{turn.question}</strong>
        <small>{turn.contextLabel} · {new Date(turn.answeredAt).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"})} TSİ yanıtı</small>
        {turn.answer.map((paragraph,i)=><p key={i}>{paragraph}</p>)}</div>)}
      <button type="button" className="link-button" onClick={()=>setTurns([])}>Konuşmayı temizle</button>
    </div>}
    <form className="question-form" onSubmit={event=>{event.preventDefault();ask(question);}}>
      <label className="analysis-field">Sorun
        <textarea value={question} rows={2} maxLength={750} placeholder="Örn. Deplasmanın eksikleri kim ve gol beklentisi nasıl değişiyor?" onChange={event=>setQuestion(event.target.value)}/>
      </label>
      <button className="button primary" type="submit" disabled={!question.trim()}><Sparkles size={16}/> Sor <ArrowRight size={14}/></button>
    </form>
    <details className="analysis-scope"><summary>ChatGPT’de ayrıntılı sor</summary>
      <p>Daha açık uçlu bir inceleme için sorunu, seçili maç verisini ve kaynakları kopyala. ChatGPT’de yeni bir sohbete yapıştırabilirsin.</p>
      <div className="question-samples">
        <button type="button" className="button secondary" disabled={!question.trim()&&!turns.length} onClick={copy}>Soruyu ve maç verisini kopyala</button>
        <a className="button secondary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">ChatGPT’yi aç</a>
      </div>
      {copyMessage&&<p role="status">{copyMessage}</p>}
      {copyText&&<textarea className="question-copy" aria-label="Kopyalanacak soru ve maç verisi" value={copyText} readOnly rows={6} onFocus={event=>event.currentTarget.select()}/>}
    </details>
  </section>;
}
