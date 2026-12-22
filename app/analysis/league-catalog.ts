import {nationsLeagueId} from "./nations-source";
import {internationalCatalog,internationalCodes} from "./international-catalog";
import {womensChampionsSlug,womensChampionsName,womensChampionsId} from "./womens-catalog";

// open-matchday league index: https://github.com/oladeeayo/open-matchday/blob/master/LEAGUE_INDEX.md
const catalog = [
  ["ENG_1_premier-league", "Premier League", "İngiltere"],
  ["ESP_1_la-liga", "La Liga", "İspanya"],
  ["GER_1_bundesliga", "Bundesliga", "Almanya"],
  ["ITA_1_serie-a", "Serie A", "İtalya"],
  ["FRA_1_ligue-1", "Ligue 1", "Fransa"],
  ["POR_1_primeira-liga", "Portekiz Ligi", "Portekiz"],
  ["NED_1_eredivisie", "Eredivisie", "Hollanda"],
  ["TUR_1_super-lig", "Süper Lig", "Türkiye"],
  ["TUR_2_first-league", "Trendyol 1. Lig", "Türkiye"],
  ["TUR_CUP_turkiye-kupasi", "Ziraat Türkiye Kupası", "Türkiye"],
  ["UEFA_1_champions-league", "UEFA Champions League", "Avrupa kupaları"],
  [womensChampionsSlug, womensChampionsName, "Avrupa kupaları"],
  ["UEFA_1_europa-league", "UEFA Europa League", "Avrupa kupaları"],
  ["UEFA_1_conference-league", "UEFA Conference League", "Avrupa kupaları"],
  ["UEFA_1_nations-league", "UEFA Uluslar Ligi", "Avrupa kupaları"],
  ["ENG_CUP_efl-cup", "EFL Cup (Carabao Cup)", "İngiltere"],
  ["ENG_CUP_fa-cup", "FA Cup", "İngiltere"],
  ["FRA_CUP_coupe-de-france", "Fransa Kupası (Coupe de France)", "Fransa"],
  ["ESP_CUP_copa-del-rey", "Copa del Rey", "İspanya"],
  ["ITA_CUP_coppa-italia", "Coppa Italia", "İtalya"],
  ["GER_CUP_dfb-pokal", "DFB-Pokal", "Almanya"],
  ["NED_CUP_knvb-beker", "KNVB Beker", "Hollanda"],
  ["POR_CUP_taca-de-portugal", "Taça de Portugal", "Portekiz"],
  ["SCO_CUP_scottish-cup", "Scottish Cup", "İskoçya"],
  ["SCO_CUP_league-cup", "Scottish League Cup", "İskoçya"],
  ["AUT_CUP_ofb-cup", "OFB Cup", "Avusturya"],
  ["SUI_CUP_swiss-cup", "Swiss Cup", "İsviçre"],
  ["ENG_2_championship", "EFL Championship", "İngiltere"],
  ["ENG_3_league-one", "EFL League One", "İngiltere"],
  ["ENG_4_league-two", "EFL League Two", "İngiltere"],
  ["ENG_5_national-league", "National League", "İngiltere"],
  ["ENG_6_national-league-north", "National League North", "İngiltere"],
  ["ENG_6_national-league-south", "National League South", "İngiltere"],
  ["ENG_7_northern-premier-league", "Northern Premier League", "İngiltere"],
  ["SCO_1_premiership", "Scottish Premiership", "İskoçya"],
  ["SCO_2_championship", "Scottish Championship", "İskoçya"],
  ["SCO_3_league-one", "Scottish League One", "İskoçya"],
  ["SCO_4_league-two", "Scottish League Two", "İskoçya"],
  ["GER_2_2-bundesliga", "2. Bundesliga", "Almanya"],
  ["GER_3_3-liga", "3. Liga", "Almanya"],
  ["SAU_1_pro-league", "Saudi Pro League", "Suudi Arabistan"],
  ["BEL_1_pro-league", "Belgian Pro League", "Belçika"],
  ["GRE_1_super-league", "Super League Greece", "Yunanistan"],
  ["SUI_1_super-league", "Swiss Super League", "İsviçre"],
  ["AUT_1_bundesliga", "Austrian Bundesliga", "Avusturya"],
  ["DEN_1_superliga", "Danish Superliga", "Danimarka"],
  ["SWE_1_allsvenskan", "Allsvenskan", "İsveç"],
  ["NOR_1_eliteserien", "Eliteserien", "Norveç"],
  ["ROU_1_liga-1", "Liga I", "Romanya"],
  ["RUS_1_premier-liga", "Russian Premier Liga", "Rusya"],
  ["IRE_2_first-division", "League of Ireland First Division", "İrlanda"],
  ["IRE_3_national-league", "League of Ireland National League", "İrlanda"],
  ["POL_1_ekstraklasa", "Ekstraklasa", "Polonya"],
  ["POL_2_division-1", "I Liga", "Polonya"],
  ["POL_3_division-2", "II Liga", "Polonya"],
  ["BEL_U21_pro-league", "Pro League U21", "Belçika"],
  ["WAL_1_cymru-premier", "Cymru Premier", "Galler"],
  ["WAL_2_cymru-north", "Cymru North", "Galler"],
  ["WAL_3_cymru-south", "Cymru South", "Galler"],
  ["CRO_1_hnl", "HNL", "Hırvatistan"],
  ["CZE_1_chance-liga", "Chance Liga", "Çekya"],
  ["UKR_1_premier-league", "Ukrainian Premier League", "Ukrayna"],
  ["CYP_1_first-division", "Cyprus League", "Kıbrıs"],
  ["POR_2_liga-portugal-2", "Portekiz 2. Lig (Liga Portugal Meu Super)", "Portekiz"],
  ["CYP_CUP_cyprus-cup", "Kıbrıs Kupası", "Kıbrıs"],
  ["SVK_1_nike-liga", "Nike Liga", "Slovakya"],
  ["SVN_1_prva-liga", "Prva Liga", "Slovenya"],
  ["FIN_1_veikkausliiga", "Veikkausliiga", "Finlandiya"],
  ["KAZ_1_premier-league", "Kazakhstan Premier League", "Kazakistan"],
  ["ESP_2_segunda-division", "Segunda División", "İspanya"],
  ["ITA_2_serie-b", "Serie B", "İtalya"],
  ["FRA_2_ligue-2", "Ligue 2", "Fransa"],
  ["NED_2_eerste-divisie", "Eerste Divisie", "Hollanda"],
  ["BRA_1_serie-a", "Brasileirão Série A", "Brezilya"],
  ["BRA_2_serie-b", "Série B", "Brezilya"],
  ["ARG_1_liga-profesional", "Liga Profesional", "Arjantin"],
  ["ARG_2_primera-nacional", "Primera Nacional", "Arjantin"],
  ["MEX_1_liga-mx", "Liga MX", "Meksika"],
  ["MEX_2_liga-expansion", "Liga de Expansión MX", "Meksika"],
  ["USA_1_mls", "Major League Soccer", "ABD"],
  ["JPN_1_j1-league", "J1 League", "Japonya"],
  ["AUS_1_a-league", "A-Leagues", "Avustralya"],
  ["CHN_1_super-league", "Chinese Super League", "Çin"],
] as const;

// Existing IDs are retained because they are part of fixture and team-news references.
const previousIds: Record<string, string> = {
  "TUR_1_super-lig": "tr",
  "TUR_2_first-league": "tr-1-lig",
  "TUR_CUP_turkiye-kupasi": "tr-kupa",
  "ENG_1_premier-league": "en",
  "ESP_1_la-liga": "es",
  "ITA_1_serie-a": "it",
  "FRA_1_ligue-1": "fr",
  "GER_1_bundesliga": "de",
  "NED_1_eredivisie": "nl",
  "POR_1_primeira-liga": "pt",
  "UEFA_1_nations-league": nationsLeagueId,
  [womensChampionsSlug]: womensChampionsId,
};

export type League = {
  id: string;
  name: string;
  slug: string;
  country: string;
  cup: boolean;
  forecastUnsupported?:string;
};

export const leagues: League[] = [...catalog,...internationalCatalog.map(([slug,name])=>[slug,name,"Milli takımlar"])].map(([slug, name, country]) => ({
  id: previousIds[slug] ?? slug.toLowerCase(),
  name,
  slug,
  country,
  cup: slug !== "UEFA_1_nations-league" && (slug.includes("_CUP_") || slug.startsWith("UEFA_")),
  ...(slug==="POR_2_liga-portugal-2"?{forecastUnsupported:"Portekiz 2. Lig için resmî fikstür var; skor akışı ve tahmin modeli henüz doğrulanmadı."}:{}),
  ...(slug==="FRA_CUP_coupe-de-france"?{forecastUnsupported:"Fransa Kupası fikstürü gösterilir; tahmin modeli henüz doğrulanmadı."}:{}),
  ...(slug==="CYP_CUP_cyprus-cup"?{forecastUnsupported:"Kıbrıs Kupası için resmî fikstür var; doğrulanmış tahmin modeli yok."}:{}),
  ...(slug==="TUR_CUP_turkiye-kupasi"?{forecastUnsupported:"Türkiye Kupası için resmî 5. tur fikstürü var; tahmin modeli henüz doğrulanmadı."}:{}),
  ...(slug==="TUR_2_first-league"?{forecastUnsupported:"Trendyol 1. Lig için resmî fikstür var; tahmin modeli henüz doğrulanmadı."}:{}),
  ...(Object.hasOwn(internationalCodes,slug)?{forecastUnsupported:"Bu milli takım organizasyonu için normal süre geçmişi ve seviye modeli henüz doğrulanmadı. Fikstür gösterilir; bahis yüzdesi hesaplanmaz."}:{}),
}));

export const leaguesByCountry = [...new Set(leagues.map(league => league.country))]
  .sort((a,b) => a.localeCompare(b,"tr"))
  .map(country => ({country, leagues: leagues.filter(league => league.country === country)}));
