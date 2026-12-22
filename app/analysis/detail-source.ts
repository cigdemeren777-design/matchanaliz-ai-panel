export type DetailSourceStage = "fixture" | "history" | "summary";
export type DetailSourceIssue = {
  stage: DetailSourceStage;
  reason: "http" | "timeout" | "network" | "invalid-response";
  status?: number;
  requests: number;
};

export function detailSourceMessage(issue: DetailSourceIssue) {
  const stage = {fixture: "Fikstür", history: "Geçmiş maç listesi", summary: "Maç ayrıntısı"}[issue.stage];
  const reason = issue.reason === "http" ? `kaynak HTTP ${issue.status} yanıtı verdi`
    : issue.reason === "timeout" ? "kaynak zaman aşımına uğradı"
    : issue.reason === "invalid-response" ? "kaynak yanıtı okunamadı"
    : "kaynağa bağlantı kurulamadı";
  return `${stage}: ${reason} (${issue.requests} istek).`;
}
