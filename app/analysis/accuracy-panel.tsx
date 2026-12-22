"use client";
import {useEffect,useRef,useState} from "react";
import {accuracyTotals,dailyCalibration} from "./accuracy";
import type {AccuracyGroup,AccuracyObservation,AccuracyPage,AccuracyTotals} from "./accuracy";
import ProspectiveCountPanel from "./prospective-count-panel";

const groups:{id:AccuracyGroup;label:string}[]=[{id:"personal",label:"Kişisel kuponlar"},{id:"first500",label:"İlk 500 arşiv"},{id:"daily500",label:"Günlük 500 seri"}];

type ScanResult={at:number;coupons:AccuracyTotals;model:AccuracyTotals;byGroup:Record<AccuracyGroup,AccuracyTotals>;calibration:ReturnType<typeof dailyCalibration>;scanned:number;sourceFailures:number;guest:boolean};
const percentage=(rate:number|null)=>rate===null?'—':new Intl.NumberFormat('tr-TR',{style:'percent',maximumFractionDigits:1}).format(rate);
const score=new Intl.NumberFormat('tr-TR',{minimumFractionDigits:3,maximumFractionDigits:3});
export default function AccuracyPanel(){
 const [result,setResult]=useState<ScanResult|null>(null),[busy,setBusy]=useState(false),[scanned,setScanned]=useState(0),[error,setError]=useState('');
 const controller=useRef<AbortController|null>(null),sequence=useRef(0);
 useEffect(()=>()=>{sequence.current++;controller.current?.abort();},[]);
 async function scan(){
  controller.current?.abort();const abort=new AbortController();controller.current=abort;const token=++sequence.current;
  setBusy(true);setScanned(0);setError('');
  let next:AccuracyPage['next']={phase:'coupons',cursor:''},asOf:number|undefined,scope:string|undefined,guest=false,total=0,failures=0;
  const observations:AccuracyObservation[]=[],visited=new Set<string>();
  try{
   while(next){
    const step=next.phase+':'+next.cursor;if(visited.has(step))throw Error('Tarama ilerleyemedi. Yeniden dene.');visited.add(step);
    const response=await fetch('/api/prediction-accuracy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phase:next.phase,...(next.cursor?{cursor:next.cursor}:{}),...(asOf===undefined?{}:{asOf})}),signal:abort.signal,cache:'no-store'});
    const page=await response.json() as AccuracyPage&{error?:string};if(abort.signal.aborted||token!==sequence.current)return;
    if(response.status===401){
     if(scope!==undefined){setResult(null);throw Error('Oturum değişti. Yeniden tara.');}
     guest=true;scope='guest';next={phase:'model',cursor:'0'};continue;
    }
    if(!response.ok)throw Error(page.error??'Tarama tamamlanamadı. Tekrar dene.');
    const current=page as AccuracyPage;
    if(scope!==undefined&&scope!==current.accountScope){setResult(null);throw Error('Oturum değişti. Yeniden tara.');}
    scope=current.accountScope;guest=scope==='guest';asOf=current.asOf;
    if(!Array.isArray(current.observations)||!Number.isSafeInteger(current.scanned)||current.scanned<0)throw Error('Tarama yanıtı okunamadı.');
    observations.push(...current.observations);total+=current.scanned;failures+=current.sourceFailures;
    setScanned(total);next=current.next;
   }
   if(token===sequence.current&&!abort.signal.aborted)setResult({at:asOf!,coupons:accuracyTotals(observations.filter(r=>r.origin==='coupon')),model:accuracyTotals(observations.filter(r=>r.origin==='model')),byGroup:Object.fromEntries(groups.map(g=>[g.id,accuracyTotals(observations.filter(r=>r.origin==='model'&&r.group===g.id))])) as Record<AccuracyGroup,AccuracyTotals>,calibration:dailyCalibration(observations),scanned:total,sourceFailures:failures,guest});
  }catch(error){if(token===sequence.current&&!abort.signal.aborted)setError(error instanceof Error?error.message:'Tarama tamamlanamadı.');}
  finally{if(token===sequence.current)setBusy(false);}
 }
 return <section className="panel accuracy-panel">
  <div className="panel-heading"><div><h2>Kilitli tahminlerin geçmiş isabeti</h2><p>Bu yüzdeler sonuçlanmış seçimlerin geçmişte ne sıklıkta doğru çıktığını gösterir. Tek bir maçın veya yeni bir kuponun tutma ihtimali değildir.</p></div>
   <button className="button primary" type="button" disabled={busy} onClick={()=>void scan()}>{busy?'Taranıyor…':'Kilitli tahminleri tara'}</button></div>
  {busy&&<p role="status">{scanned} kayıt tarandı…</p>}
  {error&&<p role="alert">{error}{result&&' Önceki tamamlanmış tarama gösteriliyor.'}</p>}
  {!result&&!busy&&!error&&<p className="muted">Yüzdeleri görmek için taramayı başlat.</p>}
  {result&&<>
   <div className="accuracy-summary">
    {[{label:'Kuponların geçmiş isabeti',value:result.coupons,unit:'kupon'},{label:'Modelin geçmiş isabeti',value:result.model,unit:'tekil seçim'}].map(row=><div className="accuracy-metric" key={row.unit}>
     <h3>{row.label}</h3><strong className="accuracy-value">{percentage(row.value.rate)}</strong>
     <p>{row.value.correct} / {row.value.correct+row.value.incorrect} {row.unit} doğru.</p>
     <small>{row.value.pending} bekliyor · {row.value.unverified+row.value.unsupported+row.value.conflict} değerlendirilemedi</small>
    </div>)}
   </div>
   <table className="accuracy-breakdown">
    <caption>Kaynağa göre geçmiş tekil seçim isabeti</caption>
    <thead><tr><th scope="col">Kaynak</th><th scope="col">İsabet</th><th scope="col">Doğru</th><th scope="col">Bekliyor</th></tr></thead>
    <tbody>{groups.map(g=>{const t=result.byGroup[g.id];if(g.id==='personal'&&result.guest)return null;return <tr key={g.id}>
     <th scope="row">{g.label}</th><td>{percentage(t.rate)}</td><td>{t.correct} / {t.correct+t.incorrect}</td><td>{t.pending}</td>
    </tr>;})}</tbody>
   </table>
   <section aria-labelledby="accuracy-calibration">
    <h3 id="accuracy-calibration">Model olasılığı ve gerçekleşen isabet</h3>
    <p className="panel-note">Günlük arşivde final skoru iki kaynakla doğrulanmış kilitli seçimler.</p>
    <ul>{result.calibration.map(row=><li key={row.market}><strong>{row.label}</strong>
     {row.brier!==null&&row.logLoss!==null ? <> · Model {percentage(row.meanProbability)} · Gerçekleşen {percentage(row.hitRate)} ({row.hits}/{row.count})
       <br/><small>Brier {score.format(row.brier)} · Log-loss {score.format(row.logLoss)}</small></>
      : <> · Doğrulanmış seçim henüz yok.</>}
    </li>)}</ul>
   </section>
   {result.guest&&<p><a href="/signin-with-chatgpt?return_to=%2F%23accuracy" target="_top">Kendi kilitli kuponlarını da taramak için giriş yap.</a></p>}
   <p className="panel-note">Paneldeki kilitli kuponlar ve 1.000 maçlık arşiv taranır. Genel yüzde tekil seçimlere aittir; bekleyen ve doğrulanamayanlar yüzdeye katılmaz. Aynı seçim hem kuponda hem arşivde varsa kaynak tablosunda iki satırda, genel yüzdede bir kez sayılır.</p>
   {result.sourceFailures>0&&<p className="panel-note">Bazı sonuç kaynaklarına ulaşılamadı; alınamayan sonuçlar yanlış sayılmadı.</p>}
   <p className="panel-note">Son tarama: {new Date(result.at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'})} TSİ · {result.scanned} kayıt.</p>
  </>}
  <ProspectiveCountPanel/>
 </section>;
}
