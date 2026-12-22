import {formatPercent} from "../../lib/probability";
import bandTest from "../data/goal-rate-band-replay.json";
import rateTest from "../data/goal-rate-replay-summary.json";
import type {buildDailyAudit} from "./daily-audit";

type Audit = ReturnType<typeof buildDailyAudit>;
export type AuditRow = Audit["rows"][number];
export const auditLabels = {
  verified:"Sonuç doğrulandı", postponed:"Ertelendi", conflict:"Kaynaklar çelişkili",
  pending:"Bekliyor", unverified:"Doğrulanamadı", correct:"İsabetli", incorrect:"İsabetsiz", unsupported:"Değerlendirilemedi",
};

const decimal = (value: number | null, digits = 3) => value?.toLocaleString("tr-TR", {minimumFractionDigits: digits, maximumFractionDigits: digits}) ?? "—";
const pct = (value: number | null) => value === null ? "—" : formatPercent(value);

export function observedOutcome(row: AuditRow, market: string) {
  const outcome = row.evidence?.outcome;
  if (!outcome) return row.evidence?.record.note ?? auditLabels[row.status];
  if (market.startsWith("count:cornersFirstHalf:")) {
    return outcome.counts ? "İlk yarı toplam korner " +
      (Number(outcome.counts.home_corners_1h) + Number(outcome.counts.away_corners_1h)) : "İlk yarı korner verisi eksik";
  }
  if (market.startsWith("iy-")) {
    if (outcome.halfScore) return "Devre skoru " + outcome.halfScore.join("–");
    const status = row.selections.find(selection => selection.market === market)?.status;
    if (status === "correct" || status === "incorrect") return "90 dakika skoru " + outcome.score?.join("–") + " bu seçimi kesinleştiriyor";
    return "Devre skoru eksik";
  }
  return "90 dakika skoru " + outcome.score?.join("–");
}

export function DailyAuditPanel({audit, checkedAt, download}: {audit:Audit;checkedAt?:string;download:()=>void}) {
  const {matches, rows, selections, total, summaries, highConfidence, experiments, calibration, firstPick} = audit;
  const snapshot = checkedAt&&new Date(checkedAt).toLocaleString("tr-TR", {timeZone:"Europe/Istanbul", dateStyle:"medium", timeStyle:"short"});
  const examples = rows.flatMap(row => row.selections.filter(selection=>selection.status==="correct"||selection.status==="incorrect")
    .map(selection=>({row,selection}))).sort((a,b)=>b.selection.p-a.selection.p);
  const byStatus = (status:"correct"|"incorrect") => examples.filter(({selection})=>selection.status===status).slice(0,2);
  return <section className="panel">
    <div className="panel-heading"><div><h2>Günlük seri performans raporu</h2>{snapshot&&<p>Son kaynak doğrulaması {snapshot} TSİ</p>}</div>
      <button className="button secondary" type="button" onClick={download}>Sonuç raporunu CSV indir</button></div>
    <p><strong>{matches.verified} / {rows.length} maç</strong> iki kaynakla doğrulandı. {matches.pending} bekliyor · {matches.unverified} doğrulanamadı · {matches.postponed} ertelendi{matches.conflict ? " · "+matches.conflict+" çelişkili" : ""}.</p>
    <p><strong>{total.hits} / {total.n} seçim tuttu ({pct(total.hitRate)})</strong>. İncelenen {selections} seçimin {selections-total.n} tanesi isabet hesabı dışında kaldı. Aynı maç birden fazla seçim içerebilir.</p>
    <p className="panel-note"><a className="text-link" href="/model-test-20261212.csv" download>8 pazarın model testlerini indir (CSV)</a> · 12 Aralık 2026</p>
    <div className="scroll-table"><table className="goal-table">
      <thead><tr><th scope="col">Pazar</th><th scope="col">Doğru / ölçülen</th><th scope="col">İsabet</th><th scope="col">Ort. model</th><th scope="col">Eksik / bekleyen</th><th scope="col">Brier</th></tr></thead>
      <tbody>{summaries.map(row=><tr key={row.market}><th scope="row">{row.label}</th><td>{row.hits} / {row.n}</td><td>{pct(row.hitRate)}</td><td>{pct(row.meanProbability)}</td><td>{row.scheduled-row.n}</td><td>{decimal(row.brier)}</td></tr>)}</tbody>
    </table></div>
    <p className="panel-note">İsabet ve ortalama model olasılığı aynı ölçülebilen seçimlere ait. Aralarındaki fark, modelin o örneklemde ne kadar iyimser veya temkinli olduğunu gösterir. Brier hatasında düşük değer daha iyi.</p>
    <details className="analysis-scope"><summary>Hangi seçimler neden tuttu veya tutmadı?</summary>
      <ul>
        <li>Toplam gol seçimleri, gerçekleşen gol sayısı seçilen çizginin beklenen tarafında kaldığında tutar.</li>
        <li>Çifte şans seçimlerinde 1X ev sahibinin, X2 deplasmanın kaybetmemesini; 12 ise beraberlik olmamasını gerektirir. Devre seçimleri devre skoruyla değerlendirilir.</li>
      </ul>
      <p>Modelin en yüksek olasılık verdiği örneklerde kararı belirleyen sonuçlar</p>
      <ul>{(["correct","incorrect"] as const).flatMap(status=>byStatus(status).map(({row,selection})=><li key={row.match.id+"-"+selection.market}>
        <strong>{auditLabels[status]}</strong> · {row.match.home} – {row.match.away} · {selection.label} ({pct(selection.p)}) · {observedOutcome(row,selection.market)} · Maç geneli gol beklentisi {row.match.expectedGoals.map(value=>decimal(value)).join("–")}
      </li>))}</ul>
      <p>Tahmin aralıklarına göre gerçekleşen isabet</p>
      <ul>{highConfidence.flatMap(({market,standard,high})=>[
        {label:"%80 altı",value:standard},{label:"%80 ve üzeri",value:high},
      ].map(({label,value})=><li key={market+label}>
        {summaries.find(row=>row.market===market)?.label} · {label} · {value.hits}/{value.n} isabet ({pct(value.hitRate)}) · Ortalama tahmin {pct(value.meanProbability)} · {market==="x2"?"Deplasman gol farkı":"Toplam gol"} {decimal(value.expectedGoals)} beklenti / {decimal(value.observedGoals)} gerçekleşen
      </li>))}</ul>
      <p className="panel-note">Kilit anındaki model girdileri ve son beş maç, her maçın ayrıntısında bulunur. Bu veriler tek başına sahadaki sonucu neyin değiştirdiğini göstermez.</p>
    </details>
    <details className="analysis-scope"><summary>İyileştirme testi</summary>
      <h3>Gol dengesi · altı lig</h3>
      <p>Ayrı sezonlarda aynı 3.713 maçta X2 için Brier hatası 0,21459’dan 0,21373’e, maç 1,5 Üst için 0,17496’dan 0,17430’a indi. Ayar, test edilen altı ligde yeterli takım gücü geçmişi bulunan yeni tahminlere uygulanıyor.</p>
      <h3>Lig ayarı ve rakibe göre form</h3>
      <p>Altı ligden 3.717 maçlık geçmiş testte lig ayarıyla Brier hatası 1,5 Üst için 0,17486 → 0,17461, 2,5 Üst için 0,24581 → 0,24535 oldu. X2 hatası 0,21464 → 0,21478 yükseldi.</p>
      <p>Rakibe göre form adayında eğitim verisi sıfır ek ağırlık seçti. İki aday deney aşamasında. <a href="/goal-model-next-replay.json" download>Lig ve sezon sonuçlarını indir</a>.</p>
      <h3>1,5 Üst ve X2 model karşılaştırması</h3>
      <p>2022/23 ve 2023/24 sezonlarında seçilen ayarlar üç ayrı sonraki sezonda test edildi. Her maç yalnızca önceki günlerin maç verisiyle hesaplandı.</p>
      <ul>{rateTest.map(row=><li key={row.market}><strong>{row.label}</strong> · {row.n} maç · Brier {decimal(row.brier[0],5)} → {decimal(row.brier[1],5)} · Logaritmik kayıp {decimal(row.logLoss[0],5)} → {decimal(row.logLoss[1],5)} · {row.decision}</li>)}</ul>
      <p><a href="/goal-rate-replay.json" download>Sezon ve lig bazında test sonuçlarını indir</a></p>
      <h3>1,5 Üst · %60–80 olasılık aralığı</h3>
      <p>Bu aralıkta gol beklentisini düşüren iki yöntem denendi. Ağırlıklar 2022/23 ve 2023/24 sezonlarında seçildi.</p>
      <div className="scroll-table"><table className="goal-table">
        <thead><tr><th scope="col">Sezon</th><th scope="col">Maç</th><th scope="col">Brier</th><th scope="col">Logaritmik kayıp</th></tr></thead>
        <tbody>{bandTest.seasons.map(row=><tr key={row.season}><th scope="row">{row.season}</th><td>{row.n}</td><td>{decimal(row.brier[0],5)} → {decimal(row.brier[1],5)}</td><td>{decimal(row.logLoss[0],5)} → {decimal(row.logLoss[1],5)}</td></tr>)}</tbody>
      </table></div>
      <p>{bandTest.decision} <a href="/goal-rate-band-replay.json" download>Ayrıntılı sonuçları indir</a>.</p>
      <h3>Kilitli sonuçlarla seçim sıralaması</h3>
      <p>Maç başlamadan önce doğrulanmış isabet ve hatalarla her pazarın olasılığını düzelttik. Sonra maç başına en yüksek olasılıklı seçimi iki yöntemle de belirledik.</p>
      <p><strong>İki yöntemin de ölçülebildiği {firstPick.paired} maçta</strong> ham model {firstPick.originalHits}, düzeltilmiş sıralama {firstPick.revisedHits} isabet verdi. Düzeltme {firstPick.improved} hatayı isabete, {firstPick.worsened} isabeti hataya çevirdi.</p>
      <p className="panel-note">{firstPick.eligible} maçta düzeltme hesaplanabildi. {firstPick.eligible-firstPick.paired} maçta iki seçim birlikte ölçülemedi. Bunların {firstPick.unscoredSwitches} tanesinde seçim değişti. Bu örneklemdeki fark, düzeltmeyi canlı tahminlere almak için yetersiz.</p>
      <p>Olasılık testinde aynı pazardan en az 15 önceki doğrulanmış seçim kullanıldı. Final ve devre skorları kendi doğrulama zamanlarına göre hesaba katıldı.</p>
      <p className="panel-note">{calibration.baseline.n} seçimde Brier {decimal(calibration.baseline.brier)} → {decimal(calibration.candidate.brier)}, logaritmik kayıp {decimal(calibration.baseline.logLoss)} → {decimal(calibration.candidate.logLoss)}. Her iki ölçüde de düşük değer daha iyi.</p>
      <div className="scroll-table"><table className="goal-table">
        <thead><tr><th scope="col">Pazar</th><th scope="col">Seçim / gün</th><th scope="col">Ham Brier</th><th scope="col">Düzeltme</th><th scope="col">Baz oran</th></tr></thead>
        <tbody>{experiments.map(row=><tr key={row.market}><th scope="row">{row.label}</th><td>{row.baseline.n} / {row.days}</td><td>{decimal(row.baseline.brier)}</td><td>{decimal(row.candidate.brier)}</td><td>{decimal(row.historicalRate.brier)}</td></tr>)}</tbody>
      </table></div>
      <p>Kilitli seride genel olasılık düzeltmesi hatayı artırdı. Ayrı sezon testlerinde maç korneri modelinde takımın korner verisine daha fazla ağırlık vermek 3.939 maçta Brier hatasını 0,20920’den 0,20872’ye düşürdü. Bu ayar test edilen altı ligde yeni maç korneri tahminlerinde kullanılıyor.</p>
    </details>
  </section>;
}
