export {leagues} from "./league-catalog";
import type {League} from "./league-catalog";
export type {League} from "./league-catalog";
export type Score = [number, number];
export type LiveState = {
  score:Score;
  minute:number;
  halfTime?:Score;
  source:"OpenLigaDB"|"ESPN"|"SuperLiga România"|"Manuel";
  displayClock?:string;
  observedAt:number;
};
export type Fixture = {
  id: string;
  home: string;
  away: string;
  kickoff: string;
  score: Score | null;
  division?: string;
  shots?: Score;
  halfScore?: Score;
  counts?: Record<string,string>;
  firstHalfCardTotal?:number;
  periodSourceUrl?:string;
  periodObservedAt?:number;
  statisticsObservedAt?:number;
  disputedFields?:number;
  statisticsSourceUrl?:string;
  statisticsCorroborationUrl?:string;
  live?:LiveState;
  neutral?:boolean;
  dateOnly?:boolean;
  postponed?:true;
  resumeFrom?:string;
  promotionPlayoff?:true;
  knockoutStage?:true;
  scoreObservedAt?:string;
  regularTimeVerified?:boolean;
  championsLeaguePhase?:true;
  europeanLeaguePhase?:true;
  nationalTrainingEligible?:boolean;
  sourceUrl?:string;
};
export type Feed = {
  league: League;
  season: number;
  fixtures: Fixture[];
  source: {name: string; url: string; license?: string; upstream?: {name:string;url:string}};
  fetchedAt: string;
  partial?: boolean;
  shotHistory?: {fixtures: Fixture[]; source: string};
  nationalHistory?:{source:string;asOf:string;coverage:string;trainingMatches:number};
  nationalRecords?:Fixture[];
  details?:{observedAt:number;source:string;corroboration:string;events:string;schedule?:string};
  strengthHistory?:import("./past-strength").StrengthHistory;
};

const aliases = [
  ["SCR Altach","SC Rheindorf Altach","Rheindorf Altach","Altach"], ["Red Bull Salzburg","RB Salzburg","Salzburg"],
  ["Zagłębie Lubin","Zagłębie"], ["Wisła Kraków","Wisla"],
  ["Varbergs BoIS","Varbergs BoIS FC","Varberg"], ["Östersunds FK","Ostersund","Östersund"],
  ["Ayr United","Ayr"], ["Annan Athletic","Annan"], ["Greenock Morton","Morton"],
  ["Brechin City","Brechin"], ["Clydebank","Clydebank FC"], ["Inverness Caledonian Thistle","Inverness"],
  ["Hamilton Academical","Hamilton"], ["Musselburgh Athletic","Musselburgh"],
  ["Queen of the South","Queen of South","Queen of Sth"], ["Dunfermline Athletic","Dunfermline"],
  ["The Spartans","Spartans"], ["Alloa Athletic","Alloa"], ["Troon","Troon FC"], ["Raith Rovers","Raith"],
  ["Mexico","Meksika","México"], ["Jamaica","Jamaika"], ["Haiti"],
  ["Panama","Panamá"], ["Curaçao","Curacao","Kurasao"], ["Costa Rica","Kosta Rika"],
  ["El Salvador","Salvador"], ["Nicaragua","Nikaragua"], ["Honduras"],
  ["Canada","Kanada"], ["Guatemala","Guatemela","Guetemala"],
  ["United States","USA","ABD","Amerika Birleşik Devletleri"],
  ["Türkiye", "Turkey"], ["Germany", "Almanya"], ["Belgium", "Belçika"],
  ["France", "Fransa"], ["Italy", "İtalya"], ["Spain", "İspanya"],
  ["Netherlands", "Hollanda"], ["England", "İngiltere"], ["Portugal", "Portekiz"],
  ["Austria", "Avusturya"], ["Switzerland", "İsviçre"], ["Sweden", "İsveç"],
  ["Denmark", "Danimarka"], ["Norway", "Norveç"], ["Finland", "Finlandiya"],
  ["Iceland", "İzlanda"], ["Czechia", "Czech Republic", "Çekya"],
  ["Croatia", "Hırvatistan"], ["Greece", "Yunanistan"], ["Poland", "Polonya"],
  ["Hungary", "Macaristan"], ["Romania", "Romanya"], ["Ukraine", "Ukrayna"],
  ["Serbia", "Sırbistan"], ["Bosnia and Herzegovina", "Bosna Hersek"],
  ["Slovakia", "Slovakya"], ["Slovenia", "Slovenya"], ["Albania", "Arnavutluk"],
  ["North Macedonia", "Kuzey Makedonya"], ["Montenegro", "Karadağ"],
  ["Georgia", "Gürcistan"], ["Azerbaijan", "Azerbaycan"], ["Armenia", "Ermenistan"],
  ["Scotland", "İskoçya"], ["Wales", "Galler"], ["Republic of Ireland", "İrlanda"],
  ["Northern Ireland", "Kuzey İrlanda"], ["Israel", "İsrail"],
  ["Bulgaria", "Bulgaristan"], ["Cyprus", "Kıbrıs"], ["Kazakhstan", "Kazakistan"],
  ["Latvia", "Letonya"], ["Lithuania", "Litvanya"], ["Estonia", "Estonya"],
  ["Luxembourg", "Lüksemburg"], ["Faroe Islands", "Faroe Adaları"],
  ["Andorra", "Andora"], ["Gibraltar", "Cebelitarık"], ["Liechtenstein", "Lihtenştayn"],
  ["Galatasaray", "Galatasaray A.Ş.", "GS", "Cimbom"],
  ["Fenerbahçe", "FB", "Fener"],
  ["Beşiktaş", "Beşiktaş A.Ş.", "Beşiktaş JK", "BJK"],
  ["Trabzonspor", "TS", "Trabzon"],
  ["Hapoel Beer Sheva", "H. Beer-Sheva", "Hapoel Be'er Sheva", "Hapoel Beer-Sheva"],
  ["CSKA Sofia", "CSKA Sofya", "PFC CSKA Sofia"],
  ["Dinamo Zagreb", "GNK Dinamo", "GNK Dinamo Zagreb"],
  ["Universitatea Craiova", "U. Craiova", "CS Universitatea Craiova"],
  ["N.E.C.", "N.E.C. Nijmegen", "NEC Nijmegen", "NEC"],
  ["Lincoln Red Imps", "L. Red Imps"],
  ["Doncaster Rovers", "Doncaster"],
  ["Huddersfield Town", "Huddersfield"],
  ["İstanbul Başakşehir", "Başakşehir", "Rams Başakşehir"],
  ["Çaykur Rizespor", "Rizespor", "Rize"],
  ["Kasımpaşa", "Kasımpaşaspor"],
  ["Gaziantep", "Gaziantep FK"],
  ["Gençlerbirliği", "Gençler Birliği"],
  ["Samsunspor", "Samsun"],
  ["Konyaspor", "Konya"],
  ["Göztepe", "Göztepe İzmir"],
  ["Amedspor", "Amed SK", "Amed"],
  ["İkas Eyüpspor", "Eyüpspor", "Eyüp"],
  ["Kayserispor", "Kayseri"],
  ["Alanyaspor", "Alanya"],
  ["Manchester United", "Man United", "Man Utd", "Manu"], ["Coventry City", "Coventry"],
  ["Manchester City", "Man City"],
  ["Tottenham Hotspur", "Tottenham", "Spurs"],
  ["Nottingham Forest", "Nottm Forest", "Nott'm Forest", "Nottingham"],
  ["Newcastle United", "Newcastle"],
  ["Brighton & Hove Albion", "Brighton"],
  ["West Ham United", "West Ham"],
  ["Wolverhampton Wanderers", "Wolverhampton", "Wolves"],
  ["Real Madrid", "R Madrid"],
  ["Atlético de Madrid", "Atlético Madrid", "Atletico", "Atleti"],
  ["Real Betis", "Real Betis Balompié", "Betis"],
  ["Barcelona", "FC Barcelona", "Barça"],
  ["Athletic Club", "Athletic Bilbao", "Ath. Bilbao", "Bilbao"],
  ["Paris Saint-Germain", "Paris Saint Germain", "PSG"],
  ["Olympique Lyonnais", "Lyon"],
  ["Lille", "LOSC Lille", "LOSC"],
  ["Auxerre", "AJ Auxerre", "Association de la Jeunesse Auxerroise"],
  ["JEF United Ichihara-Chiba", "JEF United Chiba"],
  ["Urawa Red Diamonds", "Urawa Reds"],
  ["Tokyo Verdy 1969", "Tokyo Verdy"],
  ["Kyoto Sanga", "Kyoto Sanga F.C."],
  ["Olympique de Marseille", "Marseille", "Marsilya"],
  ["Stade Rennais FC", "Stade Rennais", "Rennes"],
  ["Stade Brestois 29", "Stade Brestois", "Brest"],
  ["OGC Nice", "Nice"],
  ["Lens", "RC Lens", "Racing Club de Lens"],
  ["Monaco", "AS Monaco"],
  ["Internazionale", "Inter", "Inter Milan"],
  ["Milan", "AC Milan"],
  ["Napoli", "SSC Napoli"],
  ["Roma", "AS Roma"],
  ["Bayern München", "Bayern Münih", "Bayern Munich", "Bayern"],
  ["Borussia Dortmund", "Dortmund", "B. Dortmund", "BVB"],
  ["LASK", "LASK Linz"],
  ["Slavia Praha", "Slavia Prague"],
  ["Slovan Bratislava", "S. Bratislava"],
  ["Shakhtar Donetsk", "Shakhtar"],
  ["Eintracht Frankfurt", "Frankfurt"],
  ["Bayer 04 Leverkusen", "Bayer Leverkusen", "Leverkusen"],
  ["RB Leipzig", "Leipzig"],
  ["SC Freiburg", "Sport-Club Freiburg", "Freiburg"],
  ["1. FC Union Berlin", "Union Berlin"],
  ["1. FC Köln", "FC Köln", "Köln", "Cologne"],
  ["1. FSV Mainz 05", "FSV Mainz 05", "Mainz 05", "Mainz"],
  ["Borussia Mönchengladbach", "Mönchengladbach", "Gladbach"],
  ["SC Paderborn 07", "Paderborn"],
  ["FC Schalke 04", "Schalke"],
  ["TSG Hoffenheim", "Hoffenheim"],
  ["SV 07 Elversberg", "SV Elversberg", "Elversberg"],
  ["Hamburger SV", "Hamburg", "HSV"],
  ["SV Werder Bremen", "Werder Bremen", "Bremen"],
  ["Sporting CP", "Sporting Lizbon", "Sporting Lisbon"],
  ["Porto", "FC Porto"],
  ["Estoril Praia", "Estoril"],
  ["Dinamo Zagreb", "Din. Zagreb", "GNK Dinamo Zagreb"],
  ["Rijeka", "HNK Rijeka"],
  ["Lokomotiva Zagreb", "Lok. Zagreb", "NK Lokomotiva", "NK Lokomotiva Zagreb"],
  ["Piast Gliwice", "Piast", "GKS Piast Gliwice"],
  ["Jagiellonia Białystok", "Jagiellonia", "SSA Jagiellonia Białystok"],
  ["Raków Częstochowa", "Raków", "KS Raków Częstochowa"],
  ["Vancouver Whitecaps", "Vancouver", "Vancouver Whitecaps FC"],
  ["Vancouver FC"],
  ["San Jose Earthquakes", "San Jose"],
  ["AEK Athens", "AEK"],
  ["Wolfsberger AC", "Wolfsberger", "RZ Pellets WAC"],
  ["A. Lustenau", "Austria Lustenau", "SC Austria Lustenau", "Lustenau"],
  ["FC Lustenau 1907", "FC Lustenau"],
  ["Benfica", "SL Benfica"],
  ["Racing Santander", "R. Racing Club", "Real Racing Club de Santander"],
  ["RC Deportivo", "Deportivo", "Deportivo de La Coruña"],
  ["Levante UD", "Levante"], ["TSV Hartberg", "Hartberg", "TSV Egger Glas Hartberg"],
  ["Celta", "Celta Vigo", "RC Celta", "RC Celta de Vigo"],
  ["CA Osasuna", "Osasuna"], ["Elche CF", "Elche"],
  ["Deportivo Alavés", "Alavés", "CD Alavés"],
  ["RCD Espanyol de Barcelona", "Espanyol", "RCD Espanyol"],
  ["Estac Troyes", "Troyes", "ESTAC"],
  ["Excelsior Rotterdam", "Excelsior"],
  ["Havre Athletic Club", "Le Havre"],
  ["Cercle Brugge KSV", "Cercle Brugge"],
  ["KVC Westerlo", "Westerlo"],
  ["Clermont Foot 63", "Clermont", "Clermont Foot"],
  ["EN Avant Guingamp", "Guingamp"],
  ["Rodez Aveyron Football", "Rodez Aveyron", "Rodez"],
  ["Dag & Red", "Dagenham & Redbridge", "Dagenham and Redbridge"],
  ["Stade de Reims", "Reims", "Stade Reims"],
  ["US Boulogne CO", "Boulogne"],
  ["AS Nancy Lorraine", "Nancy"],
  ["Dijon FCO", "Dijon"],
  ["Hellas Verona", "Verona"],
  ["DSC Arminia Bielefeld", "Arminia Bielefeld", "A. Bielefeld", "Bielefeld"],
  ["1. FC Magdeburg", "Magdeburg"],
  ["1. FC Kaiserslautern", "Kaiserslautern"],
  ["Akron Togliatti", "Akron Tolyatti"],
  ["Amedspor", "Amed SFK"],
  ["Erzurumspor", "Erzurumspor FK", "Erzurum BB", "BB Erzurumspor"],
  ["SV Darmstadt 98", "Darmstadt", "Darmstadt 98"],
  ["Eintracht Braunschweig", "TSV Eintracht Braunschweig", "E Braunschweig"],
  ["1. FC Heidenheim 1846", "Heidenheim", "Heidenheim 1846"],
  ["MVV Maastricht", "Maastricht"],
  ["VVV-Venlo", "Venlo", "VVV Venlo"],
  ["Helmond Sport", "Helmond"],
  ["Heracles Almelo", "Heracles"],
  ["Roda JC Kerkrade", "Roda", "Roda JC"],
  ["Jong FC Utrecht", "Jong Utrecht"],
  ["Bodo/Glimt", "Bodø/Glimt", "Bodo Glimt"],
  ["AGF Aarhus", "Aarhus", "AGF"],
  ["Al Ahli", "Al-Ahli", "Al Ahli Saudi"],
  ["Al Nassr", "Al-Nassr"],
  ["Ajax", "Ajax Amsterdam"],
  ["PSV Eindhoven", "PSV"],
];

export function normalize(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"").replaceAll("ı","i")
    .replace(/[’']/g,"").replace(/[^a-z0-9]+/g," ").trim();
}
function cleanName(value: string) {
  // Keep FC for distinct clubs where stripping it would merge city aliases.
  return normalize(value).split(" ").filter((word,i,words) => (word==="fc"&&(words[i+1]==="lustenau"||words[i-1]==="vancouver")) || !["fc","afc","cf","fk","sk","ac","as","sc","ssc","sl","vfb"].includes(word)).join(" ");
}
const womenMarkers = new Set(["women","womens","woman","ladies","kadin","kadinlar","bayan","feminin","femenino","femeni","frauen"]);
// Model replays revisit the same team spellings thousands of times. Only
// memoise the exact input. Never cache a fixture decision or an alias match.
const identityCache=new Map<string,Readonly<{women:boolean;name:string}>>();
function teamIdentity(value:string) {
  const known=identityCache.get(value);
  if(known)return known;
  // Bare initials are ambiguous; only parenthesized K/W mark a women's side.
  // Youth and reserve qualifiers remain part of the base club identity.
  const withoutInitials = value.replace(/\(\s*[kw]\s*\)/giu," ");
  const words = cleanName(withoutInitials).split(" ");
  const identity={women:withoutInitials!==value||words.some(word=>womenMarkers.has(word)),
    name:words.filter(word=>!womenMarkers.has(word)).join(" ")};
  if(value.length<=96){
    if(identityCache.size>=1536)identityCache.clear();
    identityCache.set(value,identity);
  }
  return identity;
}
export function isWomensTeam(team: string) { return teamIdentity(team).women; }
// Call only from a source already known to be a women's competition. A short
// provider name alone must never merge women's and men's records in sameTeam.
export function womensTeamName(team: string) { return isWomensTeam(team)?team:team+" (Kadın)"; }
const aliasesByName = new Map<string, string[]>();
for (const group of aliases) {
  const cleaned = [...new Set(group.map(cleanName))];
  for (const name of cleaned) aliasesByName.set(name, cleaned);
}
// Recognize provider spellings without changing existing stored match keys.
const providerAliases = new Map<string,string[]>();
for (const group of [["Hull City","Hull"],["Ipswich Town","Ipswich"],["Sheffield United","Sheffield Utd"],["Iberia Tbilisi","Iberia 1999","FC Iberia 1999 Tbilisi"]]) {
  const cleaned=group.map(cleanName);
  for(const name of cleaned)providerAliases.set(name,cleaned);
}
// Current women's club names and transliterations stay in the women's scope.
const womenAliasesByName = new Map<string,string[]>();
for (const group of [["OL Lyonnes","Olympique Lyonnais","Lyon"],["HB Køge","HB Koge"],["Austria Wien","Austria Vienna"],["Häcken","BK Häcken"]]) {
  const cleaned=[...new Set(group.map(cleanName))];
  for(const name of cleaned)womenAliasesByName.set(name,cleaned);
}
const longerAliases = new Map<string,string[]>();
for (const name of aliasesByName.keys()) {
  const enclosing = [...aliasesByName.keys()].filter(other => other !== name &&
    aliasesByName.get(other) !== aliasesByName.get(name) && ` ${other} `.includes(` ${name} `));
  if (enclosing.length) longerAliases.set(name,enclosing);
}
function forms(team:string,includeProviderAliases=true) {
  const name = teamIdentity(team).name;
  if(isWomensTeam(team)&&womenAliasesByName.has(name))return womenAliasesByName.get(name)!;
  return aliasesByName.get(name) ?? (includeProviderAliases?providerAliases.get(name):undefined) ?? [name];
}
export function teamKey(team:string) { return (isWomensTeam(team)?"women:":"")+forms(team,false)[0]; }

export function sameTeam(a: string, b: string) {
  return isWomensTeam(a)===isWomensTeam(b)&&forms(a).includes(teamIdentity(b).name);
}
// Explicit search spellings must not change model identities or stored keys.
const searchOnlyGroups = [
  ["Feyenoord Rotterdam", "Feyenoord"],
  ["Bologna", "Bologna FC", "Bologna FC 1909"],
  ["Mirandés", "CD Mirandés"],
  ["Deportivo", "RC Deportivo", "Dep. A Coruna", "Deportivo La Coruña", "Deportivo de La Coruña"],
  ["Palermo", "Palermo FC", "Palermo F.C."],
  ["Bradford City", "Bradford"],
  ["Bradford Park Avenue", "Bradford (Park Avenue)"],
  ["Al Hazem", "Al Hazm", "Al-Hazem FC", "Al Hazm FC"],
  ["Al Qadsiah", "Al-Qadsiah FC"],
  ["Al Ettifaq", "Ettifaq", "Ettifaq FC", "Al-Ettifaq FC"],
  ["Leicester City", "Leicester"],
  ["Wisła Płock", "Wisla Plock"],
  ["Śląsk Wrocław", "Slask Wroclaw"],
  ["Chrobry Głogów", "Chrobry Glogow"],
  ["Stal Rzeszów", "S. Rzeszow"],
  ["Colón (Santa Fe)", "Colón", "Colón de Santa Fe", "Club Atlético Colón"],
  ["FC Sochaux-Montbéliard", "Sochaux-Montbéliard", "Sochaux", "FCSM"],
  ["Montpellier Hérault SC", "Montpellier HSC", "Montpellier"],
  ["Universitatea Cluj", "U. Cluj"],
  ["CFR Cluj", "CFR 1907 Cluj"],
  ["Real Sociedad II", "Real Sociedad B", "R. Sociedad B", "Sanse"],
  ["RC Celta Fortuna", "Celta Fortuna", "Celta B", "Celta Vigo B"],
].map(group => group.map(cleanName));
const searchOnlyNames = searchOnlyGroups.flat();
function searchTeamForms(team: string) {
  const identity = teamIdentity(team);
  return (!identity.women && searchOnlyGroups.find(group => group.includes(identity.name))) || forms(team);
}
export function teamMentionPosition(text: string, team: string) {
  const identity = teamIdentity(text);
  if (identity.women&&!isWomensTeam(team)) return Infinity;
  const query = " " + identity.name + " ";
  let position = Infinity;
  for (const name of searchTeamForms(team)) {
    if (name.length < 2) continue;
    const token = " " + name + " ";
    const shadows = [...(longerAliases.get(name) ?? []),
      ...searchOnlyNames.filter(other => other !== name && (" " + other + " ").includes(token) &&
        !searchTeamForms(team).includes(other))];
    for (let index=query.indexOf(token);index>=0;index=query.indexOf(token,index+1)) {
      const covered = shadows.some(longer => {
        const enclosing = " " + longer + " ";
        const offset = enclosing.indexOf(token);
        return index>=offset && query.startsWith(enclosing,index-offset);
      });
      if (!covered) {
        position=Math.min(position,index);
        break;
      }
    }
  }
  return position;
}
export function mentionsTeam(text: string, team: string) {
  return Number.isFinite(teamMentionPosition(text,team));
}

const day = 86_400_000;
const turkeyOffset=3*3_600_000;
export const liveWindow = 125 * 60_000;
export function predictionCutoff(fixture:Pick<Fixture,"kickoff"|"dateOnly">,now:number) {
  // An unknown local kickoff could be as early as midnight UTC+14.
  return Math.min(now,Date.parse(fixture.kickoff)-(fixture.dateOnly?14*3_600_000:0));
}
export function liveState(fixture:Fixture,now:number) {
  const state=fixture.live;
  const age=state?now-state.observedAt:Infinity;
  return state&&age>=0&&age<=(state.source==="Manuel"?5*60_000:2*60_000)?state:undefined;
}

export function fixtureStatus(fixture: Fixture, now: number):keyof typeof fixtureStatusLabels {
  const kickoff = Date.parse(fixture.kickoff);
  if(!Number.isFinite(kickoff)||!Number.isFinite(now))return "inconsistent";
  if (fixture.score) return kickoff < now ? "archive" : "inconsistent";
  if (fixture.postponed) return "postponed";
  if (fixture.dateOnly) return kickoff+day>now+turkeyOffset ? "date-only" : "unconfirmed";
  if (kickoff<=now&&now-kickoff<=liveWindow) return liveState(fixture,now)?"live":"live-pending";
  if (kickoff <= now) return "unconfirmed";
  return "upcoming";
}
export const fixtureStatusLabels = {
  archive:"Geçmiş maç", inconsistent:"Tarih ve skor çelişiyor", unconfirmed:"Sonuç bekleniyor", postponed:"Ertelendi",
  live:"Canlı analiz", "live-pending":"Canlı durum bekleniyor", upcoming:"Yaklaşan maç", "date-only":"Başlama saati doğrulanmadı",
} as const;

export type Candidate = {fixture: Fixture; feed: Feed};
export function fixtureCompetition(candidate:Candidate):string{
  const {fixture,feed:{league}}=candidate;
  if(!fixture.promotionPlayoff)return league.name;
  if(league.slug==="NOR_1_eliteserien")return "Eliteserien yükselme elemesi";
  if(league.slug==="SWE_1_allsvenskan")return "İsveç yükselme elemesi";
  return league.name+" yükselme elemesi";
}

function teamFit(query: string, team: string) {
  const names = searchTeamForms(team);
  if (names.includes(query)) return 2;
  return query.length >= 3 && names.some(name => name.split(" ").some(word => word.startsWith(query)) || name.startsWith(query + " ")) ? 1 : 0;
}

export function searchFixtures(query: string, feeds: Feed[], now: number) {
  const identity = teamIdentity(query);
  const phrase = identity.name;
  if (!Number.isFinite(now) || phrase.length < 2 || !/[a-z]/.test(phrase)) return {matches:[], auto:null};
  const iso=query.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  const local=query.match(/\b(\d{2})[./](\d{2})[./](\d{4})\b/);
  const requestedDay=iso?`${iso[1]}-${iso[2]}-${iso[3]}`:local?`${local[3]}-${local[2]}-${local[1]}`:null;
  if(requestedDay&&(!Number.isFinite(Date.parse(requestedDay))||new Date(requestedDay).toISOString().slice(0,10)!==requestedDay))return {matches:[],auto:null};
  // Craiova on its own can name different clubs. Resolve this shorthand only
  // as a dated senior Conference League pair, never as a global team alias.
  const conferenceCraiovaPair=Boolean(requestedDay&&/^kairat(?: almaty)? (?:vs |v |ile )?(?:universitatea |u )?craiova$/u
    .test(teamIdentity(query.replace((iso??local)![0]," ")).name));
  const requestedWomen=identity.women;
  const requestedYouth=normalize(query).match(/\bu\s?(1[5-9]|2[0-3])\b/)?.[1];
  const requestedReserve=/\b(?:ii|reserves|rezerv)\b/.test(phrase);
  const sides = query.split(/\s*(?:[-–—/]|\bvs\.?\b|\bv\b|\bile\b)\s*/iu).map(side=>teamIdentity(side).name);
  const currentDay=new Date(now+turkeyOffset).toISOString().slice(0,10);
  const pairSeparator=/\s(?:[-–—/]|vs\.?|v|ile)\s|[–—]/iu.test(query);
  const mentions = new Map<string,boolean>();
  const teamMentioned = (team:string) => {
    let match = mentions.get(team);
    if (match===undefined) {
      match = mentionsTeam(query,team);
      mentions.set(team,match);
    }
    return match;
  };
  const ranked = feeds.flatMap(feed => feed.fixtures.flatMap(fixture => {
    const status = fixtureStatus(fixture, now);
    const elapsed = Date.parse(fixture.kickoff) - now;
    if (status === "inconsistent" || elapsed > 90 * day || elapsed < -180 * day) return [];
    if(requestedDay&&new Date(Date.parse(fixture.kickoff)+(fixture.dateOnly?0:turkeyOffset)).toISOString().slice(0,10)!==requestedDay)return [];
    const squad=normalize([fixture.home,fixture.away,feed.league.name,feed.league.slug].join(" "));
    if(requestedWomen&&!isWomensTeam([fixture.home,fixture.away,feed.league.name].join(" ")))return [];
    if(requestedYouth&&!new RegExp(`\\bu\\s?${requestedYouth}\\b`).test(squad))return [];
    if(requestedReserve&&!/\b(?:ii|reserves|rezerv)\b/.test(squad))return [];
    const requestedB=[fixture.home,fixture.away].some(team=>searchTeamForms(team).some(name=>(" "+phrase+" ").includes(" "+name+" b ")));
    if(requestedB&&!/\b(?:b|ii|reserves|rezerv)\b/.test(squad))return [];
    let strength = Math.max(teamFit(phrase,fixture.home),teamFit(phrase,fixture.away));
    const datedConferencePair=conferenceCraiovaPair&&feed.league.slug==="UEFA_1_conference-league"&&
      ["kairat","kairat almaty"].includes(teamIdentity(fixture.home).name)&&
      !isWomensTeam(fixture.home)&&sameTeam(fixture.away,"Universitatea Craiova");
    if (datedConferencePair || teamMentioned(fixture.home) && teamMentioned(fixture.away)) {
      strength = 4;
    } else if (sides.length === 2 && sides.every(side => side.length >= 2)) {
      const both = (a: string, b: string) => teamFit(a,fixture.home) * teamFit(b,fixture.away);
      strength = Math.max(strength,both(sides[0],sides[1]),both(sides[1],sides[0]));
    }
    const dayKey=new Date(Date.parse(fixture.kickoff)+(fixture.dateOnly?0:turkeyOffset)).toISOString().slice(0,10);
    const currentPair=strength===4&&dayKey===currentDay&&status!=="postponed";
    const homePosition=pairSeparator&&strength===4?teamMentionPosition(query,fixture.home):Infinity;
    const awayPosition=pairSeparator&&strength===4?teamMentionPosition(query,fixture.away):Infinity;
    const reversed=Number.isFinite(homePosition)&&Number.isFinite(awayPosition)&&awayPosition<homePosition;
    return strength ? [{fixture, feed, status, strength, elapsed, currentPair, reversed}] : [];
  }));
  const rank = {live:4,"live-pending":3,upcoming:2,"date-only":1,archive:0,unconfirmed:0,postponed:0,inconsistent:0};
  // After a two-team fixture kicks off, the next leg must not silently take
  // its place when the current game's final score has not arrived.
  const preferTodaysPair=ranked.some(item=>item.currentPair&&item.elapsed<=0);
  ranked.sort((a,b) => b.strength - a.strength ||
    (preferTodaysPair?Number(b.currentPair)-Number(a.currentPair):0) ||
    (preferTodaysPair&&a.currentPair&&b.currentPair?Number(a.reversed)-Number(b.reversed):0) ||
    rank[b.status] - rank[a.status] ||
    Math.abs(a.elapsed) - Math.abs(b.elapsed));
  const strongest = ranked[0]?.strength;
  const firstRanked=ranked[0];
  const best = ranked.filter(item => item.status!=="postponed" && item.strength===strongest &&
    (preferTodaysPair&&firstRanked.currentPair ? item.currentPair&&item.reversed===firstRanked.reversed :
      (rank[item.status]>0||requestedDay&&strongest===4)&&rank[item.status]===rank[firstRanked.status]));

  const first = best[0];
  const explicitPair = strongest === 4;
  const exactTeam = first && strongest === 2 && [first.fixture.home,first.fixture.away].some(team => teamFit(phrase,team)===2);
  const identicalSearch = (a: Candidate, b: Candidate) => a.feed.league.id === b.feed.league.id &&
    Date.parse(a.fixture.kickoff)===Date.parse(b.fixture.kickoff)&&
    sameTeam(a.fixture.home,b.fixture.home)&&sameTeam(a.fixture.away,b.fixture.away);
  const auto = first && (
    explicitPair && (!first.reversed||Boolean(requestedDay)||Math.abs(first.elapsed)<=12*3600_000) &&
      best.every(item => identicalSearch(first,item)) ||
    exactTeam && best.every(item => identicalSearch(first,item))
  ) ? first : null;
  // A single exact senior club name should open its sole scheduled match today,
  // not leave it hidden among that club’s fixtures on later dates.
  const todaysExactTeam = !auto && strongest===2 && !requestedWomen && !requestedYouth && !requestedReserve
    ? ranked.filter(item=>item.strength===2 && (item.status==="upcoming" || item.status==="live" || item.status==="live-pending") &&
      new Date(Date.parse(item.fixture.kickoff)+turkeyOffset).toISOString().slice(0,10)===currentDay) : [];
  const today = todaysExactTeam[0];
  const uniqueToday = today && todaysExactTeam.every(item=>identicalSearch(today,item)) ? today : null;
  const matches = ranked.slice(0,6).map(({fixture,feed}) => ({fixture,feed}));
  return {matches, auto:auto??uniqueToday};
}

export function formatObservedKickoff(value:unknown) {
  if(typeof value!=="number"||!Number.isFinite(value))return null;
  const date=new Date(value);
  return Number.isFinite(date.getTime())?formatKickoff(date.toISOString()):null;
}

export function formatKickoff(kickoff: string) {
  return new Intl.DateTimeFormat("tr-TR",{
    timeZone:"Europe/Istanbul",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",
  }).format(new Date(kickoff));
}

export function formatHistoryDate(row:Pick<Fixture,"kickoff"|"dateOnly">){return row.dateOnly?new Intl.DateTimeFormat("tr-TR",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(new Date(row.kickoff))+" (saat verisi yok)":formatKickoff(row.kickoff)+" TSİ";}
