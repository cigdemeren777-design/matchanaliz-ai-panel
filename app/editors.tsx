"use client";

import { LockKeyhole, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  Cohort, Coupon, Match, Result, Workspace, cohorts, couponLabels, models, pct, picks, probabilities,
  probability, resultLabels, resultSchema, scoreClass, taskLabels, taskList, workspaceSchema,
} from "./data/records";
import { LinkOut } from "./reporting";
import { ImagePrediction } from "./analysis/image-prediction";

export type Editor =
  | {kind:"match";cohort:Cohort;match?:Match;round?:number;fixture?:Match}
  | {kind:"result";match:Match}
  | {kind:"coupon";coupon?:Coupon}
  | {kind:"round";round:number}
  | {kind:"task";id:string};

type Save = (edit:(prior:Workspace)=>Workspace)=>Promise<void>;
export const blankResult:Result={status:"pending",score:"",source1:"",source2:"",reason:"",hit:null};

const t=(data:FormData,key:string)=>String(data.get(key)??"").trim();
const number=(v:string)=>Number(v.replace(",","."));
function localDay() { return new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Istanbul"}); }

export function EditorDialog({editor,close,save,workspace,canSave,addModel}:{editor:Editor;addModel:(m:Match)=>void;close:()=>void;save:Save;workspace:Workspace;canSave:boolean}) {
  const ref=useRef<HTMLDialogElement>(null);
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [market,setMarket]=useState(editor.kind==="match"?editor.match?.market??"1X2":"1X2");
  const [resultStatus,setResultStatus]=useState<Result["status"]>(editor.kind==="result"?editor.match.result?.status??"pending":"pending");
  const [cohort,setCohort]=useState<Cohort>(editor.kind==="match"?editor.cohort:"history");
  useEffect(()=>{ref.current?.showModal();},[]);
  const title=editor.kind==="match"?(editor.match?"Tahmini düzenle":"Tahmin ekle"):editor.kind==="result"?"Maç kaydı":editor.kind==="coupon"?"Sanal kupon kaydı":editor.kind==="round"?editor.round+". tahmin turu":"Görev durumunu düzenle";

  async function submit(e:React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSave || saving) return;
    setError("");setSaving(true);
    const d=new FormData(e.currentTarget);
    try {
      let update:(p:Workspace)=>Workspace;
      if (editor.kind==="result") {
        const m=editor.match;
        const status=t(d,"status") as Result["status"];
        const choice=t(d,"hit");
        const score=t(d,"score");
        if (m.market==="1X2" && status==="verified" && scoreClass(score)<0) throw new Error("90 dakika skorunu 2-1 biçiminde gir.");
        const parsed=resultSchema.parse({status,score,checkedAt:new Date().toISOString(),source1:t(d,"source1"),source2:t(d,"source2"),reason:t(d,"reason"),hit:choice?choice==="yes":null});
        update=p=>({...p,results:{...p.results,[m.id]:parsed}});
      } else if (editor.kind==="match") {
        const prior=editor.match;
        const fixture=editor.fixture;
        const raw=[t(d,"p1"),t(d,"px"),t(d,"p2")];
        if (market==="1X2" && raw.some(Boolean) && !raw.every(Boolean)) throw new Error("Olasılık gireceksen üç kutuyu da doldur.");
        const prob=market==="1X2"&&raw.every(Boolean)?probabilities.parse(raw.map(x=>number(x)/100)):undefined;
        const confidence=t(d,"confidence")?number(t(d,"confidence"))/100:undefined;
        if (confidence!==undefined&&(!Number.isFinite(confidence)||confidence<0||confidence>1)) throw new Error("Güven yüzdesi 0 ile 100 arasında olmalı.");
        const id=prior?.id??"MAN-"+crypto.randomUUID();
        const pick=market==="1X2"?t(d,"pick"):t(d,"selection");
        if (prob&&prob[picks.indexOf(pick as typeof picks[number])]<Math.max(...prob)-.001) throw new Error("1X2 seçimi en yüksek olasılığa sahip sınıf olmalı.");
        const next:Workspace["matches"][string]={id,cohort,date:fixture?.date??t(d,"date"),league:fixture?.league??t(d,"league"),home:fixture?.home??t(d,"home"),away:fixture?.away??t(d,"away"),market,model:t(d,"model"),pick,prob,confidence,fixtureId:fixture?.id,
          source:t(d,"source"),sourceUrl:t(d,"sourceUrl"),round:cohort==="rounds"?number(t(d,"round")):undefined,predictedAt:prior?.predictedAt??new Date().toISOString()};
        update=p=>{
          const result={...p.results};
          if (prior && ["home","away","league","date","cohort","market","pick"].some(k=>prior[k as keyof Match]!==next[k as keyof typeof next])) delete result[id];
          return {...p,matches:{...p.matches,[id]:next},results:result};
        };
      } else if(editor.kind==="coupon") {
        const id=editor.coupon?.id??"K-"+crypto.randomUUID();
        const entry:Coupon={id,date:t(d,"date"),name:t(d,"name"),odds:t(d,"odds")?number(t(d,"odds")):null,status:t(d,"status") as Coupon["status"],note:t(d,"note")};
        update=p=>({...p,coupons:{...p.coupons,[id]:entry}});
      } else if(editor.kind==="round") {
        const key=String(editor.round);
        update=p=>({...p,rounds:{...p.rounds,[key]:{date:t(d,"date"),url:t(d,"url"),note:t(d,"note")}}});
      } else {
        const id=editor.id;
        update=p=>({...p,tasks:{...p.tasks,[id]:{status:t(d,"status") as keyof typeof taskLabels,evidence:t(d,"evidence")}}});
      }
      await save(p=>workspaceSchema.parse(update(p)));
      close();
    } catch (e) {
      const parsed=e as {issues?:Array<{message:string}>;message?:string};
      setError(parsed.issues?.[0]?.message??parsed.message??"Değişiklik kaydedilemedi.");
    } finally {setSaving(false);}
  }
  return <dialog ref={ref} className="editor" onCancel={e=>{e.preventDefault();if(!saving)close();}} aria-labelledby="editor-title">
    <form onSubmit={submit}><div className="editor-heading"><h2 id="editor-title">{title}</h2><button type="button" className="icon-button" onClick={close} disabled={saving} aria-label="Kapat"><X size={21}/></button></div>
      <div className="editor-body">
        {editor.kind==="match"&&!editor.match&&!editor.fixture&&<ImagePrediction/>}
        {!canSave&&<p className="notice">Kayıtlar yüklenince düzenleme açılır. Gerekirse Sites bağlantısında ChatGPT hesabınla giriş yap.</p>}
        {editor.kind==="result"&&(()=>{
          const m=editor.match; const r=m.result??blankResult;
          return <>
            <div className="match-intro"><span>{m.id} · {cohorts[m.cohort]}</span><strong>{m.home} – {m.away}</strong><p>{m.league} · {m.date}{m.time?" · "+m.time+" (kaynak saati)":""}</p><p><b>{m.model}</b> · {m.pick} · Güven göstergesi {pct(probability(m))}</p>
              {m.locked&&<p className="locked"><LockKeyhole size={15}/> İlk tahmin kilitli. Skor ve kaynakları ayrı kaydedebilirsin.</p>}
              {m.locked&&m.id.startsWith("TEST-")&&m.date>localDay()&&<button type="button" className="link-button" onClick={()=>addModel(m)}>Karşılaştırma modeli ekle</button>}
              {m.fixtureId&&<p>Ortak sonuç {m.fixtureId} kaydından alınır. Skoru o kayıttan düzenleyebilirsin.</p>}
              {m.predictedAt&&<p>İlk kayıt {new Date(m.predictedAt).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})} TSİ</p>}
              {m.prob&&<div className="prob-chips">{m.prob.map((p,i)=><span key={i}>{picks[i]} <b>{pct(p)}</b></span>)}</div>}
              {m.extra&&<p>En olası skor {m.extra.score} · 2,5 Üst {pct(m.extra.over)} · KG Var {pct(m.extra.btts)} · 5+ gol {pct(m.extra.five)} · Gol beklentisi {m.extra.lh} / {m.extra.la}</p>}
              {m.sourceUrl&&<LinkOut href={m.sourceUrl}>{m.source||"Tahmin kaynağı"}</LinkOut>}
              {r.checkedAt&&<p>Sonuç kontrol zamanı {new Date(r.checkedAt).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"})} TSİ</p>}
              <div className="inline-links">{r.source1&&<LinkOut href={r.source1}>Sonuç kaynağı 1</LinkOut>}{r.source2&&<LinkOut href={r.source2}>Sonuç kaynağı 2</LinkOut>}</div>
              {workspace.matches[m.id]&&<p className="panel-note">Tahmin alanları Maç kayıtları tablosundaki kalem simgesiyle düzenlenebilir.</p>}
            </div>
            <div className="fields"><label>Doğrulama durumu<select name="status" value={resultStatus} onChange={e=>setResultStatus(e.target.value as Result["status"])}>{Object.entries(resultLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
            <label>Gerçekleşen skor<input name="score" placeholder="Ör. 2-1" defaultValue={r.score} maxLength={160} required={resultStatus==="verified"}/></label></div>
            {m.market!=="1X2"&&<label>Seçim gerçekleşti mi?<select name="hit" defaultValue={r.hit==null?"":r.hit?"yes":"no"}><option value="">Belirsiz / bekliyor</option><option value="yes">Evet</option><option value="no">Hayır</option></select></label>}
            <div className="fields"><label>Sonuç kaynağı 1<input type="url" name="source1" defaultValue={r.source1} placeholder="https://…" required={resultStatus==="verified"}/></label>
            <label>Sonuç kaynağı 2<input type="url" name="source2" defaultValue={r.source2} placeholder="https://…" required={resultStatus==="verified"}/></label></div>
            <p className="panel-note">Bu formdaki skor ve kaynak bağlantıları elle kaydedilir; kaydetme işlemi bağlantı içeriklerini otomatik olarak doğrulamaz.</p>
            <label>Doğrulama / sonuç notu<textarea name="reason" defaultValue={r.reason} placeholder="Ör. Tarih ve skor iki kaynakta eşleşti" maxLength={1200}/></label>
          </>;
        })()}
        {editor.kind==="match"&&(()=>{
          const m=editor.match;
          const fixture=editor.fixture;
          return <>
            {fixture&&<div className="match-intro"><strong>{fixture.home} – {fixture.away}</strong><p>{fixture.id} · {fixture.date}</p><p>Tahmin kaydedildiğinde kilitlenir. Model aynı maçın doğrulanmış skoruyla ölçülür.</p></div>}
            {!fixture&&cohort==="forward"&&<p className="notice">Serbest kayıtlar izleme içindir. Ölçülebilir bir model kıyası eklemek için kilitli maçın ayrıntısındaki karşılaştırma düğmesini kullan.</p>}
            {m?.result&&<p className="notice">Maç kimliği, test grubu, pazar veya seçim değişirse mevcut sonuç bağlantısı kaldırılır.</p>}
            {!fixture&&<div className="fields"><label>Test grubu<select name="cohort" value={cohort} onChange={e=>setCohort(e.target.value as Cohort)}>{Object.entries(cohorts).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Maç tarihi<input type="date" name="date" required defaultValue={m?.date??localDay()}/></label></div>}
            {cohort==="rounds"&&<label>Tur<select name="round" defaultValue={m?.round??editor.round??1}>{Array.from({length:15},(_,i)=><option key={i} value={i+1}>{i+1}. tur</option>)}</select></label>}
            {!fixture&&<div className="fields"><label>Ev sahibi<input name="home" required maxLength={160} defaultValue={m?.home}/></label><label>Deplasman<input name="away" required maxLength={160} defaultValue={m?.away}/></label></div>}
            <div className="fields">{!fixture&&<label>Lig<input name="league" required maxLength={160} defaultValue={m?.league}/></label>}<label>Model<input name="model" list="model-names" required maxLength={160} defaultValue={m?.model??(fixture?"Lig baz oranları":"Poisson")}/><datalist id="model-names">{models.map(x=><option key={x} value={x}/>)}</datalist></label></div>
            <div className="fields">{!fixture&&<label>Pazar<select value={market} onChange={e=>setMarket(e.target.value)}><option value="1X2">Maç sonucu (1X2)</option><option value="Arşiv seçimi">Diğer seçim</option></select></label>}
            {market==="1X2"?<label>Tahmin<select name="pick" defaultValue={m?.pick??"1"}>{picks.map(x=><option key={x}>{x}</option>)}</select></label>:<label>Tahmin<input name="selection" required maxLength={160} defaultValue={m?.pick}/></label>}</div>
            {market==="1X2"?<fieldset><legend>1X2 olasılıkları {fixture?"":"· isteğe bağlı"}</legend><div className="fields thirds">{["p1","px","p2"].map((p,i)=><label key={p}>{picks[i]} (%)<input name={p} inputMode="decimal" required={Boolean(fixture)} defaultValue={m?.prob?Number((m.prob[i]*100).toFixed(5)):""} placeholder={["50","25","25"][i]}/></label>)}</div></fieldset>:<label>Güven göstergesi (%)<input name="confidence" inputMode="decimal" defaultValue={m?.confidence==null?"":m.confidence*100}/></label>}
            <div className="fields"><label>Veri kaynağı adı<input name="source" maxLength={160} defaultValue={m?.source}/></label><label>Tahmin kaynağı bağlantısı<input name="sourceUrl" type="url" required={Boolean(fixture)} defaultValue={m?.sourceUrl} placeholder="https://…"/></label></div>
          </>;
        })()}
        {editor.kind==="coupon"&&<><p className="notice">Kayıt yalnızca sanal sonuç takibi içindir.</p><label>Kupon adı<input name="name" defaultValue={editor.coupon?.name} required maxLength={160}/></label><div className="fields"><label>Tarih<input name="date" type="date" defaultValue={editor.coupon?.date??localDay()} required/></label><label>Kayıtlı oran (isteğe bağlı)<input name="odds" inputMode="decimal" defaultValue={editor.coupon?.odds??""}/></label></div><label>Sanal durum<select name="status" defaultValue={editor.coupon?.status??"pending"}>{Object.entries(couponLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Not veya kaynak<textarea name="note" defaultValue={editor.coupon?.note} maxLength={1200}/></label></>}
        {editor.kind==="round"&&(()=>{const r=workspace.rounds[editor.round];return <><label>Tur tarihi<input name="date" type="date" defaultValue={r?.date}/></label><label>Maç öncesi kayıt bağlantısı<input name="url" type="url" defaultValue={r?.url} placeholder="https://…"/></label><label>Tur notu<textarea name="note" defaultValue={r?.note} maxLength={1200}/></label><p className="panel-note">Tur durumu kaynak bağlantısı ve turdaki maç sonuçları üzerinden hesaplanır.</p></>;})()}
        {editor.kind==="task"&&(()=>{const def=taskList.find(x=>x.id===editor.id)!;const item=workspace.tasks[editor.id];return <><div className="match-intro"><strong>{def.title}</strong><p>{def.detail}</p></div><label>Durum<select name="status" defaultValue={item?.status??def.status}>{Object.entries(taskLabels).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Kanıt / not<textarea name="evidence" defaultValue={item?.evidence} maxLength={800} placeholder="Tamamlandı seçersen doğrulama belgesini veya çıktıyı yaz."/></label></>;})()}
        {error&&<p className="notice error" role="alert">{error}</p>}
      </div><div className="editor-actions"><button type="button" className="button secondary" disabled={saving} onClick={close}>Kapat</button><button className="button primary" disabled={saving||!canSave||(editor.kind==="result"&&Boolean(editor.match.fixtureId))}>{saving?"Kaydediliyor…":"Kaydet"}</button></div>
    </form>
  </dialog>;
}
