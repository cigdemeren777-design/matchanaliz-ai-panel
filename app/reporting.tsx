"use client";

import { BarChart3, ChevronRight, CircleHelp, ExternalLink, FileSearch } from "lucide-react";
import { useState } from "react";
import { Match, exploreLink, historicalMetrics, historicalScoreChecks, historicalScorelessCount, historicalScoreSources, historicalTarget, historicalVerified, historyLink, models, pct, picks, scored, statistics, trNumber } from "./data/records";

export function LinkOut({href,children}:{href:string;children:React.ReactNode}) {
  return <a className="text-link" href={href} target="_blank" rel="noreferrer">{children}<ExternalLink size={13} aria-hidden="true"/></a>;
}
export function Empty({title,description}:{title:string;description:string}) {
  return <div className="empty"><span className="empty-icon"><FileSearch size={21}/></span><strong>{title}</strong><span>{description}</span></div>;
}
export function PanelTitle({title,description,action}:{title:string;description?:string;action?:React.ReactNode}) {
  return <div className="panel-heading"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{action}</div>;
}
export function MetricLegend() {
  return <details className="definition"><summary><CircleHelp size={16}/> Metrikler nasıl okunur?</summary><div><p><strong>Brier</strong> tahmin olasılıkları ile gerçekleşen 1X2 sonucu arasındaki karesel fark. Panel üç sınıfın farklarını toplar. 0 en iyi değerdir.</p><p><strong>Log loss</strong> gerçekleşen sonuca çok düşük olasılık veren tahminleri daha çok cezalandırır. 0 en iyi değerdir.</p><p><strong>Kalibrasyon</strong> tahmin edilen yüzdeyle gözlenen sıklığı karşılaştırır. <strong>ECE</strong> bu farkın örneklem ağırlıklı özetidir. <strong>İsabet</strong> doğru seçimin değerlendirilen maçlara oranıdır.</p></div></details>;
}
const {poisson, baseline} = historicalMetrics;
const metricRows = [
  {name:"Brier skoru",a:poisson.brier,b:baseline.brier},
  {name:"Log loss",a:poisson.logLoss,b:baseline.logLoss},
  ...picks.map((label,index)=>({name:"Kalibrasyon ECE · "+label,a:poisson.ece[index],b:baseline.ece[index]})),
  {name:"İsabet oranı",a:poisson.hit,b:baseline.hit,percent:true},
];
export function HistoricalChart({expanded=false}:{expanded?:boolean}) {
  const rows=expanded?metricRows.slice(2,5):metricRows.slice(0,2);
  const max=expanded?.08:1.2;
  return <div className="metric-chart" aria-label={expanded?"Sınıf bazlı ECE karşılaştırması":"Brier ve log loss karşılaştırması"}>
    <div className="chart-grid" aria-hidden="true"><span/><span/><span/><span/><span/></div>
    {rows.map(row=><div className="metric-group" key={row.name}><span className="metric-name">{row.name}</span>
      {[row.a!,row.b!].map((v,i)=><div className="bar-row" key={i}><div className="bar-space"><span className={"bar model-"+i} style={{width:(v/max*100)+"%"}}/></div><strong>{trNumber(v,expanded?4:3)}</strong></div>)}</div>)}
    <div className="axis-row">{[0,1,2,3,4].map(i=><span key={i}>{trNumber(max*i/4,expanded?2:1)}</span>)}</div>
  </div>;
}
export function ReportLegend() {
  return <div className="chart-legend"><span><i className="dot purple"/> Poisson + L2</span><span><i className="dot light"/> Lig baz oranları</span></div>;
}
export function HistoryReport() {
  const [graph,setGraph]=useState(false);
  return <>
    <div className="view-grid">
      <section className="panel"><PanelTitle title="Arşiv koşusunun performansı" description="MarketLens v0.1.3 · Premier League · 23 Şubat 2025 – 24 Mayıs 2026"
        action={<div className="segmented"><button aria-pressed={!graph} onClick={()=>setGraph(false)}>Skorlar</button><button aria-pressed={graph} onClick={()=>setGraph(true)}>Kalibrasyon</button></div>}/>
        <ReportLegend/><HistoricalChart expanded={graph}/><p className="panel-note">Brier ve log loss arşivdeki 500 satırdan yeniden hesaplandı. ECE değerleri kaynak raporundan geliyor.</p>
      </section>
      <section className="panel"><PanelTitle title="Doğrulama durumu" description={historicalTarget+" maç satırı arşivdeki skor dosyalarıyla eşleştirildi"}/>
        <div className="state-callout"><div><strong>{historicalVerified}/{historicalTarget} skor ikinci kaynakla eşleşti</strong><p>Tarih, ev sahibi ve deplasman eşleştirilerek 90 dakika skoru kontrol edildi.</p></div></div>
        <div className="brief-list"><p><strong>{historicalScoreChecks} adet işaretlenen 0–0 kaydı</strong><small>Arşivde toplam {historicalScorelessCount} adet 0–0 var. İnceleme için işaretlenen kayıtların tümü ikinci kaynakta eşleşti.</small></p></div>
        <div className="inline-links"><LinkOut href={historyLink}>Test bildirimi</LinkOut>{historicalScoreSources.map(source=><LinkOut key={source.season} href={source.url}>Football-Data {source.season.slice(0,2)}/{source.season.slice(2)}</LinkOut>)}</div>
      </section>
    </div>
    <section className="panel"><PanelTitle title="Poisson ve karşılaştırma modelleri" description="1X2 · arşiv koşusunun 500 maçı · 0–0 inceleme kayıtları dahil"/>
      <div className="scroll-table"><table><thead><tr><th>Metrik</th><th>Poisson + L2</th><th>Lig baz oranları</th><th>Elo</th><th>Dixon–Coles</th></tr></thead>
      <tbody>{metricRows.map(r=><tr key={r.name}><td><strong>{r.name}</strong></td><td>{r.percent?pct(r.a):trNumber(r.a,5)}</td><td>{r.percent?pct(r.b):trNumber(r.b,5)}</td><td>Ölçülmedi</td><td>Ölçülmedi</td></tr>)}</tbody></table></div>
      <p className="panel-note">Deplasman kalibrasyonunda lig baz oranları daha düşük ECE verdi (0,0288 ve 0,0645). Brier ve log loss toplamında Poisson daha düşük değer verdi.</p>
    </section>
    <section className="panel compact-panel"><PanelTitle title="Ayrı keşif raporu · 760 maç" description="2023/24–2024/25 Premier League çalışması ayrı veri grubunda tutuluyor." action={<LinkOut href={exploreLink}>Raporu aç</LinkOut>}/>
      <div className="scroll-table"><table><thead><tr><th>Model</th><th>Brier</th><th>Log loss</th><th>İsabet</th></tr></thead><tbody><tr><td>Poisson</td><td>0,575497</td><td>0,969486</td><td>%53,68</td></tr><tr><td>Lig baz oranları</td><td>0,647546</td><td>1,069170</td><td>%43,42</td></tr></tbody></table></div>
    </section>
  </>;
}
const modelIdentity=(m:Match)=>[m.date,m.league,m.home,m.away].map(x=>x.trim().toLocaleLowerCase("tr-TR")).join("|");
export function LiveComparison({rows,includeReported=false,modelNames=models}:{rows:Match[];includeReported?:boolean;modelNames?:string[]}) {
  const [event,setEvent]=useState(0);
  const [mode,setMode]=useState<"calibration"|"trend">("calibration");
  const [league,setLeague]=useState("");
  const leagueOptions=[...new Set(rows.filter(row=>row.market==="1X2").map(row=>row.league))].sort((a,b)=>a.localeCompare(b,"tr"));
  const activeLeague=leagueOptions.includes(league)?league:"";
  const modelRows = rows.filter(row => row.market === "1X2"&&(!activeLeague||row.league===activeLeague));
  const unique = [...new Set([...modelNames,...modelRows.map(row => row.model)])];
  const byModel=unique.map(model=>{
    const own=modelRows.filter(m=>m.model===model);
    const counts=new Map<string,number>();
    for (const match of own) {
      const key=modelIdentity(match);
      counts.set(key,(counts.get(key)??0)+1);
    }
    const eligible=own.filter(m=>counts.get(modelIdentity(m))===1 && scored(m,includeReported));
    return {model,own,eligible};
  });
  const active=byModel.filter(x=>x.eligible.length);
  const sets=active.map(x=>new Set(x.eligible.map(modelIdentity)));
  const common=active.length>1?new Set([...sets[0]].filter(id=>sets.every(s=>s.has(id)))):null;
  const sharedIds=common?.size?common:null;
  const usable=byModel.map(x=>({...x,data:sharedIds?x.eligible.filter(m=>sharedIds.has(modelIdentity(m))):x.eligible}));
  const [selected,setSelected]=useState(modelNames[0]);
  const series=usable.find(x=>x.model===selected&&x.data.length)??usable.find(x=>x.data.length);
  const stat=series?statistics(series.data,event,includeReported):null;
  return <section className="panel"><PanelTitle title="Maç kayıtlarından hesaplanan performans" description={includeReported?"Ön inceleme · bildirilen ve doğrulanan 1X2 skorları":"Yalnızca panelde doğrulanmış, ölçüme uygun 1X2 kayıtları"} action={<BarChart3 size={21} className="muted"/>}/>
    <label className="analysis-field">Performansın organizasyon kapsamı<select value={activeLeague} onChange={event=>setLeague(event.target.value)}><option value="">Tüm organizasyonlar</option>{leagueOptions.map(name=><option key={name} value={name}>{name}</option>)}</select></label>
    <div className="scroll-table"><table><thead><tr><th>Model</th><th>Kayıt</th><th>Ölçülen</th><th>Brier</th><th>Log loss</th><th>İsabet</th><th>Kalibrasyon</th></tr></thead>
      <tbody>{usable.map(x=>{const s=statistics(x.data,event,includeReported);return <tr key={x.model}><td><strong>{x.model}</strong></td><td>{x.own.length}</td><td>{s?.n??0}</td><td>{s?trNumber(s.brier,4):"Eksik"}</td><td>{s?trNumber(s.logLoss,4):"Eksik"}</td><td>{s?pct(s.hit):"Eksik"}</td><td>{!s?"Eksik":s.n<20?"Küçük örneklem":"Dilimler mevcut"}</td></tr>;})}</tbody></table></div>
    <p className="panel-note">{sharedIds?sharedIds.size+" ortak maç karşılaştırılıyor.":active.length>1?"Ortak ölçülebilir maç yok. Model değerleri farklı örneklemlerden geliyor.":"Kıyas için aynı maçlara ait ölçülebilir alternatif model tahminleri gerekli."} Aynı modele ait yinelenen maçlar dışarıda tutulur.</p>
    {series&&stat?<div className="chart-subpanel"><div className="filterbar chart-controls"><div className="segmented"><button aria-pressed={mode==="calibration"} onClick={()=>setMode("calibration")}>Kalibrasyon</button><button aria-pressed={mode==="trend"} onClick={()=>setMode("trend")}>Zaman içinde</button></div>
      <select aria-label="Grafik modeli" value={series.model} onChange={e=>setSelected(e.target.value)}>{usable.filter(x=>x.data.length).map(x=><option key={x.model}>{x.model}</option>)}</select>
      {mode==="calibration"&&<select aria-label="Kalibrasyon sınıfı" value={event} onChange={e=>setEvent(+e.target.value)}>{picks.map((x,i)=><option value={i} key={x}>{x} sınıfı</option>)}</select>}</div>
      {mode==="calibration"?<CalibrationChart bins={stat.calibration}/>:<TrendChart rows={series.data} includeReported={includeReported}/>}
    </div>:<Empty title="Grafik için sonuç bekleniyor" description="Skor ve iki bağımsız sonuç kaynağı girildiğinde uygun kayıtlar burada ölçülür."/>}
  </section>;
}

export function CalibrationChart({bins}:{bins:NonNullable<ReturnType<typeof statistics>>["calibration"]}) {
  return <div className="calibration"><svg viewBox="0 0 345 225" role="img" aria-label="Tahmin olasılığına karşı gözlenen sıklık grafiği">
    {[0,.25,.5,.75,1].map(x=><g key={x}><path className="svg-grid" d={"M49 "+(182-144*x)+" H313 M"+(49+264*x)+" 38 V182"}/><text x="41" y={186-144*x} textAnchor="end">{x*100}%</text><text x={49+264*x} y="200" textAnchor="middle">{x*100}%</text></g>)}
    <path d="M49 182 L313 38" stroke="#8892a8" strokeDasharray="5 5" fill="none"/><text x="180" y="221" textAnchor="middle">Tahmin olasılığı</text><text x="49" y="22">Gözlenen sıklık</text>
    {bins.filter(x=>x.n).map(b=><circle key={b.bin} cx={49+264*b.p!} cy={182-144*b.observed!} r="5" fill="#6356ef"><title>{pct(b.p)} tahmin / {pct(b.observed)} gözlenen / {b.n} maç</title></circle>)}
  </svg><div className="scroll-table"><table><thead><tr><th>Dilim</th><th>N</th><th>Tahmin</th><th>Gözlenen</th></tr></thead><tbody>{bins.map(x=><tr key={x.bin}><td>%{x.bin*20}–{x.bin*20+20}</td><td>{x.n}</td><td>{pct(x.p)}</td><td>{pct(x.observed)}</td></tr>)}</tbody></table></div></div>;
}

function TrendChart({rows,includeReported}:{rows:Match[];includeReported:boolean}) {
  const groups = new Map<string,Match[]>();
  for (const match of [...rows].sort((a,b)=>a.date.localeCompare(b.date))) {
    const group = groups.get(match.date) ?? [];
    group.push(match);
    groups.set(match.date,group);
  }
  const accumulated:Match[]=[];
  const values=Array.from(groups,([day,group])=>{accumulated.push(...group);return {day,...statistics(accumulated,0,includeReported)!};});
  const [metric,setMetric]=useState<"brier"|"logLoss"|"hit">("brier");
  const start=Date.parse(values[0].day);
  const duration=Math.max(1,Date.parse(values.at(-1)!.day)-start);
  const x=(day:string)=>55+(Date.parse(day)-start)/duration*410;
  const hi=metric==="hit"?1:Math.max(metric==="brier"?1:1.2,...values.map(x=>x[metric]));
  return <div className="trend"><div className="segmented">{(["brier","logLoss","hit"] as const).map((x,i)=><button key={x} aria-pressed={metric===x} onClick={()=>setMetric(x)}>{["Brier","Log loss","İsabet"][i]}</button>)}</div>
    <svg viewBox="0 0 500 190" role="img" aria-label="Maç tarihine göre birikimli performans">
      {[0,.5,1].map(i=><g key={i}><path className="svg-grid" d={"M55 "+(145-i*105)+" H465"}/><text x="45" y={149-i*105} textAnchor="end">{metric==="hit"?pct(i):trNumber(i*hi,2)}</text></g>)}
      <polyline fill="none" stroke="#6356ef" strokeWidth="2.5" points={values.map(v=>[x(v.day),145-v[metric]/hi*105].join(",")).join(" ")}/>
      {values.map(v=><circle key={v.day} cx={x(v.day)} cy={145-v[metric]/hi*105} r="3.4" fill="#6356ef"><title>{v.day} · {metric==="hit"?pct(v[metric]):trNumber(v[metric],3)} · {v.n} maç</title></circle>)}
      <text x="55" y="170">{values[0].day}</text>{values.length>1&&<text x="465" y="170" textAnchor="end">{values[values.length-1].day}</text>}
    </svg><p className="panel-note">Her nokta o güne kadar ölçülen maçları içerir. Son değer {metric==="hit"?pct(values.at(-1)![metric]):trNumber(values.at(-1)![metric],4)}.</p></div>;
}

export function ViewAll({label,onClick}:{label:string;onClick:()=>void}) {return <button className="link-button" onClick={onClick}>{label}<ChevronRight size={16}/></button>;}
