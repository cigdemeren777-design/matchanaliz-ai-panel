import {detailSourceMessage} from "./detail-source";
import type {DetailSourceIssue} from "./detail-source";

export function DetailSourceNotice({issues, reload}: {issues?: DetailSourceIssue[]; reload: () => void}) {
  if (!issues?.length) return null;
  return <div role="status" className="analysis-hint">
    <p>Veri alımında sorun var; bu durum istatistiğin sıfır olduğu anlamına gelmez.</p>
    <ul>{issues.map(issue => <li key={[issue.stage,issue.reason,issue.status].join(":")}>{detailSourceMessage(issue)}</li>)}</ul>
    <button type="button" className="button secondary" onClick={reload}>Kaynağı yeniden kontrol et</button>
  </div>;
}
