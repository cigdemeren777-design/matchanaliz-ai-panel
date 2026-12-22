"use client";
import {AvailabilityReport} from "./availability-report";
import {useState} from "react";
import data from "./data/extended-replay.json";
import {marketLabel} from "./analysis/score-markets";

const count=(n:number)=>n.toLocaleString("tr-TR");
const dec=(n:number)=>n.toFixed(5).replace(".",",");
const pct=(n:number)=>"%"+(100*n).toFixed(2).replace(".",",");
const seasons=Object.keys(data.leagues[0].seasons).sort().reverse();
const period=(s:string)=>"20"+s.slice(0,2)+"/"+s.slice(2)+(s==="2627"?" · kısmi":"");
type Batch={tested:number;valid:number;sums:number[][]};
export function ExtendedReplay(){
 const [code,setCode]=useState("");
 const [year,setYear]=useState("");
 const [squadYear,setSquadYear]=useState("");
 const [mode,setMode]=useState<"goals"|"squad"|"availability">("goals");
 const [loss,setLoss]=useState<"b"|"ll">("b");
 const goals=mode==="goals";
 const rows=data.leagues.filter(l=>!code||l.code===code).flatMap(l=>Object.entries(l.seasons)
   .filter(([s])=>!year||year===s).map(([,row]):Batch=>row));
 const n=rows.reduce((v,r)=>v+r.tested,0);
 const available=rows.reduce((v,r)=>v+r.valid,0);
 const years=Object.keys(data.squads.seasons).sort().reverse();
 const xi=Object.entries(data.squads.seasons).filter(([s])=>!squadYear||s===squadYear).map(([,row])=>row);
 const m=xi.reduce((v,r)=>v+r.tested,0);
 const average=(i:number,key:"b"|"ll"|"correct")=>xi.reduce((v,r)=>v+r[key][i],0)/m;
 const offset=loss==="b"?0:2;
 return <section className="panel extended-replay" aria-label="Geniş arşiv testi">
  <h2>Geniş arşiv testi</h2>
  <p>18 ligde {count(data.tested)} maç · İki ilk 11’i tam {count(data.squads.complete)} Premier League maçı</p>
  <details>
   <summary>Sonuçları karşılaştır</summary>
   <div className="replay-modes">
    <button type="button" aria-pressed={goals} onClick={()=>setMode("goals")}>11 seçim</button>
    <button type="button" aria-pressed={mode==="squad"} onClick={()=>setMode("squad")}>Kadro etkisi</button>
    <button type="button" aria-pressed={mode==="availability"} onClick={()=>setMode("availability")}>Sakatlık ve ceza</button>
   </div>
   {mode==="availability"?<AvailabilityReport/>:<>
   <div className="replay-filters">
    {goals&&<label>Lig<select value={code} onChange={e=>setCode(e.target.value)}><option value="">Tüm ligler</option>
     {data.leagues.map(l=><option key={l.code} value={l.code}>{l.name}</option>)}</select></label>}
    <label>Sezon<select value={goals?year:squadYear} onChange={e=>goals?setYear(e.target.value):setSquadYear(e.target.value)}>
     <option value="">Tüm sezonlar</option>{(goals?seasons:years).map(s=><option key={s} value={s}>{goals?period(s):s}</option>)}</select></label>
    <label>Hata ölçüsü<select value={loss} onChange={e=>setLoss(e.target.value==="b"?"b":"ll")}><option value="b">Brier</option><option value="ll">Logaritmik kayıp</option></select></label>
   </div>
   <p aria-live="polite"><strong>{count(goals?n:m)} maç</strong> · Hata küçüldükçe tahmin iyileşir. Küçük farklar tesadüfen oluşabilir.</p>
   {goals?<><table><thead><tr><th>Seçim</th><th>Ana</th><th>Deneysel</th></tr></thead>
    <tbody>{data.keys.map((id,i)=>{
     const mean=(j:number)=>rows.reduce((v,r)=>v+r.sums[i][j+offset],0)/n;
     const a=mean(0),b=mean(1);
     return <tr key={id}><th scope="row">{marketLabel(id)}</th><td>{dec(a)}</td><td>{dec(b)} {dec(a)===dec(b)?"≈":b<a?"↓":"↑"}</td></tr>;
    })}</tbody></table>
    <p>↓ Daha az hata · ↑ Daha fazla hata · ≈ Yuvarlandığında eşit</p>
    <p>Bu filtrede {count(available-n)} maçta tüm seçimler hesaplanamadı. 2015/16 başlangıç geçmişidir. Model her maçta önceki sezonu ve aynı sezonun önceki günlerini görür. Aynı günün sonuçları dışarıda tutulur.</p>
    <p>İlk yarı sonucunda %10 lig sıklığı, diğer pazarlarda takım formu ve ikili geçmiş denenir. Kadro etkisi bu tabloda yoktur. Daha önceki testlerle ortak maçlar vardır.</p>
    <a href="https://github.com/kzlmry/futbol-veri-aynasi/tree/d1381a335e42c8223cecae70898a18b47a630651/data/fd" target="_blank" rel="noreferrer">Skor arşivi ↗</a></>:
    <><table><thead><tr><th>Maç sonucu</th><th>Hata</th><th>İsabet</th></tr></thead>
    <tbody>{["Ana model","Önceki iki kadro","Gerçek 11 ile simülasyon"].map((label,i)=><tr key={label}><th scope="row">{label}</th><td>{dec(average(i,loss))}</td><td>{pct(average(i,"correct"))}</td></tr>)}</tbody></table>
    <p>İsabet, en yüksek olasılıklı maç sonucunun doğru çıkma payıdır. Bu üç sonuçlu testin hata değerlerini tek seçim tablosuyla karşılaştırma.</p>
    <p>Önceki iki lig maçının ilk 11 değişimi ile bugünkü kadronun bir önceki maça göre değişimi ayrı ayrı sınandı. Her değişiklikte takımın gol beklentisi %0,5 azaltıldı, rakibinki %0,5 artırıldı.</p>
    <p>Gerçek 11’in yayın zamanı bilinmiyor. Son satır maç öncesi başarı kanıtı değildir. Kadro değişimi sakatlık veya ceza olduğunu göstermez. Deneysel hesaplar kuponu değiştirmez.</p>
    <a href="https://github.com/TimHoare/Premier_League_Data" target="_blank" rel="noreferrer">Premier League kadro arşivi ↗</a></>}
   </>}
  </details>
 </section>;
}
