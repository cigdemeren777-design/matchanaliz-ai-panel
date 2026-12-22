import { IntegrityMarketPilotPanel } from "./integrity-market-pilot-panel";
import { LinkOut } from "../reporting";
import { integrityReviewDay } from "../data/match-integrity-cases";
import type { Candidate } from "./fixtures";
import { matchIntegrityHistory } from "./match-integrity";
import { integrityNotices, integrityStageLabels, isIntegrityArchiveCandidate, officialIntegrityResource } from "./match-integrity-notices";

const dateLabel = (day: string) => day.split("-").reverse().join(".");

function ScoreHistory({candidate, now}: {candidate: Candidate; now: number}) {
  const history = matchIntegrityHistory(candidate, now);
  const rows = [
    {label: "Organizasyon geçmişi", stats: history.league},
    {label: candidate.fixture.home, stats: history.home},
    {label: candidate.fixture.away, stats: history.away},
  ];
  return <details className="analysis-scope integrity-details">
    <summary>Geçmiş skor istatistikleri</summary>
    {history.league.matches === 0 ? <p>Bu maç öncesine ait uygun normal süre skoru kaynakta bulunamadı.</p> :
      <>
        <p>Aynı organizasyonun bitmiş maçları ve her takımın buradaki en son 10 kaydı.</p>
        <dl className="integrity-history">
          {rows.map(({label, stats}, index) => <div key={index}>
            <dt>{label} · {stats.matches} maç</dt>
            <dd>{stats.matches ? <>
              {stats.largeMargin} maçta 4+ gol farkı · {stats.highScoring} maçta 6+ toplam gol
              <br/>{stats.halfTimeKnown
                ? `Devreyi geride kapatan takım, ilk yarı skoru bilinen ${stats.halfTimeKnown} maçın ${stats.comebackWins}’ini kazandı.`
                : "İlk yarı skoru verisi yok."}
            </> : "Takımın geçmiş skoru bulunamadı."}</dd>
          </div>)}
        </dl>
        <LinkOut href={candidate.feed.source.url}>{candidate.feed.source.name} sonuç kaynağı</LinkOut>
      </>}
  </details>;
}

export function MatchIntegrityPanel({candidate, now}: {candidate: Candidate; now: number}) {
  const [latest, ...earlier] = integrityNotices(candidate, now);
  const resource = officialIntegrityResource(candidate);
  return <details className="analysis-scope integrity-panel" open={!!latest}>
    <summary>Resmî bildirimler ve oran takibi</summary>
    {latest ? <>
      <p><strong>{integrityStageLabels[latest.stage]}</strong> · {latest.authority} · {dateLabel(latest.publishedOn)}</p>
      <p>{latest.summary}</p>
      <LinkOut href={latest.url}>Resmî açıklama</LinkOut>
      {earlier.length > 0 && <details className="analysis-scope integrity-details">
        <summary>Önceki açıklamalar ({earlier.length})</summary>
        <ul>{earlier.map(notice => <li key={notice.url}>
          <p><strong>{integrityStageLabels[notice.stage]}</strong> · {dateLabel(notice.publishedOn)}</p>
          <p>{notice.summary}</p>
          <LinkOut href={notice.url}>{notice.authority}</LinkOut>
        </li>)}</ul>
      </details>}
    </> : <>
      <p>Seçili resmî kararlarda bu maça ait bildirim bulunmadı. Canlı soruşturma bilgisi yok.</p>
      <p>Son arşiv incelemesi {dateLabel(integrityReviewDay)} · <LinkOut href={resource.url}>{resource.label}</LinkOut></p>
    </>}
    <IntegrityMarketPilotPanel candidate={candidate}/>
    {!isIntegrityArchiveCandidate(candidate) && <ScoreHistory candidate={candidate} now={now}/>}
  </details>;
}
