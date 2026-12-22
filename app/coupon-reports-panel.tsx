"use client";

import {useRef,useState} from "react";
import {ArrowDownToLine,FileUp,LockKeyhole,Trash2} from "lucide-react";
import type {Workspace} from "./data/records";
import {marketLabel,mergeCouponReports,parseReportImport,reportAudit,type CouponReport} from "./data/coupon-reports";

const labels={won:"Kazandı · bildirildi",lost:"Kaybetti · bildirildi",pending:"Sonuç bekleniyor",void:"İade · bildirildi"};
const number=(x:string)=>x.replace(".",",");
const amount=(x:string)=>Number(x).toLocaleString("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2})+" TL";
function download(reports:CouponReport[]) {
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:"matchanaliz-coupon-reports",version:1,reports},null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="matchanaliz-ozel-kuponlar.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function CouponReportsPanel({reports={},canSave,save}:{reports?:Record<string,CouponReport>;canSave:boolean;save:(edit:(prior:Workspace)=>Workspace)=>Promise<void>}) {
  const [preview,setPreview]=useState<CouponReport[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const operation=useRef(0),input=useRef<HTMLInputElement>(null);
  async function importFile(file:File|undefined){
    if(!file)return;
    const sequence=++operation.current;setError("");setNotice("");setPreview([]);
    try{
      if(file.size>500_000)throw new Error("Kupon dosyası 500 KB sınırını aşıyor.");
      const parsed=parseReportImport(await file.text());
      if(sequence!==operation.current)return;
      const merged=mergeCouponReports(reports,parsed);
      const added=parsed.filter(report=>!Object.values(reports).some(prior=>prior.id===report.id));
      if(!merged.added){setNotice("Bu kuponlar zaten kayıtlı. Yeni kayıt eklenmedi.");return;}
      setPreview(added.filter(report=>merged.reports[report.id]));
    }catch(e){if(sequence===operation.current)setError(e instanceof Error?e.message:"Kupon dosyası okunamadı.");}
    finally{if(input.current)input.current.value="";}
  }
  async function persist(){
    setBusy(true);setError("");
    try{await save(prior=>({...prior,couponReports:mergeCouponReports(prior.couponReports??{},preview).reports}));setPreview([]);setNotice("Kupon geri bildirimi kişisel hesabına kaydedildi.");}
    catch(e){setError(e instanceof Error?e.message:"Kayıt yapılamadı.");}finally{setBusy(false);}
  }
  async function remove(id:string){
    setBusy(true);setError("");
    try{await save(prior=>{const next={...prior.couponReports};delete next[id];return {...prior,couponReports:next};});setNotice("Kişisel kupon kaydı kaldırıldı.");}
    catch(e){setError(e instanceof Error?e.message:"Kayıt kaldırılamadı.");}finally{setBusy(false);}
  }
  const stored=Object.values(reports).sort((a,b)=>b.reportedAt.localeCompare(a.reportedAt));
  return <section className="panel coupon-reports" aria-label="Gerçek kupon geri bildirimi">
    <div className="panel-heading"><div><h2>Gerçek kupon geri bildirimi</h2><p>Kazanan, kaybeden ve bekleyen kuponlarını ayrı bir kişisel kayıt olarak sakla.</p></div><LockKeyhole size={18} aria-label="Kişisel kayıt"/></div>
    <p className="panel-note">Bu kayıtlar modelin başarı oranına veya olasılık öğrenimine katılmaz. Ekran görüntüsü maç öncesinde kilitlenmiş model tahminini kanıtlamaz; yalnız kazanan kuponlarla yüzdeleri artırmak yanıltır.</p>
    <div className="report-actions">
      <button type="button" className="button secondary" disabled={busy} onClick={()=>input.current?.click()}><FileUp size={16}/>Kupon JSON dosyası seç</button>
      <input ref={input} type="file" accept=".json,application/json" className="sr-only" aria-label="Kupon geri bildirim dosyası" disabled={busy} onChange={e=>void importFile(e.target.files?.[0])}/>
      {stored.length>0&&<button type="button" className="button secondary" onClick={()=>download(stored)}><ArrowDownToLine size={15}/>Kayıtları indir</button>}
    </div>
    {!canSave&&<p className="panel-note">Kaydetmek için ChatGPT ile giriş yap. Dosyayı giriş yapmadan da inceleyebilirsin.</p>}
    {error&&<p role="alert" className="notice error">{error}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
    {preview.length>0&&<div className="report-preview"><h3>İçe aktarım önizlemesi · {preview.length} kupon</h3><p>Henüz kaydedilmedi. Seçim ve tutarları kontrol et.</p>
      {preview.map(report=><ReportCard key={report.id} report={report}/>)}
      <div className="report-actions"><button type="button" className="button primary" disabled={!canSave||busy} onClick={()=>void persist()}>{busy?"Kaydediliyor…":"Kişisel hesabıma kaydet"}</button><button type="button" className="button secondary" disabled={busy} onClick={()=>{operation.current++;setPreview([]);}}>Önizlemeyi kapat</button></div>
    </div>}
    {stored.length>0?<><p className="panel-note">{stored.length} bildirilen kupon · {stored.reduce((n,report)=>n+report.legs.length,0)} seçim. Sonuçlar bağımsız kaynakla doğrulanmış sayılmaz.</p>{stored.map(report=><ReportCard key={report.id} report={report} action={<button type="button" className="icon-button" aria-label={report.receiptTime+" kupon kaydını kaldır"} disabled={!canSave||busy} onClick={()=>void remove(report.id)}><Trash2 size={15}/></button>}/>)}</>:!preview.length&&<p className="panel-note">Henüz kişisel kupon geri bildirimi yok. İçe aktarılan kuponlar arşivdeki sanal kuponları değiştirmez.</p>}
  </section>;
}
function ReportCard({report,action}:{report:CouponReport;action?:React.ReactNode}){
  const audit=reportAudit(report);
  return <article className="report-card">
    <div className="report-card-heading"><div><h3>{report.legs.length} seçimli kupon · {labels[report.result]}</h3><small>Ekrandaki kupon zamanı: {report.receiptTime} · {report.source==="screenshot"?"Ekran görüntüsünden bildirildi":"Elle bildirildi"}</small></div>{action}</div>
    <ol className="reported-legs">{report.legs.map((leg,i)=>{
      const evidence=audit.evidence[i],conflict=audit.conflicts.includes(i);
      return <li key={i}><strong>{leg.home} – {leg.away}</strong><div>{marketLabel(leg.market)} · Oran {number(leg.odds)}</div><small>{labels[leg.reportedResult]}{leg.score?" · Skor "+leg.score.join("–"):""}{leg.halfScore?" · İlk yarı "+leg.halfScore.join("–"):""}</small><p className={conflict?"loss-text":"muted"}>{evidence.detail}{conflict?" Bildirilen sonuçla çelişiyor; kontrol et.":evidence.hit===null||!["won","lost"].includes(leg.reportedResult)?"":" · Bildirilen veriyle sonuç uyumlu."}</p></li>;
    })}</ol>
    <details className="report-finances"><summary>Oran ve tutar hesabı</summary>
      <dl><div><dt>Ekrandaki toplam oran</dt><dd>{report.displayedTotalOdds?number(report.displayedTotalOdds):"Bildirilmedi"}</dd></div><div><dt>Seçim oranlarının çarpımı</dt><dd>{number(audit.product)}</dd></div><div><dt>Kupon bedeli</dt><dd>{report.stake?amount(report.stake):"Bildirilmedi"}</dd></div><div><dt>Bildirilen ödeme</dt><dd>{report.payout?amount(report.payout):"Bildirilmedi"}</dd></div><div><dt>Bildirilen net sonuç</dt><dd>{audit.net?amount(audit.net):"Hesaplanamadı"}</dd></div>{audit.expectedPayout&&<div><dt>Oranlardan hesaplanan ödeme</dt><dd>{amount(audit.expectedPayout)}</dd></div>}{report.basePayout&&<div><dt>Ekrandaki önceki ödeme</dt><dd>{amount(report.basePayout)}</dd></div>}{report.bonusPayout&&<div><dt>Bildirilen ekstra ödeme</dt><dd>{amount(report.bonusPayout)}</dd></div>}</dl>
      <p className="panel-note">Oranların tam ondalık çarpımı kullanılır; ekrandaki iki basamaklı toplam yuvarlanmış olabilir. Hesap standart kombine kupon içindir; sağlayıcının özel ödeme kurallarını doğrulamaz.</p>
      {audit.displayedOddsMatch===false&&<p className="loss-text">Ekrandaki toplam oran seçim çarpımının iki basamaklı yuvarlamasıyla eşleşmiyor.</p>}
      {audit.payoutMatches!==null&&<p className={audit.payoutMatches?"success-text":"loss-text"}>{audit.payoutMatches?"Bildirilen ödeme, seçim oranları ve kupon bedeliyle aritmetik olarak uyumlu.":"Bildirilen ödeme standart çarpımla eşleşmiyor; promosyon/iade veya okuma farkını kontrol et."}</p>}
      {audit.bonusMatches===false&&<p className="loss-text">Önceki ödeme ve ekstra ödeme toplamı bildirilen ödemeyle eşleşmiyor.</p>}
    </details>
    {report.note&&<p className="panel-note">{report.note}</p>}
    <p className="panel-note">{report.origin==="user-reported-panel"?"Panelden oluşturulduğu kullanıcı tarafından bildirildi. ":""}Maç öncesi kilitli model kaydı ve olasılığı bu belgede yok; kalibrasyon ve otomatik model takibi dışında tutulur.</p>
  </article>;
}
