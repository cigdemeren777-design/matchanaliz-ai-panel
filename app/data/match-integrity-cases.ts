type IntegrityStage = "alleged" | "sanction" | "attempt" | "not-proven" | "upheld" | "revoked";
type OfficialNotice = {
  stage: IntegrityStage;
  publishedOn: string;
  authority: string;
  summary: string;
  url: string;
};
export type IntegrityArchiveFixture = {
  id: string;
  home: string;
  away: string;
  homeAliases?: readonly string[];
  awayAliases?: readonly string[];
  day: string;
  score: [number, number] | null;
  resultSource: string;
};
export type IntegrityCase = {
  slug: string;
  competition: string;
  fixtures: readonly IntegrityArchiveFixture[];
  notices: readonly OfficialNotice[];
};

// Curated, match-specific decisions. Keep "publishedOn" separate from the match date.
export const integrityReviewDay = "2026-11-23";
export const integrityCases: readonly IntegrityCase[] = [
  {
    slug: "INTL_worldq-caf",
    competition: "FIFA Dünya Kupası Elemeleri · Afrika",
    fixtures: [{
      id: "south-africa-senegal-2016",
      home: "South Africa", away: "Senegal", homeAliases: ["Güney Afrika"], day: "2016-11-12", score: [2, 1],
      resultSource: "https://jurisprudence.tas-cas.org/Shared%20Documents/5356.pdf",
    }],
    notices: [
      {
        stage: "sanction", publishedOn: "2017-03-20", authority: "FIFA Disiplin Komitesi",
        summary: "FIFA bu maçta sonucu hukuka aykırı biçimde etkileme ihlali nedeniyle maçın hakemini ömür boyu men etti.",
        url: "https://inside.fifa.com/es/tournaments/mens/worldcup/2018russia/media-releases/suspension-vitalicia-de-un-arbitro-por-amano-de-partido-2876514",
      },
      {
        stage: "upheld", publishedOn: "2017-09-06", authority: "FIFA",
        summary: "FIFA, CAS’ın hakeme verilen ömür boyu men cezasını onadığını ve maçın tekrar oynanacağını duyurdu. FIFA kararı, iki ülke federasyonunun manipülasyona karışmadığını belirtiyor.",
        url: "https://inside.fifa.com/tournaments/mens/worldcup/2018russia/news/south-africa-vs-senegal-world-cup-qualifier-to-be-replayed-in-november-2907241",
      },
    ],
  },
  {
    slug: "ENG_1_premier-league",
    competition: "Premier League",
    fixtures: [
      {
        id: "west-ham-leicester-2022",
        home: "West Ham United", away: "Leicester City", awayAliases: ["Leicester"], day: "2022-11-12", score: [0, 2],
        resultSource: "https://www.premierleague.com/en/news/4257947",
      },
      {
        id: "west-ham-villa-2023",
        home: "West Ham United", away: "Aston Villa", day: "2023-03-12", score: [1, 1],
        resultSource: "https://www.premierleague.com/ar/news/3102787",
      },
      {
        id: "west-ham-leeds-2023",
        home: "West Ham United", away: "Leeds United", awayAliases: ["Leeds"], day: "2023-05-21", score: [3, 1],
        resultSource: "https://www.premierleague.com/en/news/3448237",
      },
      {
        id: "bournemouth-west-ham-2023",
        home: "AFC Bournemouth", away: "West Ham United", day: "2023-08-12", score: [1, 1],
        resultSource: "https://www.premierleague.com/en/news/3630848",
      },
    ],
    notices: [
      {
        stage: "alleged", publishedOn: "2024-05-23", authority: "İngiltere Futbol Federasyonu",
        summary: "Federasyon, bu maçta kart görülmesini sağlamak amacıyla maçın bir bölümünü etkilemeye çalışıldığı iddiasını disiplin sürecine taşıdı.",
        url: "https://www.thefa.com/news/2024/may/23/lucas-paqueta-charged-230524",
      },
      {
        stage: "not-proven", publishedOn: "2025-07-31", authority: "Bağımsız Düzenleyici Komisyon",
        summary: "Komisyon, bu maçtaki kart olayını etkilemeye yönelik E5.1 iddiasının kanıtlanmadığına karar verdi.",
        url: "https://www.thefa.com/news/2025/jul/31/paqueta-update-310725",
      },
      {
        stage: "not-proven", publishedOn: "2025-09-03", authority: "İngiltere Futbol Federasyonu",
        summary: "Bağımsız komisyon, bu maçtaki kart olayını etkilemeye yönelik E5.1 iddiasını kanıtlanmamış buldu. Federasyon bu karara itiraz etmeyeceğini açıkladı.",
        url: "https://www.thefa.com/news/2025/sep/03/lucas-paqueta-update-030925",
      },
    ],
  },
  {
    slug: "AFC_W_champions-league",
    competition: "AFC Kadınlar Şampiyonlar Ligi",
    fixtures: [{
      id: "stallion-khovd-2025",
      home: "Stallion Laguna FC (Kadın)", away: "Khovd Western FC (Kadın)", day: "2025-08-25", score: [6, 1],
      resultSource: "https://www.the-afc.com/en/club/afc_womens_champions_league.html/news/ps-group-a-stallion-laguna-fc-phi-6-1-khovd-western-fc-mng",
    }],
    notices: [{
      stage: "attempt", publishedOn: "2026-05-06", authority: "AFC Disiplin ve Etik Komitesi",
      summary: "AFC, bu maçın sonucunu etkilemek için anlaşmaya vardıkları gerekçesiyle iki kişiye yaptırım uyguladı. Yayımlanan karar teşebbüsle ilgili.",
      url: "https://assets.the-afc.com/downloads/disciplinary-matters/List-of-the-AFC-DEC-Decision-6-May-2026.pdf",
    }],
  },
  {
    slug: "TUR_W2_kadinlar-2-ligi",
    competition: "TFF Kadınlar 2. Ligi",
    fixtures: [{
      id: "elitspor-turgutlu-2010",
      home: "Elitspor (Kadın)", away: "Turgutlu Belediyespor (Kadın)", day: "2010-05-02", score: [1, 30],
      resultSource: "https://www.tff.org/Default.aspx?hafta=18&pageID=936",
    }],
    notices: [{
      stage: "revoked", publishedOn: "2010-06-07", authority: "TFF Tahkim Kurulu",
      summary: "Tahkim Kurulu ilk kararı kaldırdı. Kurul, şike iddiası için 1–30 skorunun tek başına yeterli delil olmadığını açıkladı.",
      url: "https://www.tff.org/default.aspx?ftxtID=10196&pageID=247",
    }],
  },
];
