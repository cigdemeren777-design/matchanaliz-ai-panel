export type FixtureSearchCoverage = {
  feeds: readonly unknown[];
  missing: readonly string[];
  partial: readonly string[];
};

export function fixtureNoMatchMessage({feeds, missing, partial}: FixtureSearchCoverage) {
  if (!feeds.length) return "Fikstür verisi alınamadığı için maç araması tamamlanamadı. Biraz sonra yeniden dene.";
  if (missing.length || partial.length) return "Erişilebilen fikstürlerde eşleşme yok. Bazı kaynaklar eksik olduğu için maçın listede olmadığı kesin değil.";
  return "Seçili kapsamda eşleşme bulunamadı. İki takım adını, lig filtresini ve varsa maç tarihini kontrol et.";
}

export function fixtureSourceSummary({feeds, missing, partial}: FixtureSearchCoverage, selectedLeague?: string) {
  if (!feeds.length) return selectedLeague
    ? `${selectedLeague} için fikstür verisi alınamadı.`
    : "Fikstür verisi alınamadı.";
  if (selectedLeague && partial.length) return `${selectedLeague} fikstür verisi kısmen alınabildi.`;
  const details = [
    missing.length ? `${missing.length} organizasyondan veri alınamadı` : "",
    partial.length ? `${partial.length} organizasyonda veri eksik` : "",
  ].filter(Boolean);
  return details.length ? `Fikstür kapsamı sınırlı: ${details.join("; ")}.` : "";
}
