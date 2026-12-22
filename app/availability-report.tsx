"use client";
import {useState} from "react";
import data from "./data/availability-replay.json";
const number=(n:number)=>n.toLocaleString("tr-TR");
const percent=(v:number)=>"%"+(100*v).toFixed(2).replace(".",",");
const methods=["Ana model","Sakatlık","Ceza","Sakatlık ve ceza","En az 450 dakika oynayan eksikler"];
export function AvailabilityReport(){
 const [year,choose]=useState("");
 const [loss,select]=useState<"b"|"ll">("b");
 const rows=Object.entries(data).filter(([k])=>!year||k===year).map(([,r])=>r);
 const total=(k:Exclude<keyof typeof rows[number],"methods">)=>rows.reduce((s,r)=>s+r[k],0);
 const n=total("tested");
 const mean=(i:number,k:"b"|"ll"|"hit")=>rows.reduce((s,r)=>s+r.methods[i][k],0)/n;
 return <div>
  <div className="replay-filters">
   <label>Premier League sezonu<select value={year} onChange={e=>choose(e.target.value)}>
    <option value="">Tüm sezonlar</option>{Object.keys(data).reverse().map(y=><option key={y} value={y}>{y}/{String(+y+1).slice(-2)}</option>)}
   </select></label>
   <label>Hata ölçüsü<select value={loss} onChange={e=>select(e.target.value==="ll"?"ll":"b")}><option value="b">Brier</option><option value="ll">Logaritmik kayıp</option></select></label>
  </div>
  <p aria-live="polite"><strong>{number(n)} maç</strong> · {number(total("injury"))} maçta sakatlık, {number(total("suspension"))} maçta ceza kaydı var. İki grup kesişebilir.</p>
  <table><thead><tr><th>Maç sonucu</th><th>Hata</th><th>İsabet</th></tr></thead>
   <tbody>{methods.map((label,i)=><tr key={label}><th scope="row">{label}</th><td>{mean(i,loss).toFixed(5).replace(".",",")}</td><td>{percent(mean(i,"hit"))}</td></tr>)}</tbody>
  </table>
  <p>Hata küçüldükçe olasılıklar sonuçlara daha iyi uyar. İsabet, en yüksek olasılık verilen sonucun doğru çıktığı maçların payıdır. Bu deney kupon hesabını değiştirmez.</p>
  <details><summary>Veri seçimi ve sınırlar</summary>
   <p>{number(total("fixtures"))} maçtan {total("stale")} tanesinde uygun tarihli kayıt, {total("unavailable")} tanesinde ana tahmin yoktu. Skoru eşleşmeyen maç sayısı {total("missing")}.</p>
   <p>{total("used")} farklı arşiv kaydı kullanıldı. Her maç için başlama saatinden 1 saat ile 7 gün önceki en yeni FPL kaydı seçildi. Sakatlık ve ceza işaretleri haber tarihiyle kontrol edildi. Belirsiz oyuncular hesaba katılmadı.</p>
   <p>Eksik başına takımın gol beklentisi %1,5 azaldı ve rakibinki %1,5 arttı. Takım başına sınır %6. Son satır yalnızca o tarihe kadar sezonda en az 450 dakika oynayanları sayar.</p>
   <p>FPL durumu resmî kadro teyidi sağlamaz. Arşiv tarihi yayının kesin saatini kanıtlamaz. Bu maçlar diğer skor testleriyle kesişir.</p>
   <a href="https://github.com/vaastav/Fantasy-Premier-League" target="_blank" rel="noreferrer">Fantasy Premier League veri arşivi ↗</a>
  </details>
 </div>;
}
