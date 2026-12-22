import scenarios from "./scenario-results.json";
import totals from "./totals-replay.json";
type Row={n:number;from:string;to:string;candidate:{hits:number;accuracy:number;brier:number;margin_mae:number;total_mae:number};baseline:{hits:number;accuracy:number;brier:number;margin_mae:number;total_mae:number}};
type Slice=Row&{label:string};
const whole=new Intl.NumberFormat("tr-TR");
const decimal=new Intl.NumberFormat("tr-TR",{minimumFractionDigits:2,maximumFractionDigits:2});
const probability=new Intl.NumberFormat("tr-TR",{style:"percent",maximumFractionDigits:1});
const date=(iso:string)=>iso.split("-").reverse().join(".");
export function NbaArchiveBacktest({report,eras}:{report:Row;eras:readonly Slice[]}) {
 return <details className="panel nba-method nba-archive">
  <summary>{whole.format(report.n)} maçlık NBA geçmiş testi</summary>
  <p>{date(report.from)} – {date(report.to)} · NBA normal sezonu; uzatmalar dahil. Bunlar geçmişe dönük yeniden üretilen tahminlerdir, maç öncesinde yayımlanmış kayıtlar değildir.</p>
  <p>Her test sezonu için model yalnızca önceki tamamlanmış sezonlarla yeniden eğitildi. Her maç için yalnızca daha önce oynanan maçlar kullanıldı. Yeni sezonlar aşağıda ayrı gösterilir.</p>
  <div className="scroll-table"><table className="nba-backtest-table" aria-label="NBA geçmiş test sonuçları">
   <thead><tr><th>Dönem</th><th>Maç</th><th>Kazanan isabeti</th><th>Eski yöntem</th><th>Fark hatası</th><th>Eski fark hatası</th></tr></thead>
   <tbody>{[{label:"Tüm arşiv",...report},...eras].map(row=><tr key={row.label}>
    <th scope="row">{row.label}</th><td>{whole.format(row.n)}</td>
    <td>{probability.format(row.candidate.accuracy)}</td><td>{probability.format(row.baseline.accuracy)}</td>
    <td>{decimal.format(row.candidate.margin_mae)}</td><td>{decimal.format(row.baseline.margin_mae)}</td>
   </tr>)}</tbody>
  </table></div>
  <p>Arşiv genelinde {whole.format(report.candidate.hits)} doğru tahmin, eski yöntemde {whole.format(report.baseline.hits)}. Brier: {report.candidate.brier.toLocaleString("tr-TR",{maximumFractionDigits:4})} ve {report.baseline.brier.toLocaleString("tr-TR",{maximumFractionDigits:4})}; düşük değer daha iyi.</p>
  <p>Beklenen toplamın ortalama hatası {decimal.format(report.candidate.total_mae)} sayı; testte toplam için iki yöntem de aynı tahmini kullanır. Yıllık yeniden eğitilen arşiv modeli, yayında kullanılan sabit katsayı testinden ayrıdır.</p>
  <p><strong>230,5 sayı alt/üst · Ayrı test</strong></p>
  <p>{date(totals.all.start)} – {date(totals.all.end)} (UTC) · {whole.format(totals.all.n)} farklı maçta {whole.format(totals.all.hits)} doğru ({probability.format(totals.all.hits/totals.all.n)}). Eski sezonlarda skorlar daha düşüktü. Her maçta alt seçmek de {probability.format(totals.all.under/totals.all.n)} isabet sağladı.</p>
  <p>2022–23 sezonundan itibaren aynı örneklemdeki {whole.format(totals.recent.n)} maçta isabet {probability.format(totals.recent.hits/totals.recent.n)}, her maçta alt seçilirse {probability.format(totals.recent.under/totals.recent.n)}. Bu geriye dönük testin bazı maçları model geliştirmede de kullanıldı.</p>
  <details className="nba-scenarios">
   <summary>Devre, galip ve fark isabetleri</summary>
   <p>Her maçta en yüksek olasılıklı tek sonuç sayıldı. Birleşik tahminde iki koşul da tutmalı. 2026–27 sütunu, {date(scenarios.end)} tarihine kadar ölçülen {scenarios.current.n} maçı kapsar. Bu maçlar son {whole.format(scenarios.recent.n)} maça dahildir.</p>
   <table>
    <thead><tr><th scope="col">Tahmin</th><th scope="col">Son {whole.format(scenarios.recent.n)}</th><th scope="col">2026–27</th></tr></thead>
    <tbody>{([["220.5","220,5 alt/üst"],["devre_sonuc","Devre ve galip"],["galip_toplam","Galip ve 220,5"],["galip_fark","Galip ve fark"]] as const).map(([key,label])=>
     <tr key={key}><th scope="row">{label}</th>{[scenarios.recent,scenarios.current].map(group=>
      <td key={group.n}>{probability.format(group[key]/group.n)}</td>)}</tr>
    )}</tbody>
   </table>
   <p>Geriye dönük testteki maçların bir kısmı yöntem seçiminde kullanıldı.</p>
  </details>
  <p className="nba-note"><a href="https://github.com/fivethirtyeight/data/tree/master/nba-elo" target="_blank" rel="noreferrer">FiveThirtyEight arşivi</a> · <a href="https://github.com/NocturneBear/NBA-Data-2010-2024" target="_blank" rel="noreferrer">2010–2024 NBA arşivi</a> · <a href="https://www.espn.com/nba/scoreboard" target="_blank" rel="noreferrer">ESPN NBA</a></p>
 </details>;
}
