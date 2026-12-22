"use client";

import {ExtendedReplay} from "./extended-replay";
import {BasketballShell} from "./basketball/shell";
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, CalendarDays, ChevronRight, CircleCheck,
  ClipboardList, Clock3, Database, FlaskConical, Layers3, LayoutDashboard, ListChecks, LockKeyhole, Menu, MessageSquarePlus, Pencil,
  Plus, RefreshCw, Search, ShieldCheck, Sparkles, Target, Ticket, TriangleAlert, X,
} from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  Coupon, Match, Workspace, auditLink, baseCoupons, baseMatches, cohorts, couponLabels, emptyWorkspace,
  categoryLink, forwardLink, forwardResultsLink, forwardTarget, historicalModels, historicalScoreChecks, historicalScoreSources, referenceLink, matchHit, niceDate, pct, probability, resultLabels, scored, statistics, taskLabels, taskList, trNumber,
} from "./data/records";
import AnalysisWorkspace from "./analysis/workspace";
import UpcomingMatches from "./analysis/upcoming";
import type {Candidate} from "./analysis/fixtures";
import {TrackedCouponsPanel} from "./analysis/tracked-coupons";
import ChangeRequests from "./change-requests";
import {CouponReportsPanel} from "./coupon-reports-panel";
import {ResultNotes} from "./result-notes";
import dailySeriesMeta from "./data/daily-series-meta.json";
import { categories, categoryMatches, categoryStatistics } from "./data/categories";
import { Editor, EditorDialog } from "./editors";
import { CalibrationChart, Empty, HistoricalChart, HistoryReport, LinkOut, LiveComparison, MetricLegend, PanelTitle, ReportLegend, ViewAll } from "./reporting";
const DailySeriesPanel=lazy(()=>import("./analysis/daily-series-panel"));
const BasketballPanel=lazy(()=>import("./basketball/panel"));
const AccuracyPanel=lazy(()=>import("./analysis/accuracy-panel"));

const sidebarNavigation = [
  {id:"analysis", label:"Maç & kupon analizi", icon:Sparkles},
  {id:"upcoming", label:"Beklenen Maçlar", icon:CalendarDays},
  {id:"basketbol", label:"Basketbol Tahmini", icon:Activity},
  {id:"daily-series", label:"Yeni 500 · Günlük seri", icon:Target},
  {id:"coupons", label:"Kupon kayıtları", icon:Ticket},
  {id:"accuracy", label:"İsabet taraması", icon:Target},
  {id:"change-requests", label:"İstek kutusu", icon:MessageSquarePlus},
] as const;
const navigation = [
  ...sidebarNavigation,
  {id:"overview", label:"Genel bakış", icon:LayoutDashboard},
  {id:"history", label:"Geçmiş test", icon:BarChart3},
  {id:"forward", label:"İleriye dönük test", icon:Target},
  {id:"rounds", label:"Tahmin turları", icon:Layers3},
  {id:"matches", label:"Maç kayıtları", icon:ClipboardList},
  {id:"tasks", label:"Görevler", icon:ListChecks},
] as const;
type Page = typeof navigation[number]["id"];
const tabItems:Array<{id:Page;label:string}>=[
  {id:"overview",label:"Genel bakış"},
  {id:"analysis",label:"Maç analizi"},
  {id:"upcoming",label:"Beklenen Maçlar"},
  {id:"history",label:"500 maç · Geçmiş"},
  {id:"forward",label:"500 maç · İleriye dönük"},
  {id:"daily-series",label:"Yeni 500 · Günlük"},
  {id:"rounds",label:"15 tahmin turu"},
];
const titles:Record<Page,[string,string]>={
  overview:["Genel bakış","Maç tahminlerini, sanal sonuçları ve model doğrulama durumunu tek yerden izle."],
  analysis:["Maç ve kupon analizi","Maç adından fikstürü bul, güncel kaynakla olasılıkları hesapla ve kuponunu incele."],
  upcoming:["Beklenen Maçlar","Haftalık fikstüre göz at veya bugünün maçlarını takip et."],
  basketbol:["Basketbol Tahmini","NBA fikstürü ve deneysel tahminler."],
  "daily-series":["Yeni 500 maç · Günlük seri","Eski 500 + yeni 500 = 1.000 ileri tahmin kaydı. Kilitli tercihler ve koşullu kâr/zarar hesabı."],
  history:["500 maçlık geçmiş test","Premier League’de kronolojik test. Bildirilen metrikler ile maç bazlı kanıtları ayrı incele."],
  forward:["500 maçlık ileriye dönük test","İlk tahminleri, daha sonra eklenen skorları ve ölçülebilir performansı takip et."],
  rounds:["15 tahmin turu","Kilitli defterde aynı 500 maç için tutulan 15 tahmin kategorisini incele."],
  matches:["Maç kayıtları","Tahmin, gerçekleşen sonuç, kaynak doğrulaması ve hata notlarını incele."],
  coupons:["Kupon kayıtları","Kişisel kupon geri bildirimlerini, kilitli model takibini ve sanal arşivi incele."],
  accuracy:["İsabet taraması","Kilitli kuponlarının ve model tahminlerinin ölçülen isabetini gör."],
  tasks:["Sonraki görevler","Uygulanabilir işleri durumlarına göre sırala ve tamamlanan işlere kanıt ekle."],
  "change-requests":["İstek kutusu","Panel için bir öneri gönder veya daha önce gönderdiğin isteğin durumunu gör."],
};
const isPage=(p:string):p is Page=>navigation.some(n=>n.id===p);
const statusOf=(m:Match)=>m.result?.status??"pending";

function Badge({kind,children}:{kind:string;children:React.ReactNode}) {
  return <span className={"badge badge-"+kind}><i/>{children}</span>;
}
function Action({label,click}:{label:string;click:()=>void}) {
  return <button className="button primary" onClick={click}><Plus size={17}/>{label}</button>;
}
export default function Dashboard() {
  const [page,setPage]=useState<Page>("overview");
  const [fixtureToAnalyze,setFixtureToAnalyze]=useState<Candidate|null>(null);
  const [menu,setMenu]=useState(false);
  const [editor,setEditor]=useState<Editor|null>(null);
  const [workspace,setWorkspace]=useState(emptyWorkspace);
  const [revision,setRevision]=useState(0);
  const [sync,setSync]=useState<"loading"|"ready"|"guest"|"error">("loading");
  const [notice,setNotice]=useState("");
  const [includeReported,setIncludeReported]=useState(true);
  const refreshSequence=useRef(0);

  const clearPersonalData=useCallback(()=>{
    refreshSequence.current++;
    setWorkspace(emptyWorkspace);setRevision(0);setEditor(null);setSync("guest");
  },[]);

  const refresh=useCallback(async()=>{
    const sequence=++refreshSequence.current;
    try {
      const r=await fetch("/api/records",{cache:"no-store"});
      if(sequence!==refreshSequence.current)return;
      if(r.status===401){clearPersonalData();return;}
      if(!r.ok)throw new Error();
      const result=await r.json() as {data:Workspace;revision:number};
      if(sequence!==refreshSequence.current)return;
      setWorkspace(result.data);setRevision(result.revision);setSync("ready");
    } catch {if(sequence===refreshSequence.current)setSync("error");}
  },[clearPersonalData]);
  useEffect(()=>{
    function syncPage(){
      const hash=window.location.hash.slice(1);
      if(hash!=="analysis")setFixtureToAnalyze(null);
      setPage(isPage(hash)?hash:"overview");
      setMenu(false);
    }
    const initial=window.requestAnimationFrame(()=>{syncPage();void refresh();});
    window.addEventListener("hashchange",syncPage);
    return ()=>{
      window.cancelAnimationFrame(initial);
      window.removeEventListener("hashchange",syncPage);
    };
  },[refresh]);
  useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(""),3800);return()=>clearTimeout(timer);},[notice]);
  function navigate(p:Page) {
    if(p!=="analysis")setFixtureToAnalyze(null);
    setPage(p);setMenu(false);window.location.hash=p==="overview"?"":p;window.scrollTo(0,0);
  }
  async function save(edit:(prior:Workspace)=>Workspace) {
    const sequence=++refreshSequence.current;
    const data=edit(workspace);
    const response=await fetch("/api/records",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({revision,data})});
    const result=await response.json() as {data:Workspace;revision:number;error?:string};
    if(sequence!==refreshSequence.current)throw new Error("Oturum veya kayıtlar yenilendi. Güncel verileri kontrol ederek tekrar dene.");
    if(response.status===401)clearPersonalData();
    if(response.status===409)await refresh();
    if(!response.ok)throw new Error(result.error);
    setWorkspace(result.data);setRevision(result.revision);setNotice("Değişiklik kaydedildi.");
  }
  function exportData() {
    const blob=new Blob([JSON.stringify({project:"MatchAnaliz AI",exportedAt:new Date().toISOString(),data:workspace},null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");a.href=url;a.download="matchanaliz-panel-kayitlari.json";a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  if(page==="basketbol")return <BasketballShell onExit={()=>navigate("overview")}>
    <Suspense fallback={<section className="panel" role="status">Basketbol bölümü yükleniyor…</section>}><BasketballPanel/></Suspense>
  </BasketballShell>;

  const all=([...baseMatches,...Object.values(workspace.matches)] as Match[]).map(m=>({...m,result:workspace.results[m.fixtureId??m.id]??m.result}));
  const coupons=[...baseCoupons.map(c=>workspace.coupons[c.id]??c),...Object.values(workspace.coupons).filter(c=>!baseCoupons.some(s=>s.id===c.id))];
  const forward=all.filter(m=>m.cohort==="forward");
  const historical=all.filter(m=>m.cohort==="history");
  const rounds=all.filter(m=>m.cohort==="rounds");
  const archives=all.filter(m=>m.cohort==="archive");
  const lockedForward=forward.filter(m=>m.id.startsWith("TEST-"));
  const confirmed=lockedForward.filter(m=>scored(m)).length;
  const reported=lockedForward.filter(m=>m.result?.status==="reported").length;
  const issueCount=new Set(all.filter(m=>statusOf(m)==="conflict"||statusOf(m)==="partial").map(m=>m.fixtureId??m.id)).size;
  const done=taskList.filter(x=>(x.status==="done"||workspace.tasks[x.id]?.status==="done")).length;
  const action=page==="coupons"?<Action label="Sanal kupon ekle" click={()=>setEditor({kind:"coupon"})}/>:page==="tasks"||page==="rounds"||page==="change-requests"||page==="upcoming"||page==="daily-series"||page==="accuracy"?null:<Action label="Tahmin ekle" click={()=>setEditor({kind:"match",cohort:page==="history"?"history":"forward"})}/>;

  return <div className="shell">
    {menu&&<button className="mobile-overlay" aria-label="Menüyü kapat" onClick={()=>setMenu(false)}/>}
    <aside className={"sidebar"+(menu?" open":"")} aria-label="Ana menü">
      <button className="brand" onClick={()=>navigate("overview")} aria-label="MatchAnaliz AI genel bakış"><span className="brand-icon"><Activity size={23}/></span><strong>MatchAnaliz <b>AI</b></strong></button>
      <nav>{sidebarNavigation.map(({id,label,icon:Icon})=><button key={id} aria-current={page===id?"page":undefined} onClick={()=>navigate(id)}><Icon size={19}/>{label}{page===id&&<span className="nav-dot"/>}</button>)}</nav>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="breadcrumb"><button className="icon-button mobile-menu" aria-label={menu?"Menüyü kapat":"Menüyü aç"} aria-expanded={menu} onClick={()=>setMenu(!menu)}>{menu?<X size={23}/>:<Menu size={23}/>}</button><span className="crumb-root">Çalışma alanı</span><ChevronRight className="crumb-divider" size={15}/><strong>{navigation.find(x=>x.id===page)?.label}</strong></div>
        <div className="top-actions"><span className="private-tag"><LockKeyhole size={14}/> Kişisel kayıtlar</span><button onClick={exportData} disabled={sync!=="ready"} className="icon-button download" title="Paneldeki düzenlemeleri JSON olarak indir" aria-label="Kayıtları dışa aktar"><ArrowDownToLine size={19}/></button></div>
      </header>
      <div className="main-inner">
        {sync==="error"&&<div className="notice error">Kişisel kayıtlar yüklenemedi. <button className="link-button" onClick={refresh}>Tekrar dene</button></div>}
        {sync==="guest"&&<div className="notice"><a href="/signin-with-chatgpt?return_to=%2F" target="_top">Düzenleme için ChatGPT hesabınla giriş yap</a>.</div>}
        <div className="page-heading"><div className={page==="overview"?"overview-heading":undefined}><div className="eyebrow"><i/> MAÇ VE MODEL TAKİBİ</div>{page==="overview" ? <div className="overview-title"><h1>{titles[page][0]}</h1><button type="button" className="button secondary" onClick={()=>window.location.reload()}><RefreshCw size={16} aria-hidden="true"/> Güncelle</button></div> : <h1>{titles[page][0]}</h1>}<p>{titles[page][1]}</p></div>{action}</div>
        <nav className="tabs" aria-label="Deney görünümleri">{tabItems.map(({id,label})=><button key={id} aria-current={page===id?"page":undefined} onClick={()=>navigate(id)}>{label}</button>)}</nav>
        {page==="overview"&&<>
          <section className="hero">
            <div className="hero-content"><span className="hero-label"><span/> DOĞRULAMA PANELİ</span><h2>MatchAnaliz AI</h2><p>Tahminleri kaydet, sonuçları doğrula ve model performansını zaman içinde izle.</p><button className="hero-link" onClick={()=>navigate("analysis")}>Yeni maç analizi aç <ArrowRight size={15}/></button></div>
            <svg className="pitch" viewBox="0 0 480 240" aria-hidden="true"><g fill="none" stroke="#e1dcff" strokeWidth="1.4"><rect x="58" y="21" width="385" height="196" rx="2"/><path d="M250 21v196 M58 58h66v122H58m385-122h-66v122h66M58 88h28v62H58m385-62h-28v62h28"/><circle cx="250" cy="119" r="40"/><circle cx="250" cy="119" r="2"/><path d="M124 92a36 36 0 0 1 0 54m253-54a36 36 0 0 0 0 54"/></g></svg>
          </section>
          <div className="stats-grid">
            <Stat icon={Database} color="violet" title="Kilitli ileri maç kaydı" value={String(forwardTarget+dailySeriesMeta.count)} note="İlk 500 + yeni günlük seri 500" onClick={()=>navigate("daily-series")}/>
            <Stat icon={ShieldCheck} color="green" title="Panelde doğrulanan ileri sonuç" value={String(confirmed)} total={"/ "+forwardTarget} note={reported+" skor kaynakta bildirildi"} onClick={()=>navigate("forward")}/>
            <Stat icon={Ticket} color="blue" title="Sanal kupon" value={String(coupons.length)} note={coupons.filter(x=>x.status==="won"||x.status==="lost").length+" sonuçlandırılmış kayıt"} onClick={()=>navigate("coupons")}/>
            <Stat icon={ListChecks} color="orange" title="Tamamlanan görev" value={String(done)} total={"/ "+taskList.length} note={taskList.length-done+" açık takip işi"} onClick={()=>navigate("tasks")}/>
          </div>
          <ExtendedReplay/>
          <div className="view-grid">
            <section className="panel"><PanelTitle title="Model performansı" description="500 maçlık geçmiş test · arşiv koşusu" action={<ViewAll label="Ayrıntılar" onClick={()=>navigate("history")}/>}/><ReportLegend/><HistoricalChart/><div className="chart-footer"><Badge kind="done">500 skor doğrulandı</Badge><span>Daha düşük değer daha iyi</span></div></section>
            <section className="panel validation"><PanelTitle title="Doğrulama gündemi" description="İnceleme bekleyen kayıtlar" action={<span className="alert-icon"><TriangleAlert size={18}/></span>}/>
              <div className="validation-items">
                <Issue icon={Database} title="Geçmiş skor kontrolü" desc={historicalScoreChecks+" adet işaretlenen 0–0 kaydı doğrulandı"} tone="amber" onClick={()=>navigate("history")}/>
                <Issue icon={TriangleAlert} title="Çelişkili veya eksik sonuçlar" desc={issueCount+" maç / seçim kaydı incelemede"} tone="rose" onClick={()=>navigate("matches")}/>
                <Issue icon={Layers3} title="15 tahmin kategorisi" desc="Kilitli tahminler yüklü · sonuç doğrulaması sürüyor" tone="purple" onClick={()=>navigate("rounds")}/>
              </div><ViewAll label="Tüm görevleri gör" onClick={()=>navigate("tasks")}/>
            </section>
          </div>
          <section className="panel"><PanelTitle title="İleriye dönük maç kayıtları" description="Kilitli defterden ilk karşılaşmalar" action={<ViewAll label="Maçları gör" onClick={()=>navigate("forward")}/>}/><MatchRows rows={forward.slice(0,5)} edit={setEditor}/></section>
        </>}
        {page==="analysis"&&<AnalysisWorkspace initialCandidate={fixtureToAnalyze}/>}
        {page==="upcoming"&&<UpcomingMatches openMatch={candidate=>{setFixtureToAnalyze(candidate);navigate("analysis");}}/>}
        {page==="daily-series"&&<Suspense fallback={<section className="panel" role="status">Günlük seri yükleniyor…</section>}><DailySeriesPanel/></Suspense>}
        {page==="accuracy"&&<Suspense fallback={<section className="panel" role="status">İsabet taraması yükleniyor…</section>}><AccuracyPanel key={sync==="ready"?"account":"guest"}/></Suspense>}
        {page==="history"&&<HistoricalMatches rows={historical} edit={setEditor}/>}
        {page==="forward"&&<>
          <section className="panel forward-summary"><div><div className="eyebrow"><i/> M0_POISSON_SHRINK5</div><h2>Kilitli ileri test</h2><p>7 Kasım – 20 Aralık 2026 · 9 lig · 1.032 geçmiş maçtan kurulan deneysel Poisson modeli.</p><div className="inline-links"><LinkOut href={forwardLink}>İlk tahmin defteri</LinkOut><LinkOut href={forwardResultsLink}>Sonuç defteri</LinkOut><LinkOut href={referenceLink}>Piyasa referansı</LinkOut></div></div>
            <div className="progress-box"><span>Panelde doğrulanan sonuçlar</span><strong>{confirmed}<small> / {forwardTarget}</small></strong><progress max={forwardTarget} value={confirmed} aria-label="Doğrulanmış sonuç ilerlemesi"/><small>{reported} skor kaynakta bildirildi · İlk tahminler kilitli.</small></div></section>
          <EvidenceFilter value={includeReported} change={setIncludeReported}/><LiveComparison rows={forward} includeReported={includeReported}/><MatchTable title="İleriye dönük maç kayıtları" description="Kilitli 500 ilk tahmin, karşılaştırma tahminleri ve kişisel kayıtlar. Maç ayrıntısında kaynakları ve 90 dakika skorunu inceleyebilirsin." rows={forward} edit={setEditor}/><MetricLegend/>
        </>}
        {page==="rounds"&&<PredictionCategories locked={lockedForward} rounds={rounds} workspace={workspace} edit={setEditor}/>}
        {page==="matches"&&<MatchTable title="Tüm maç ve seçim kayıtları" description="Test grubu veya doğrulama durumuna göre filtrele." rows={all} edit={setEditor} showCohort/>}
        {page==="coupons"&&<><CouponReportsPanel key={sync==="guest"?"guest":"account"} reports={workspace.couponReports} canSave={sync==="ready"} save={save}/><TrackedCouponsPanel/><Coupons items={coupons} archive={archives} edit={setEditor}/></>}
        {page==="tasks"&&<Tasks workspace={workspace} edit={setEditor}/>}
        {page==="change-requests"&&<ChangeRequests/>}
        <footer className="footer"><span><ShieldCheck size={16}/> MatchAnaliz AI · Sanal analiz ve model doğrulama</span><a href="https://github.com/cigdemeren777-design/matchanaliz-ai-panel" target="_blank" rel="noopener noreferrer">Kaynak kodu (GitHub)</a><span><Clock3 size={15}/> Başlangıç arşivi · Kasım 2026</span></footer>
      </div>
    </main>
    {editor&&<EditorDialog key={JSON.stringify(editor)} editor={editor} close={()=>setEditor(null)} save={save} workspace={workspace} canSave={sync==="ready"} addModel={fixture=>setEditor({kind:"match",cohort:"forward",fixture})}/>}
    {notice&&<div className="toast" role="status"><CircleCheck size={19}/>{notice}</div>}
  </div>;
}

function Stat({icon:Icon,color,title,value,total,note,onClick}:{icon:typeof Database;color:string;title:string;value:string;total?:string;note:string;onClick:()=>void}) {
  return <button className="stat panel" onClick={onClick}><div className="stat-top"><span className={"stat-icon "+color}><Icon size={20}/></span><ArrowRight size={16}/></div><span className="stat-title">{title}</span><strong>{value}{total&&<small> {total}</small>}</strong><span className="stat-note">{note}</span></button>;
}
function Issue({icon:Icon,title,desc,tone,onClick}:{icon:typeof Database;title:string;desc:string;tone:string;onClick:()=>void}) {
  return <button className="issue" onClick={onClick}><span className={"issue-icon "+tone}><Icon size={17}/></span><span><strong>{title}</strong><small>{desc}</small></span><ChevronRight size={16}/></button>;
}
function MatchRows({rows,edit,comparisons}:{rows:Match[];edit:(e:Editor)=>void;comparisons?:ReadonlyMap<string,Match>}) {
  return <div className="scroll-table matches-scroll"><table className="match-table"><thead><tr><th>Maç / Lig</th><th>Doğrulama</th><th>Tahmin</th><th>Sonuç</th><th>Güven</th><th>Doğrulama notu</th><th><span className="sr-only">İşlemler</span></th></tr></thead><tbody>
    {rows.map(m=>{
      const p=probability(m);
      const comparison=comparisons?.get(m.id);
      const status=statusOf(m);
      const hit=status==="verified"||status==="reported"?matchHit(m):null;
      return <tr key={m.id}><td className="match-name"><button className="match-link" onClick={()=>edit({kind:"result",match:m})}>{m.home} <span>–</span> {m.away}</button><small>{m.league} · {niceDate(m.date)}</small></td>
        <td><Badge kind={status}>{resultLabels[status]}</Badge><small>{m.sourceUrl?"Tahmin kaynağı kayıtlı":"Tahmin kaynağı eksik"}</small></td><td><strong>{m.pick}</strong><small>{m.market==="1X2"?m.model:m.market}</small>{comparison&&<small><button className="match-link" onClick={()=>edit({kind:"result",match:comparison})}>{comparison.model} · {comparison.pick} · {pct(probability(comparison))}</button></small>}</td>
        <td><span>{m.result?.score||"—"}</span>{hit!==null&&<small className={hit?"success-text":"loss-text"}>{hit?"İsabet":"İsabetsiz"}</small>}</td>
        <td><span title="Kaydedilmiş seçim olasılığı. Kalibre güven düzeyi henüz ölçülmedi.">{p===undefined?"Eksik":pct(p)}</span>{p!==undefined&&<small>Ham olasılık</small>}</td><td className="reason-cell"><ResultNotes result={m.result} hit={hit}/></td>
        <td><div className="row-actions">{m.id.startsWith("MAN-")&&!m.locked&&<button className="icon-button" onClick={()=>edit({kind:"match",match:m,cohort:m.cohort})} title="Tahmini düzenle" aria-label={m.home+" tahminini düzenle"}><Pencil size={15}/></button>}<button className="icon-button" onClick={()=>edit({kind:"result",match:m})} title="Maçı incele" aria-label={m.home+" maçını incele"}><ChevronRight size={18}/></button></div></td></tr>;
    })}</tbody></table></div>;
}

function MatchTable({title,description,rows,edit,empty,showCohort=false,comparisons}:{title:string;description?:string;rows:Match[];edit:(e:Editor)=>void;empty?:string;showCohort?:boolean;comparisons?:ReadonlyMap<string,Match>}) {
  const [search,setSearch]=useState("");
  const [status,setStatus]=useState("");
  const [cohort,setCohort]=useState("");
  const [current,setCurrent]=useState(1);
  const pageSize=12;
  const match=search.trim().toLocaleLowerCase("tr-TR");
  const filtered=rows.filter(r=>(!status||statusOf(r)===status)&&(!cohort||r.cohort===cohort)&&(!match||[r.id,r.home,r.away,r.league,r.model].join(" ").toLocaleLowerCase("tr-TR").includes(match)));
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const page=Math.min(current,pages);
  const reset=(setter:(v:string)=>void,value:string)=>{setter(value);setCurrent(1);};
  return <section className="panel match-panel"><PanelTitle title={title} description={description} action={<span className="count-pill">{rows.length} kayıt</span>}/>
    <div className="filterbar"><label className="search-field"><Search size={17}/><input aria-label="Maç, lig veya kimlik ara" placeholder="Maç, lig veya kimlik ara" value={search} onChange={e=>reset(setSearch,e.target.value)}/></label>
      <select aria-label="Doğrulama filtresi" value={status} onChange={e=>reset(setStatus,e.target.value)}><option value="">Tüm doğrulama durumları</option>{Object.entries(resultLabels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
      {showCohort&&<select aria-label="Test grubu filtresi" value={cohort} onChange={e=>reset(setCohort,e.target.value)}><option value="">Tüm test grupları</option>{Object.entries(cohorts).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>}
    </div>
    {filtered.length?<><MatchRows rows={filtered.slice((page-1)*pageSize,page*pageSize)} edit={edit} comparisons={comparisons}/><div className="pagination"><span>{(page-1)*pageSize+1}–{Math.min(page*pageSize,filtered.length)} / {filtered.length} kayıt</span><div><button className="icon-button" aria-label="Önceki sayfa" disabled={page===1} onClick={()=>setCurrent(page-1)}><ArrowLeft size={16}/></button><span>{page} / {pages}</span><button className="icon-button" aria-label="Sonraki sayfa" disabled={page===pages} onClick={()=>setCurrent(page+1)}><ArrowRight size={16}/></button></div></div></>:<Empty title={rows.length?"Eşleşen kayıt yok":"Kayıt bekleniyor"} description={rows.length?"Başka bir arama veya filtre dene.":empty??"Kaynaklı ilk tahminleri buraya ekleyebilirsin."}/>}
  </section>;
}

function HistoricalMatches({rows,edit}:{rows:Match[];edit:(e:Editor)=>void}) {
  const [includeReported,setIncludeReported]=useState(true);
  const comparisons=new Map<string,Match>();
  for(const match of rows) {
    if(match.fixtureId) comparisons.set(match.fixtureId,match);
  }
  return <>
    <HistoryReport/>
    <EvidenceFilter value={includeReported} change={setIncludeReported}/>
    <LiveComparison rows={rows} includeReported={includeReported} modelNames={historicalModels}/>
    <MatchTable title="Maç bazlı geçmiş kayıtlar" description="Poisson ve lig baz oranları aynı maç satırında. Kaynakları ve 1X2 olasılıklarını görmek için tahmine veya maç adına dokun." rows={rows.filter(match=>!match.fixtureId)} comparisons={comparisons} edit={edit}/>
    <MetricLegend/>
  </>;
}

function EvidenceFilter({value,change}:{value:boolean;change:(value:boolean)=>void}) {
  return <section className="panel compact-panel">
    <PanelTitle title="Sonuç kapsamı" description="Ön incelemede kaynağın bildirdiği skorlar da yer alır. Çelişkili ve eksik skorlar ölçüm dışıdır."
      action={<div className="segmented"><button aria-pressed={value} onClick={()=>change(true)}>Ön inceleme</button><button aria-pressed={!value} onClick={()=>change(false)}>Yalnız doğrulananlar</button></div>}/>
  </section>;
}

function PredictionCategories({locked,rounds,workspace,edit}:{locked:Match[];rounds:Match[];workspace:Workspace;edit:(e:Editor)=>void}) {
  const [selected,setSelected]=useState(0);
  const [manual,setManual]=useState(false);
  const [includeReported,setIncludeReported]=useState(true);
  const data=categories.map((label,index)=>{
    const rows=categoryMatches(locked,index);
    return {label,rows,metrics:categoryStatistics(rows,index,includeReported)};
  });
  const current=data[selected];
  const editOriginal=(e:Editor)=>{
    if(e.kind==="result"){
      const original=locked.find(match=>match.id===e.match.id);
      if(original) edit({kind:"result",match:original});
    }
  };
  return <>
    <section className="panel">
      <PanelTitle title="15 tahmin kategorisi" description="Kaynak defterinde 15 tur, aynı 500 maçtan türetilen kategorilerdir. Sonuçlar ortak 90 dakika skorundan gelir."
        action={<LinkOut href={categoryLink}>Kilitli kategori defteri</LinkOut>}/>
      <div className="segmented"><button aria-pressed={!manual} onClick={()=>setManual(false)}>Kilitli kategoriler</button><button aria-pressed={manual} onClick={()=>setManual(true)}>Özel tur kayıtları</button></div>
      {!manual&&<div className="round-grid category-grid">{data.map(({label,rows,metrics},index)=><button key={label} className={selected===index?"selected":""} aria-pressed={selected===index} onClick={()=>setSelected(index)}>
        <strong>{String(index+1).padStart(2,"0")}</strong><span>{label}</span><small>{metrics?.n??0} / {rows.length} skor</small>
      </button>)}</div>}
    </section>
    {manual?<Rounds rows={rounds} workspace={workspace} edit={edit}/>:<>
      <EvidenceFilter value={includeReported} change={setIncludeReported}/>
      {selected===0?<LiveComparison rows={current.rows} includeReported={includeReported}/>:<section className="panel">
        <PanelTitle title={current.label+" · kalibrasyon"} description="Olayın tahmin olasılığı ve gerçekleşme sıklığı"/>
        {current.metrics?<CalibrationChart bins={current.metrics.calibration}/>:<Empty title="Kalibrasyon için sonuç bekleniyor" description="Ölçüme uygun 90 dakika skorları geldikçe grafik güncellenir."/>}
      </section>}
      <section className="panel">
        <PanelTitle title="15 kategorinin karşılaştırması" description={includeReported?"Ön inceleme · kaynakta bildirilen skorlar dahil":"Yalnız panelde doğrulanan skorlar"}/>
        <div className="scroll-table"><table><thead><tr><th>Kategori</th><th>Ölçülen / Hedef</th><th>Brier</th><th>Log loss</th><th>İsabet</th><th>Durum</th></tr></thead><tbody>
          {data.map(({label,rows,metrics},index)=><tr key={label}><td><button className="match-link" onClick={()=>setSelected(index)}>{label}</button></td><td>{metrics?.n??0} / {rows.length}</td><td>{metrics?trNumber(metrics.brier,4):"Eksik"}</td><td>{metrics?trNumber(metrics.logLoss,4):"Eksik"}</td><td>{metrics?pct(metrics.hit):"Eksik"}</td><td><Badge kind={!includeReported&&metrics?.n===forwardTarget?"verified":"partial"}>{!includeReported&&metrics?.n===forwardTarget?"Doğrulandı":"Doğrulama sürüyor"}</Badge></td></tr>)}
        </tbody></table></div>
        <p className="panel-note">1X2 Brier üç sınıflıdır. Diğer satırlar olay bazlı ikili Brier kullanır. İkili seçimler %50 eşiğinden, tam skor isabeti ise kaydedilen skorun tutmasından hesaplanır.</p>
      </section>
      <MatchTable key={selected} title={current.label+" · maç kayıtları"} description="Kayıt ayrıntısı ilk tahmini ve kaynakları gösterir." rows={current.rows} edit={editOriginal}/>
      <MetricLegend/>
    </>}
  </>;
}

function Rounds({rows,workspace,edit}:{rows:Match[];workspace:Workspace;edit:(e:Editor)=>void}) {
  const [active,setActive]=useState(1);
  const roundData=Array.from({length:15},(_,i)=>{
    const n=i+1; const records=rows.filter(m=>m.round===n);const ref=workspace.rounds[n];
    const status=ref?.url&&ref.date&&records.length&&records.every(m=>statusOf(m)==="verified")?"done":ref?.url||records.length?"doing":"pending";
    return {n,records,ref,status};
  });
  const current=roundData[active-1];
  return <>
    <section className="panel"><PanelTitle title="Tur karşılaştırması" description={"15 ayrı takip alanı · "+roundData.filter(r=>r.status==="done").length+" tamamlanan tur"}/>
      <div className="round-grid">{roundData.map(r=><button key={r.n} className={active===r.n?"selected":""} aria-pressed={active===r.n} onClick={()=>setActive(r.n)}><strong>{String(r.n).padStart(2,"0")}</strong><span>{r.status==="done"?"Doğrulandı":r.status==="doing"?"İncelemede":"Kayıt yok"}</span><small>{r.records.length} maç</small></button>)}</div>
    </section>
    <section className="panel" id="selected-round"><PanelTitle title={active+". tahmin turu"} description={current.ref?.date?niceDate(current.ref.date):"Tur tarihi henüz girilmedi."} action={<button className="button secondary" onClick={()=>edit({kind:"round",round:active})}><Pencil size={15}/> Turu düzenle</button>}/>
      <div className="filterbar round-controls"><Badge kind={current.status}>{current.status==="done"?"Doğrulandı":current.status==="doing"?"İncelemede":"Özgün kayıt bekliyor"}</Badge>{current.ref?.url&&<LinkOut href={current.ref.url}>Tur kaynağı</LinkOut>}<Action label="Tura maç ekle" click={()=>edit({kind:"match",cohort:"rounds",round:active})}/></div>{current.ref?.note&&<p className="panel-note">{current.ref.note}</p>}
    </section>
    <LiveComparison rows={current.records}/>
    <MatchTable key={active} title="Turun maç kayıtları" rows={current.records} edit={edit}/>
    <section className="panel"><PanelTitle title="15 turun karşılaştırma tablosu" description="İsabet ve olasılık metrikleri için doğrulanmış 1X2 kayıtları gerekir."/>
    <div className="scroll-table"><table><thead><tr><th>Tur</th><th>Durum</th><th>Maç</th><th>Doğrulandı</th><th>Poisson Brier</th><th>Poisson log loss</th><th>Poisson isabet</th></tr></thead><tbody>{roundData.map(r=>{
      const poisson=statistics(r.records.filter(m=>m.model==="Poisson"));
      return <tr key={r.n}><td><button className="match-link" onClick={()=>{setActive(r.n);document.getElementById("selected-round")?.scrollIntoView();}}>{r.n}. tur</button></td><td><Badge kind={r.status}>{r.status==="done"?"Doğrulandı":r.status==="doing"?"İncelemede":"Kayıt bekliyor"}</Badge></td><td>{r.records.length}</td><td>{r.records.filter(m=>statusOf(m)==="verified").length}</td><td>{poisson?trNumber(poisson.brier,4):"Eksik"}</td><td>{poisson?trNumber(poisson.logLoss,4):"Eksik"}</td><td>{poisson?pct(poisson.hit):"Eksik"}</td></tr>;
    })}</tbody></table></div></section><MetricLegend/>
  </>;
}

function Coupons({items,archive,edit}:{items:Coupon[];archive:Match[];edit:(e:Editor)=>void}) {
  const [filter,setFilter]=useState("");
  const wins=baseMatches.filter(x=>x.cohort==="archive"&&x.result?.status==="reported"&&x.result.hit===true).length;
  const settled=baseMatches.filter(x=>x.cohort==="archive"&&x.result?.status==="reported").length;
  return <>
    <div className="view-grid"><section className="panel"><PanelTitle title="Arşiv seçimlerinin sonuçları" description="7 Kasım denetimi · kaynakta kabul edilen 16 seçim"/><div className="coupon-chart"><span><strong>{wins} / {settled}</strong> isabet</span><div className="stacked" role="img" aria-label={wins+" isabet, "+(settled-wins)+" isabetsiz"}><i style={{width:(settled?wins/settled*100:0)+"%"}}/><i/></div><div className="chart-legend"><span><i className="dot mint"/> {wins} doğru</span><span><i className="dot blush"/> {settled-wins} yanlış</span></div></div><p className="panel-note">Denetimde bildirilen Brier 0,274094 ve log loss 0,741856, 16 ikili seçimi betimler. Seçimler ilişkili olabilir. Bu değerler 1X2 model testlerine katılmaz.</p></section>
    <section className="panel validation"><PanelTitle title="Çelişkili ve eksik sonuçlar" description="İnceleme bitene kadar seçim metriğine dahil edilmez"/>
      <div className="validation-items">{archive.filter(m=>statusOf(m)==="conflict"||statusOf(m)==="partial").map(m=><Issue key={m.id} icon={TriangleAlert} title={m.home+" – "+m.away} desc={m.result?.reason??"Kaynak kontrolü bekliyor"} tone="amber" onClick={()=>edit({kind:"result",match:m})}/>)}</div><LinkOut href={auditLink}>Arşiv denetimini aç</LinkOut></section></div>
    <CouponTimeline items={items}/>
    <section className="panel"><PanelTitle title="Sanal kupon kayıtları" description="Denetimden gelen arşiv ile paneldeki yeni kayıtlar"/>
      <div className="filterbar"><select aria-label="Sanal kupon durumu" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Tüm kupon durumları</option>{Object.entries(couponLabels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>
      <div className="scroll-table"><table><thead><tr><th>Kupon</th><th>Tarih</th><th>Kayıtlı oran</th><th>Sanal sonuç</th><th>Not</th><th><span className="sr-only">İşlem</span></th></tr></thead><tbody>{items.filter(x=>!filter||x.status===filter).map(x=><tr key={x.id}><td><strong>{x.name}</strong></td><td>{niceDate(x.date)}</td><td>{x.odds?trNumber(x.odds,2):"—"}</td><td><Badge kind={x.status}>{couponLabels[x.status]}</Badge></td><td>{x.note||"—"}</td><td><button className="icon-button" aria-label={x.name+" kuponunu düzenle"} onClick={()=>edit({kind:"coupon",coupon:x})}><Pencil size={16}/></button></td></tr>)}</tbody></table></div>{!items.some(x=>!filter||x.status===filter)&&<Empty title="Bu durumda kupon yok" description="Başka bir durum seçerek kayıtları görebilirsin."/>}
    </section>
    <MatchTable title="Arşivdeki maç ve seçimler" description="Seçim bazlı skor, güven göstergesi ve hata notları" rows={archive} edit={edit}/>
  </>;
}
function CouponTimeline({items}:{items:Coupon[]}) {
  const dates=[...new Set(items.map(x=>x.date))].sort((a,b)=>b.localeCompare(a));
  const [limit,setLimit]=useState(7);
  return <section className="panel"><PanelTitle title="Tarihe göre sanal kupon sonuçları" description="Her çubuk o tarihte kaydedilen kuponları durumlarına göre gösterir." action={<select aria-label="Gösterilecek kayıt günü" value={limit} onChange={e=>setLimit(+e.target.value)}><option value={7}>Son 7 kayıt günü</option><option value={30}>Son 30 kayıt günü</option></select>}/>
    <div className="chart-legend"><span><i className="dot mint"/> İsabet</span><span><i className="dot blush"/> İsabetsiz</span><span><i className="dot light"/> Bekliyor / belirsiz</span></div>
    {dates.slice(0,limit).map(day=>{
      const daily=items.filter(x=>x.date===day);
      const counts=[daily.filter(x=>x.status==="won").length,daily.filter(x=>x.status==="lost").length,daily.filter(x=>x.status!=="won"&&x.status!=="lost").length];
      return <div className="coupon-day" key={day}><span>{niceDate(day)}</span><div className="stacked" role="img" aria-label={counts.join(" / ")+" isabet, isabetsiz, bekliyor"}>{counts.map((count,i)=><i key={i} title={count+" kupon"} style={{width:count/daily.length*100+"%",background:["#47b698","#e99bb0","#b5a8ff"][i]}}/>)}</div><span>{daily.length} kupon</span></div>;
    })}
  </section>;
}

function Tasks({workspace,edit}:{workspace:Workspace;edit:(e:Editor)=>void}) {
  const [filter,setFilter]=useState("");
  const items=taskList.map(t=>({...t,...workspace.tasks[t.id],status:t.status==="done"?"done":workspace.tasks[t.id]?.status??t.status}));
  return <section className="panel"><PanelTitle title="Uygulama sırası" description="Görev durumu ve doğrulama kanıtı düzenlenebilir." action={<ListChecks className="muted" size={21}/>}/>
    <div className="filterbar"><select aria-label="Görev durumu filtresi" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Tüm görev durumları</option>{Object.entries(taskLabels).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>
    <div className="task-list">{items.filter(t=>!filter||t.status===filter).map(t=><article key={t.id}><span className="task-icon">{t.status==="done"?<CircleCheck size={19}/>:t.status==="blocked"?<LockKeyhole size={19}/>:<FlaskConical size={19}/>}</span><div><small>{t.group}</small><h3>{t.title}</h3><p>{t.detail}</p>{t.evidence&&<p><strong>Kanıt / not</strong> {t.evidence}</p>}{(t.id==="historical"||t.id==="zeros")&&<div className="inline-links">{historicalScoreSources.map(source=><LinkOut key={source.season} href={source.url}>Football-Data {source.season.slice(0,2)}/{source.season.slice(2)}</LinkOut>)}</div>}</div><Badge kind={t.status}>{taskLabels[t.status]}</Badge><button className="icon-button" aria-label={t.title+" durumunu düzenle"} onClick={()=>edit({kind:"task",id:t.id})}><Pencil size={16}/></button></article>)}</div>
    {!items.some(t=>!filter||t.status===filter)&&<Empty title="Bu durumda görev yok" description="Filtreyi değiştirerek açık görevleri incele."/>}
  </section>;
}
