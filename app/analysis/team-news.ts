import {availabilityGoals} from "./availability";
import {formatKickoff, normalize, sameTeam} from "./fixtures";
import type {Candidate} from "./fixtures";
import {goalForecast} from "./model";
import type {Forecast} from "./model";

export type NewsSource = {name:string; url:string; date:string};
export type Absence = {name:string; reason:string; status:"out"|"doubtful"; source:NewsSource};
export type TeamNews = {
  expected?:{players:string[];source:NewsSource};
  lineup?: {players:string[]; status:"probable"|"confirmed"; source:NewsSource};
  absences:Absence[];
};
export type MatchNews = {home:TeamNews; away:TeamNews};
export const emptyTeamNews:TeamNews = {absences:[]};

const ajans:NewsSource = {name:"Ajansspor",date:"2026-11-07T20:42:00+03:00",
  url:"https://ajansspor.com/haber/besiktas-genclerbirligi-maci-ne-zaman-hangi-kanalda-muhtemel-11ler-sakat-ve-cezalilar-738186"};
const gencler:NewsSource = {name:"Gençlerbirliği SK",date:"2026-11-07",
  url:"https://genclerbirligi.org.tr/haberler/besiktas-maci-hazirliklari-tamamlandi"};
const bundesliga:NewsSource = {name:"Bundesliga",date:"2026-11-07",
  url:"https://www.bundesliga.com/en/bundesliga/news/team-news-line-ups-2026-27-bayern-dortmund-fantasy-20707"};

const out = (name:string,reason:string,source:NewsSource):Absence=>({name,reason,source,status:"out"});
const doubt = (name:string,reason:string,source:NewsSource):Absence=>({name,reason,source,status:"doubtful"});
const probable = (players:string,source:NewsSource):TeamNews["lineup"]=>({players:players.split(", "),status:"probable",source});

const aLeagueNews:NewsSource = {name:"A-Leagues",date:"2026-12-15",
  url:"https://aleagues.com.au/news/ins-and-outs-defender-set-to-return-after-lengthy-injury-lay-off/"};

const snapshots = [
  {league:"aus_1_a-league",kickoff:"2026-12-15T08:30:00Z",home:"Adelaide United FC",away:"Brisbane Roar FC",
    news:{
      home:{absences:[out("Jake Najdovski","Lig yayını maç kadrosunda oynayamayacağını bildirdi.",aLeagueNews),
        out("Ryan White","Lig yayını maç kadrosunda oynayamayacağını bildirdi.",aLeagueNews)]},
      away:{absences:[out("Dimitri Valkanis","Bacak sakatlığı nedeniyle kadro dışında.",aLeagueNews)]},
    }},
  {league:"tr", kickoff:"2026-11-08T18:00:00Z", home:"Beşiktaş", away:"Gençlerbirliği",
    news:{
      home:{
        lineup:probable("Nübel, Taylan, Djalo, Emirhan, Rıdvan, Salih, Olaitan, Orkun, İlhan, Trossard, Vlahovic",ajans),
        absences:[out("Fabio Miretti","Sakatlık bildirimi",ajans),out("Ümit Akdağ","Sakatlık bildirimi",ajans),
          out("Can Keleş","Kadroda beklenmiyor",ajans)],
      },
      away:{
        lineup:probable("İrfan Can, Arda, Metehan, Thalisson, Hamza, Oğulcan, Diabate, Tongya, Traore, Gouveia, Mendes",ajans),
        absences:[out("Dimitrios Goutas","Kulüp kadroda olmayacağını açıkladı",gencler),
          doubt("Kevin Rodrigues","Tedavisi sürüyor, kulüp kadroda beklemiyor",gencler),
          doubt("Pedro Pereira","Tedavisi sürüyor, kulüp kadroda beklemiyor",gencler)],
      },
    }},
  {league:"de", kickoff:"2026-11-08T16:30:00Z", home:"SC Freiburg", away:"1. FC Union Berlin",
    news:{
      home:{
        lineup:probable("Backhaus, Treu, Ginter, Lienhart, Makengo, Eggestein, Engelhardt, Beste, Suzuki, Scherhant, Matanović",bundesliga),
        absences:[out("Muslija","Sakatlık bildirimi",bundesliga),out("Yilmaz","Sağlık nedeniyle eksik",bundesliga),
          doubt("Ogbus","Oynaması belirsiz",bundesliga)],
      },
      away:{
        lineup:probable("Rønnow, Van den Bosch, Friedrich, Khedira, Haberer, Schäfer, Aebischer, Köhn, Imeri, Skarke, Burcu",bundesliga),
        absences:[out("Markgraf","Sakatlık bildirimi",bundesliga),out("Nsoki","Sakatlık bildirimi",bundesliga),
          out("Uduokhai","Cezalı",bundesliga),doubt("Skov","Durumu teyit edilmedi",bundesliga),
          doubt("Ilić","Maç kondisyonu belirsiz",bundesliga)],
      },
    }},
];

export function publishedNews({fixture,feed}:Candidate):MatchNews|null {
  return snapshots.find(row => row.league===feed.league.id && Date.parse(row.kickoff)===Date.parse(fixture.kickoff)
    && sameTeam(row.home,fixture.home) && sameTeam(row.away,fixture.away))?.news ?? null;
}

export function sourceTime(date:string) {
  return Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(date) ? date+"T23:59:59+03:00" : date);
}

export function sourceDate(date:string) {
  return date.length===10 ? date.split("-").reverse().join(".") : formatKickoff(date)+" TSİ";
}

export function sourceUrl(value:string) {
  try {
    const url = new URL(value.trim());
    return url.protocol==="https:" && url.hostname.includes(".") && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function matchNewsLines(team:string, news:TeamNews, section:"all"|"lineup"|"absences"="all") {
  const lines:string[] = [];
  if (section!=="absences") lines.push(news.lineup
    ? `${team} · ${news.lineup.status==="confirmed"?"İlk 11":"Muhtemel 11"} · ${news.lineup.players.join(", ")}. ${news.lineup.source.name}, ${sourceDate(news.lineup.source.date)}.`
    : `${team} için ilk 11 bilgisi bekleniyor.`);
  if (section!=="lineup") lines.push(news.absences.length
    ? `${team} · ${news.absences.map(item=>`${item.name} (${item.status==="out"?"eksik":"belirsiz"}, ${item.reason}, ${item.source.name})`).join(", ")}.`
    : `${team} için kaynaklı eksik kaydı yok. Eksik sayısı bilinmiyor.`);
  return lines;
}

export function lineupChanges(team:TeamNews,cutoff:number) {
  const {lineup,expected}=team;
  if(!expected||lineup?.status!=="confirmed"||lineup.players.length!==11||expected.players.length!==11||
     !(sourceTime(expected.source.date)<sourceTime(lineup.source.date)&&sourceTime(lineup.source.date)<=cutoff))return [];
  const present=new Set(lineup.players.map(normalize));
  const missing=new Set(team.absences.filter(a=>a.status==="out"&&sourceTime(a.source.date)<=cutoff).map(a=>normalize(a.name)));
  if(present.size!==11||new Set(expected.players.map(normalize)).size!==11)return [];
  return expected.players.filter(n=>!present.has(normalize(n))&&!missing.has(normalize(n)));
}

function affectedPlayers(team:TeamNews,cutoff:number) {
  const confirmed = team.lineup?.status==="confirmed" && sourceTime(team.lineup.source.date)<=cutoff
    ? team.lineup.players.map(normalize) : [];
  return [...new Set(team.absences.filter(player=>player.status==="out" && sourceTime(player.source.date)<=cutoff &&
    !confirmed.includes(normalize(player.name))).map(player=>normalize(player.name)))].length;
}

export function squadScenario(base:Forecast,news:MatchNews|null,now:number) {
  if (!news||base.status==="live") return null;
  const cutoff = Math.min(now,Date.parse(base.fixture.kickoff)-1);
  const homeOut = affectedPlayers(news.home,cutoff);
  const awayOut = affectedPlayers(news.away,cutoff);
  const homeChanges=lineupChanges(news.home,cutoff),awayChanges=lineupChanges(news.away,cutoff);
  if (!homeOut&&!awayOut&&!homeChanges.length&&!awayChanges.length) return null;
  const [homeGoals,awayGoals]=availabilityGoals(base.homeGoals,base.awayGoals,homeOut,awayOut,homeChanges.length,awayChanges.length);
  return {homeOut,awayOut,homeChanges,awayChanges,forecast:{...base,...goalForecast(homeGoals,awayGoals,undefined,base.rho,base.halfShare)}};
}
