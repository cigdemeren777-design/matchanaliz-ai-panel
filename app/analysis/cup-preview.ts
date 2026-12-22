import {sameTeam} from "./fixtures";
import type {Candidate} from "./fixtures";

const cityPreview={
 headline:"Manchester City önde; açıklanacak ilk 11 belirsizliği artırıyor.",
 observations:[
  {label:"Saha ve lig seviyesi",text:"Premier League takımı Manchester City, League One takımı Bradford’u Etihad’da ağırlıyor. Ev sahibi avantajı ve ligler arasındaki seviye farkı City lehine.",source:"Manchester City maç önü",url:"https://live.mancity.com/news/mens/city-v-bradford-match-preview-carabao-cup-15-dec-63932679"},
  {label:"Manchester City’nin son lig maçı",text:"City, Chelsea ile evinde 3–3 berabere kaldı. Maresca kupa maçında rotasyona açık kapı bıraktı.",source:"Manchester City maç raporu",url:"https://www.mancity.com/matchday/fixtures/mens/2026/premier-league/man-city-v-chelsea-12-dec-2026"},
  {label:"Bradford’un son lig maçı",text:"Bradford, AFC Wimbledon’ı 2–1 yendi. City’nin maç önü raporuna göre Bradford hızlı geçişlere dayanan bir oyun oynuyor; rotasyonlu savunmaya karşı bu önemli.",source:"Bradford City maç raporu",url:"https://www.bradfordcityafc.com/news/2026/december/13/duff-praises-mentality-as-bantams-overcome-wimbledon/"},
  {label:"Bradford’un kupa yolu",text:"Bradford, dördüncü turda Peterborough United’ı 2–0 yenerek çeyrek finale çıktı.",source:"Bradford City kupa raporu",url:"https://www.bradfordcityafc.com/news/2026/october/27/bantams-progress-to-quarter-final/"},
 ],
 rule:"Çeyrek final 90 dakikada berabere biterse uzatma oynanmaz; doğrudan seri penaltılara geçilir.",
 ruleSource:"EFL kupa kuralları",
 ruleUrl:"https://www.efl.com/documents/efl-handbook.pdf#page=321",
} as const;

const bolognaPreview={
 headline:"Bologna ev sahibi olarak önde; Palermo’nun kupa performansı maçı açık tutuyor.",
 observations:[
  {label:"Maç ve saha",text:"Serie A ekibi Bologna, Serie B ekibi Palermo’yu Renato Dall’Ara’da ağırlıyor. Kazanan çeyrek finalde Inter ile oynayacak.",source:"Lega Serie A maç önü",url:"https://www.legaseriea.it/coppa-italia/news/bologna-e-palermo-si-giocano-i-quarti-contro-l-inter"},
  {label:"Palermo’nun kupa yolu",text:"Palermo önce Lecce’yi 2–0, ardından Mantova’yı 5–2 yendi. Bunlar kendi sahasındaki sonuçlar; Bologna deplasmanında aynı skor beklentisini göstermez.",source:"Lega Serie A maç önü",url:"https://www.legaseriea.it/coppa-italia/news/bologna-e-palermo-si-giocano-i-quarti-contro-l-inter"},
  {label:"Doğrulanan eksik",text:"Bologna, Juan Miranda’nın hafif kas yorgunluğu nedeniyle kadroda olmadığını duyurdu. Açıklanan maç kadrosu ilk 11 değildir.",source:"Bologna FC kadro duyurusu",url:"https://www.bolognafc.it/i-convocati-per-bologna-palermo/"},
 ],
 rule:"Son 16 turu tek maç. 90 dakika berabere biterse uzatma oynanmaz; doğrudan seri penaltılara geçilir. Bu, maç içinde penaltı verilmesi tahmini değildir.",
 ruleSource:"Coppa Italia kuralları (21.3.5)",
 ruleUrl:"https://images.legaseriea.it/image/private/fl_attachment/prd/aegoankwttfmjaamki5o.pdf#page=93",
} as const;

export function verifiedCupPreview({fixture,feed}:Candidate){
 if(feed.season!==2026||fixture.postponed||fixture.dateOnly||
  Date.parse(fixture.kickoff)!==Date.parse("2026-12-15T20:00:00Z"))return null;
 if(feed.league.slug==="ENG_CUP_efl-cup"&&sameTeam(fixture.home,"Manchester City")&&sameTeam(fixture.away,"Bradford City"))return cityPreview;
 if(feed.league.slug==="ITA_CUP_coppa-italia"&&
  ["Bologna","Bologna FC","Bologna FC 1909"].some(name=>sameTeam(fixture.home,name))&&
  ["Palermo","Palermo FC","Palermo F.C."].some(name=>sameTeam(fixture.away,name)))return bolognaPreview;
 return null;
}
