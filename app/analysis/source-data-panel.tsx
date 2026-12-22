"use client";
import {useLayoutEffect,useRef,useState} from "react";
import type {Candidate} from "./fixtures";
import {formatKickoff,leagues} from "./fixtures";
import {espnLeagues} from "./match-insights";
import type {MatchInsights} from "./match-insights";
import type {CountHistory} from "./count-history";
import type {SourceDataOverview} from "./source-data-types";

export function SourceDataPanel({candidates}:{candidates:Candidate[]}){
 const [data,setData]=useState<SourceDataOverview|null>(null),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[messages,setMessages]=useState<string[]>([]);
 const controller=useRef<AbortController|null>(null),revision=useRef(0);
 const selected=[...new Map(candidates.filter(c=>!c.fixture.dateOnly&&!!espnLeagues[c.feed.league.slug]).map(c=>[JSON.stringify([c.feed.league.slug,c.fixture.home,c.fixture.away,c.fixture.kickoff]),c])).values()].slice(0,2);
 const key=JSON.stringify(selected.map(c=>[c.feed.league.slug,c.fixture.home,c.fixture.away,c.fixture.kickoff]));
 useLayoutEffect(()=>()=>{controller.current?.abort();},[key]);
 const [previousKey,setPreviousKey]=useState(key);
 if(previousKey!==key){setPreviousKey(key);setBusy(false);setMessages([]);}
 async function overview(){setLoading(true);try{const response=await fetch('/api/source-data',{cache:'no-store'});setData(response.ok?await response.json():{status:'unavailable',checkedAt:Date.now()});}catch{setData({status:'unavailable',checkedAt:Date.now()});}finally{setLoading(false);}}
 async function backfill(){
  controller.current?.abort();const abort=new AbortController();controller.current=abort;const token=++revision.current;
  setBusy(true);setMessages([]);const rows:string[]=[];
  try{
   for(const candidate of selected){
    const {fixture,feed}=candidate,q=new URLSearchParams({league:feed.league.slug,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,refresh:'1'});
    const label=fixture.home+' – '+fixture.away;
    for(const endpoint of ['match-count-history','match-insights']){
     const response=await fetch('/api/'+endpoint+'?'+q,{signal:abort.signal,cache:'no-store'});
     const body=await response.json() as CountHistory&MatchInsights;
     if(token!==revision.current||abort.signal.aborted)return;
     if(body.status!=='ready')rows.push(label+': '+(endpoint==='match-insights'?'Oyuncu':'Kart/korner')+' verisi alınamadı.');
     else if(endpoint==='match-insights')rows.push(label+': Oyuncu geçmişi '+(body.playerWindows?.map(w=>w.available+'/5').join(' · ')??'alınamadı')+'.');
     else rows.push(label+': Son maç listesi '+(body.recent?.map(w=>w.length+'/5').join(' · ')??'alınamadı')+'. Alanların doğrulanma kapsamı aşağıdaki tabloda.');
     if(body.sourceStorage?.persistenceFailures)rows.push('Depoya kaydetme işlemlerinin bir bölümü başarısız oldu.');
     if(body.sourceIssues?.length)rows.push('Kaynak isteklerinin bir bölümü başarısız; geçmişin tamamlandığı doğrulanmadı.');
     setMessages([...rows]);
    }
   }
   await overview();
  }catch{if(!abort.signal.aborted&&token===revision.current)setMessages([...rows,'Tarama tamamlanamadı. Alınamayan kayıtlar doldurulmadı.']);}
  finally{if(token===revision.current&&!abort.signal.aborted)setBusy(false);}
 }
 const name=(code:string)=>leagues.find(l=>espnLeagues[l.slug]===code)?.name??code;
 return <details className="panel analysis-scope" onToggle={event=>{if(event.currentTarget.open&&!data&&!loading)void overview();}}>
  <summary>Veri deposu ve geçmişi tamamlama</summary>
  <p>Analiz açıldığında sağlayıcıdan alınan yanıtlar saklanır. Maç kimliği, tarihi ve takımları doğrulanan tamamlanmış kayıtlar ayrıca ayrıştırılır. Eksik istatistik sıfır sayılmaz.</p>
  <div className="action-row"><button type="button" className="button secondary" disabled={busy||!selected.length} onClick={()=>void backfill()}>{busy?'Geçmiş taranıyor…':'Seçili maçların geçmişini tamamla'}</button>
   <button type="button" className="button secondary" disabled={loading||busy} onClick={()=>void overview()}>{loading?'Kontrol ediliyor…':'Depoyu kontrol et'}</button></div>
  {!selected.length&&<p>Tarama için yukarıdan bir maç seç.</p>}
  {!!messages.length&&<div role="status">{messages.map((message,index)=><p key={index}>{message}</p>)}</div>}
  {data?.status==='unavailable'&&<p role="status">Kalıcı veri deposu şu anda okunamadı. Kayıt sayısı doğrulanmadı.</p>}
  {data?.status==='ready'&&<>
   <p>{data.snapshots??0} kaynak yanıtı · {((data.bytes??0)/1048576).toFixed(1)} MB · {data.pendingRetries??0} bekleyen yeniden deneme. Kontrol {formatKickoff(new Date(data.checkedAt).toISOString())} TSİ.</p>
   {data.competitions?.length?<div className="scroll-table"><table className="goal-table"><thead><tr><th>Organizasyon</th><th>Maç</th><th>Kart</th><th>Korner</th><th>İY kart</th><th>İY korner</th><th>Oyuncu verili maç</th><th>Son kaynak gözlemi</th></tr></thead>
    <tbody>{data.competitions.map(row=><tr key={row.competition}><th>{name(row.competition)}</th><td>{row.matches}</td><td>{row.withCards}</td><td>{row.withCorners}</td><td>{row.withFirstHalfCards}</td><td>{row.withFirstHalfCorners}</td><td>{row.withPlayers}</td><td>{formatKickoff(new Date(row.lastObservedAt).toISOString())} TSİ</td></tr>)}</tbody></table></div>:<p>Henüz doğrulanmış tamamlanmış maç kaydı depoya yazılmadı. Depoyu kurmak, geçmişi doldurmak anlamına gelmez.</p>}
   <p>Sütunlar verisi bulunan maç sayısını gösterir; tahmin isabeti veya eksiksiz son beş maç garantisi değildir. Kaynak yanıtları en fazla 90 gün saklanır; bu alan kullanıcıların kilitli tahminlerini değiştirmez.</p>
  </>}
 </details>;
}
