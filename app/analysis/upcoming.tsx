"use client";

import {useEffect, useMemo, useState} from "react";
import {ArrowRight, RefreshCw} from "lucide-react";
import {LinkOut, PanelTitle} from "../reporting";
import {loadFeeds} from "./feed-source";
import {fixtureCompetition,fixtureStatusLabels,normalize} from "./fixtures";
import type {Candidate} from "./fixtures";
import {leagues, leaguesByCountry} from "./league-catalog";
import {MatchInsightsPanel} from "./match-insights-panel";
import {calculateForecast, eventProbability, formatProbability} from "./model";
import {CountPanel} from "./count-panel";
import {publishedNews, sourceDate, sourceTime} from "./team-news";
import {filterUpcomingFixtures, fixtureClock, fixtureDayLabel, istanbulDay, lastMatchRedCards, upcomingFixtures} from "./upcoming-fixtures";
import type {FixtureView} from "./upcoming-fixtures";
import {nightWindow} from "./night-window";
import {officialResumptionNotices} from "./fixture-resumption";
import {IddaaOddsProvider,IddaaOddsPanel} from "./iddaa-odds-panel";

const pageSize = 40;
type Sources = Awaited<ReturnType<typeof loadFeeds>>;
type LoadState = {leagueId:string;result:Sources|null;updatedAt:number|null;error:boolean};

export default function UpcomingMatches({openMatch}:{openMatch:(candidate:Candidate)=>void}) {
  const [view,setView] = useState<FixtureView>("week");
  const [leagueId,setLeagueId] = useState("tr");
  const [now,setNow] = useState(Date.now);
  const [limit,setLimit] = useState(pageSize);
  const [retry,setRetry] = useState(0);
  const [query,setQuery] = useState("");
  const [day,setDay] = useState("");
  const [refreshing,setRefreshing] = useState(false);
  const [state,setState] = useState<LoadState|null>(null);
  const active = state?.leagueId===leagueId ? state : null;
  const sources = active?.result;

  useEffect(()=>{
    const timer=window.setInterval(()=>setNow(Date.now()),30_000);
    return ()=>window.clearInterval(timer);
  },[]);
  useEffect(()=>{
    let active=true;
    let pending=false;
    const selected=leagueId?leagues.filter(league=>league.id===leagueId):leagues;
    async function load() {
      if (pending) return;
      pending=true;
      if (active) setRefreshing(true);
      try {
        const result=await loadFeeds(new Date(),selected,retry>0||(view==="today"||view==="yesterday")&&!!leagueId);
        if (active) {
          const time=Date.now();
          if (result.feeds.length) setState({leagueId,result,updatedAt:time,error:false});
          else setState(previous=>({leagueId,result:previous?.leagueId===leagueId?previous.result:result,
            updatedAt:previous?.leagueId===leagueId?previous.updatedAt:null,error:true}));
          setNow(time);
        }
      } catch {
        if (active) setState(previous=>({leagueId,result:previous?.leagueId===leagueId?previous.result:null,
          updatedAt:previous?.leagueId===leagueId?previous.updatedAt:null,error:true}));
      } finally {
        pending=false;
        if (active) setRefreshing(false);
      }
    }
    void load();
    const timer=window.setInterval(()=>void load(),view==="today"&&leagueId?45_000:5*60_000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[leagueId,retry,view]);

  const {rows:available,showingNext}=useMemo(()=>upcomingFixtures(sources?.feeds??[],view,now),[sources,view,now]);
  const rows=useMemo(()=>filterUpcomingFixtures(available,query,day),[available,query,day]);
  const scope=leagueId?(leagues.find(league=>league.id===leagueId)?.slug??leagueId):null;
  const resumptions=officialResumptionNotices(now,view,scope,query,day);
  const continuationDays=officialResumptionNotices(now,view,scope,"","").map(row=>istanbulDay(Date.parse(row.scheduledAt)));
  const days=[...new Set([...available.map(row=>row.day),...continuationDays])].sort();
  const groups = new Map<string,typeof rows>();
  for (const row of rows.slice(0,limit)) {
    const group=groups.get(row.day);
    if (group) group.push(row);
    else groups.set(row.day,[row]);
  }
  const missing=(sources?.missing.length??0)+(sources?.partial.length??0);
  const live=available.filter(row=>row.state==="live").length;
  const today=istanbulDay(now);
  const yesterday=istanbulDay(now-86_400_000);
  const night=nightWindow(now);

  return <section className="panel upcoming">
    <PanelTitle title={view==="week"?"Önümüzdeki 7 gün":view==="tonight"?"Gece maçları · 00.00–06.00":view==="yesterday"?"Dünün maçları":"Bugünün maçları"}
      description="Başlama saatleri Türkiye saatiyle gösterilir. Bir maç seçerek analizini açabilirsin."/>
    <div className="upcoming-controls">
      <div className="segmented" role="group" aria-label="Fikstür görünümü">
        <button type="button" aria-pressed={view==="week"} onClick={()=>{setView("week");setDay("");setLimit(pageSize);}}>Bu hafta</button>
        <button type="button" aria-pressed={view==="today"} onClick={()=>{setView("today");setDay("");setLimit(pageSize);}}>Bugün ve canlı{view==="today"&&live? ` · ${live}`:""}</button>
        <button type="button" aria-pressed={view==="yesterday"} onClick={()=>{setView("yesterday");setDay("");setLimit(pageSize);}}>Dün</button>
        <button type="button" aria-pressed={view==="tonight"} onClick={()=>{setView("tonight");setLeagueId("");setDay("");setLimit(pageSize);}}>Gece · 00–06</button>
      </div>
      <label className="analysis-field">Lig veya kupa
        <select value={leagueId} onChange={event=>{
          const nextLeagueId=event.target.value;
          // Re-selecting the same option does not restart the loading effect.
          if(nextLeagueId===leagueId)return;
          setLeagueId(nextLeagueId);setDay("");setLimit(pageSize);setState(null);
        }}>
          <option value="">Tüm ligler ve kupalar</option>
          {leaguesByCountry.map(group=><optgroup key={group.country} label={group.country}>
            {group.leagues.map(league=><option key={league.id} value={league.id}>{league.name}</option>)}
          </optgroup>)}
        </select>
      </label>
      <button type="button" className="button secondary upcoming-refresh" disabled={refreshing||!active}
        onClick={()=>setRetry(value=>value+1)}><RefreshCw size={14}/>{refreshing?"Yenileniyor…":"Fikstürü yenile"}</button>
    </div>
    {view==="tonight"&&night&&<p className="analysis-hint">{fixtureDayLabel(night.start)} · 00.00–06.00 TSİ, yalnız henüz başlamamış maçlar. Gece seçimi tüm organizasyonları açar; lig listesinden daraltabilirsin.</p>}
    {!active&&<p role="status">Fikstür yükleniyor…</p>}
    {active&&!sources?.feeds.length&&<div className="analysis-warning" role="status">
      <p>Seçili kapsamda kaynaktan tarihi ve saati belirli maç alınamadı.</p>
      <button type="button" className="button secondary" disabled={refreshing} onClick={()=>setRetry(value=>value+1)}><RefreshCw size={14}/> Tekrar dene</button>
    </div>}
    {!!sources?.feeds.length&&<>
      <div className="upcoming-controls upcoming-filters">
        <label className="analysis-field">Takım ara
          <input type="search" value={query} maxLength={100} placeholder="Örn. Fenerbahçe veya Freiburg Union"
            onChange={event=>{setQuery(event.target.value);setLimit(pageSize);}}/>
        </label>
        {view==="week"&&<label className="analysis-field">Maç günü
          <select value={day} onChange={event=>{setDay(event.target.value);setLimit(pageSize);}}>
            <option value="">Tüm günler</option>
            {day&&!days.includes(day)&&<option value={day}>{fixtureDayLabel(Date.parse(day+"T12:00:00+03:00"))}</option>}
            {days.map(value=><option key={value} value={value}>{fixtureDayLabel(Date.parse(value+"T12:00:00+03:00"))}</option>)}
          </select>
        </label>}
        {(query||day)&&<button type="button" className="link-button" onClick={()=>{setQuery("");setDay("");setLimit(pageSize);}}>Filtreleri temizle</button>}
      </div>
      <p className="analysis-hint" role="status">{Math.min(limit,rows.length)} / {rows.length} maç gösteriliyor.
        {active?.updatedAt&&<> Son başarılı yenileme: {new Date(active.updatedAt).toLocaleTimeString("tr-TR",{timeZone:"Europe/Istanbul",hour:"2-digit",minute:"2-digit"})} TSİ.</>}
      </p>
      {active?.error&&<p className="analysis-warning" role="status">Fikstür yenilenemedi. Son alınan liste gösteriliyor; kaynak bilgileri güncel olmayabilir.</p>}
      {missing>0&&<p className="analysis-hint" role="status">{missing} organizasyonun verisi eksik veya kaynağına erişilemiyor.</p>}
      {showingNext&&<p className="analysis-hint">Önümüzdeki 7 gün için maç görünmüyor. Kaynaktaki sıradaki maçlar listelendi.</p>}
      {!rows.length&&!resumptions.length&&<p className="analysis-hint">{available.length&&(query||day)?"Arama ve gün filtresine uyan maç bulunamadı. Filtreleri temizleyerek tüm listeyi görebilirsin.":view==="today"?"Bugün seçili kapsamda maç görünmüyor.":view==="yesterday"?"Dün seçili kapsamda maç görünmüyor.":view==="tonight"?"Bu gece seçili kapsamda henüz başlamamış maç görünmüyor.":"Seçili kapsamda yaklaşan maç görünmüyor."}</p>}
      {[...groups].map(([day,items])=><section key={day} className="upcoming-day">
        <h3>{day===today?"Bugün · ":day===yesterday?"Dün · ":""}{fixtureDayLabel(items[0].kickoff)}</h3>
        <ul className="upcoming-list">{items.map(({candidate,kickoff,state})=><li key={candidate.fixture.id} className="upcoming-match" data-state={state}>
          <div className="upcoming-main">
            <div><time dateTime={candidate.fixture.dateOnly?day:candidate.fixture.kickoff}>{candidate.fixture.dateOnly?"Saat bekleniyor":fixtureClock(kickoff)}</time>
              <small>{fixtureCompetition(candidate)}{candidate.fixture.resumeFrom?` · Yarıda kalan maç ${candidate.fixture.resumeFrom}’dan ${candidate.fixture.score?"devam etti":"devam edecek"}`:""}{state==="upcoming"?"":` · ${candidate.fixture.score?`${candidate.feed.league.cup&&candidate.fixture.regularTimeVerified?"90 dk":"Bitti"} ${candidate.fixture.score.join("–")}`:state==="live"&&candidate.fixture.live?`Canlı ${candidate.fixture.live.score.join("–")} · ${candidate.fixture.live.displayClock??(candidate.fixture.live.source==="OpenLigaDB"?"≈":"")+candidate.fixture.live.minute+". dk"}`:fixtureStatusLabels[state]}`}</small>
              <strong>{candidate.fixture.home} – {candidate.fixture.away}</strong></div>
            {candidate.feed.league.forecastUnsupported&&["TUR_2_first-league","TUR_CUP_turkiye-kupasi","CYP_CUP_cyprus-cup","POR_2_liga-portugal-2"].includes(candidate.feed.league.slug)&&candidate.fixture.sourceUrl?<LinkOut href={candidate.fixture.sourceUrl}>{candidate.feed.league.slug==="CYP_CUP_cyprus-cup"&&candidate.fixture.regularTimeVerified?"Skor kaynağı":"Resmî maç sayfası"}</LinkOut>:
              <button type="button" className="button secondary" onClick={()=>openMatch(candidate)} aria-label={`${candidate.fixture.home} – ${candidate.fixture.away} analizini aç`}>Analizi aç <ArrowRight size={15}/></button>}
          </div>
          {candidate.feed.league.forecastUnsupported&&["TUR_2_first-league","TUR_CUP_turkiye-kupasi","CYP_CUP_cyprus-cup","POR_2_liga-portugal-2"].includes(candidate.feed.league.slug)?<p className="analysis-hint">{candidate.feed.league.forecastUnsupported}</p>:state!=="postponed"&&<>
            <FixtureDetails candidate={candidate} now={now} upcoming={state==="upcoming"||state==="date-only"}/>
            <PlayerShotDetails candidate={candidate} upcoming={state==="upcoming"} now={now}/>
          </>}
        </li>)}</ul>
      </section>)}
      {rows.length>limit&&<button type="button" className="button secondary upcoming-more" onClick={()=>setLimit(value=>value+pageSize)}>
        Daha fazla maç göster ({rows.length-limit} kaldı)
      </button>}
    </>}
    {!!resumptions.length&&<section className="upcoming-day" aria-labelledby="official-resumptions">
      <h3 id="official-resumptions">Yarıda kalan maçların devam programı</h3>
      <p className="analysis-hint">Ukrayna Premier Lig’in duyurduğu devam saatleri. Bunlar yeni maç değil; yalnızca doğrulanan maç sonu skoru gösterilir, yeni tahmin üretilmez.</p>
      <ul className="upcoming-list">{resumptions.map(row=><li key={row.id} className="upcoming-match">
        <div className="upcoming-main"><div>
          <time dateTime={row.scheduledAt}>{fixtureClock(Date.parse(row.scheduledAt))} TSİ</time>
          <small>{fixtureDayLabel(Date.parse(row.scheduledAt))} · {row.final?"Tamamlandı":"Planlanan devam"}</small>
          <strong>{row.home} – {row.away}{row.final&&` · ${row.final[0]}–${row.final[1]}`}</strong>
        </div><LinkOut href={row.source}>Resmî maç sayfası</LinkOut></div>
        <p className="analysis-hint"><LinkOut href={row.announcement}>Lig duyurusu</LinkOut></p>
      </li>)}</ul>
    </section>}
  </section>;
}

function PlayerShotDetails({candidate,upcoming,now}:{candidate:Candidate;upcoming:boolean;now:number}) {
  const [open,setOpen]=useState(false);
  const {home,away}=candidate.fixture;
  return <details className="analysis-scope upcoming-details" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary aria-label={`${home} – ${away}: Oyuncu isabetli şut tahmini`}>Oyuncu isabetli şut tahmini</summary>
    {open&&<MatchInsightsPanel candidate={candidate} upcoming={upcoming} playersOnly now={now}/>}
  </details>;
}

function FixtureDetails({candidate,now,upcoming}:{candidate:Candidate;now:number;upcoming:boolean}) {
  const [open,setOpen]=useState(false);
  const [countsOpen,setCountsOpen]=useState(false);
  const {fixture,feed}=candidate;
  const analysis=open?calculateForecast(candidate,now):null;
  const forecast=analysis?.forecast;
  const news=open?publishedNews(candidate):null;
  const cutoff=Math.min(now,Date.parse(fixture.kickoff));
  const sides=["home","away"] as const;
  const absences=sides.flatMap(side=>{
    const notes=(news?.[side].absences??[]).filter(item=>sourceTime(item.source.date)<=cutoff)
      .sort((a,b)=>sourceTime(b.source.date)-sourceTime(a.source.date));
    return [...new Map(notes.slice().reverse().map(item=>[normalize(item.name),item])).values()].reverse()
      .map(item=>({...item,team:fixture[side]}));
  });
  return <details className="analysis-scope upcoming-details" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Ayrıntılı bilgi</summary>
    {open&&<IddaaOddsProvider candidate={candidate}>
      <p>{fixtureDayLabel(Date.parse(fixture.kickoff))} · {fixture.dateOnly?"Saat bekleniyor":fixtureClock(Date.parse(fixture.kickoff))+" TSİ"} · {feed.league.name}</p>
      <p>Fikstür kaynağı · <LinkOut href={feed.source.url}>{feed.source.name}</LinkOut>{fixture.sourceUrl&&fixture.sourceUrl!==feed.source.url&&<> · <LinkOut href={fixture.sourceUrl}>{fixture.sourceUrl.startsWith("https://www.tff.org/Default.aspx?pageID=29&macID=")?"TFF maç sayfası":"Maçın kaynağı"}</LinkOut></>}</p>
      {forecast?<p><b>{forecast.modelName??(forecast.basis==="claude"?"Takım gücü · Dixon–Coles":"Poisson · Lig ve saha")}</b> · {(["home","draw","away"] as const).map((market,i)=>
        `${["1","X","2"][i]} ${formatProbability(eventProbability(forecast,[market]))}`).join(" · ")}</p>:analysis&&<p>{analysis.reason}</p>}
      <details className="analysis-scope upcoming-details" onToggle={event=>setCountsOpen(event.currentTarget.open)}>
        <summary>{upcoming?"Korner ve kart tahmini":"Korner ve kart ayrıntıları"}</summary>
        {countsOpen&&<CountPanel key={fixture.id} candidate={candidate} automatic={forecast?.setPieces} compact forecast={forecast} now={now}/>}
      </details>
      <IddaaOddsPanel/>
      {upcoming&&[fixture.home,fixture.away].map(team=>{
        const red=lastMatchRedCards(candidate,team,now);
        return red&&<p key={team}>{team}, son maçında ({red.opponent}) {red.count} kırmızı kart gördü. Oyuncunun ceza durumu ayrıca doğrulanmalı.</p>;
      })}
      <h4>Kadro, sakatlık ve ceza notları</h4>
      {sides.map(side=>{
        const notes=absences.filter(item=>item.team===fixture[side]);
        const lineup=news?.[side].lineup;
        return <div key={side}><strong>{fixture[side]}</strong>
          {lineup&&sourceTime(lineup.source.date)<=cutoff&&<p>{lineup.status==="confirmed"?"İlk 11":"Muhtemel 11"} · {lineup.players.join(", ")} · <LinkOut href={lineup.source.url}>{lineup.source.name}</LinkOut> · {sourceDate(lineup.source.date)}</p>}
          {notes.length?<ul className="upcoming-news">{notes.map(item=><li key={item.name}>
            <b>{item.status==="doubtful"?"Şüpheli":/cezalı|cezası/i.test(item.reason)?"Cezalı":/sakat/i.test(item.reason)?"Sakat":"Kadro dışı"} · {item.name}</b> · {item.reason} · <LinkOut href={item.source.url}>{item.source.name}</LinkOut> · {sourceDate(item.source.date)}
          </li>)}</ul>:<p>Bu karşılaşma için doğrulanmış kadro eksikliği kaydı bulunamadı.</p>}
        </div>;
      })}
    </IddaaOddsProvider>}
  </details>;
}
