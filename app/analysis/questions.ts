import {formatHistoryDate, liveState, mentionsTeam, normalize, predictionCutoff, sameTeam} from "./fixtures";
import {decimalOdds} from "./coupon";
import type {couponEstimate} from "./coupon";
import {eventProbability, formatNumber, formatProbability, goalsProbability, isMarket, marketAvailable, marketLabel, marketMentions} from "./model";
import type {Analysis, Forecast, Market} from "./model";
import {emptyTeamNews, matchNewsLines, sourceDate} from "./team-news";
import type {MatchNews, squadScenario} from "./team-news";
import prior from "./prior.json";
import {over} from "./set-pieces";
import {recommendationEvidence} from "./recommendation-evidence";
import {measuredMatchXg} from "./measured-xg";

export type QuestionMatch = {
  analysis:Analysis;
  forecast:Forecast|null;
  news:MatchNews|null;
  scenario:ReturnType<typeof squadScenario>;
};
type Coupon = ReturnType<typeof couponEstimate>;
const pct = formatProbability;
const fullTime = ["home","draw","away"] as const;
const title = ({fixture}:Forecast|Analysis["candidate"]) => fixture.home+" – "+fixture.away;
const knownTeams=[...new Set(Object.values(prior.leagues).flatMap(league=>Object.keys(league.teams)))];
export type QuestionTurn={question:string;answer:string[];contextQuestion:string;fixtureIds:string[];contextLabel:string;answeredAt:number};

export function questionFixtureIds(all:(QuestionMatch|null)[]){return all.flatMap(item=>item?[item.analysis.candidate.fixture.id]:[]).sort();}
export function contextualQuestion(question:string,turns:QuestionTurn[],all:(QuestionMatch|null)[]) {
  const ids=questionFixtureIds(all),q=normalize(question);
  const prior=turns.findLast(turn=>JSON.stringify(turn.fixtureIds)===JSON.stringify(ids));
  if(!prior||!ids.length)return question;
  // Resolve only explicit follow-ups; never append a previous bet to a new market question.
  if(/^(?:peki\s+)?(?:neden|niye|emin misin|biraz ac|bunu acikla|nasil yani|riskleri neler|bunun riski ne)\s*$/.test(q))
    return prior.contextQuestion+" Kaynak, form ve model verileriyle nedenini ve riskleri açıkla.";
  const direction=q.match(/^(?:peki\s+)?(alt|ust)(?: olursa| ne olur)?$/)?.[1];
  const line=prior.contextQuestion.match(/\b(\d{1,2}[.,]5)\b/)?.[1];
  if(direction&&line){
    const scope=questionScope(prior.contextQuestion,all);
    const prefix=scope.length===1?title(scope[0].analysis.candidate):"";
    return `${prefix} ${/\bilk yari\b/.test(normalize(prior.contextQuestion))?"ilk yarı ":""}${line} ${direction==="ust"?"üst":"alt"}`;
  }
  return question;
}

export function formLine(team:string,form:Forecast["homeForm"],limit=5) {
  const rows=form.last.slice(0,limit);
  const stats=rows.map(row=>sameTeam(team,row.home)?row.score:[row.score[1],row.score[0]]);
  const wins=stats.filter(([h,a])=>h>a).length;
  const draws=stats.filter(([h,a])=>h===a).length;
  const gf=stats.reduce((sum,[h])=>sum+h,0);
  const ga=stats.reduce((sum,[,a])=>sum+a,0);
  return `${team} son ${rows.length} lig maçında ${wins} galibiyet, ${draws} beraberlik ve ${rows.length-wins-draws} yenilgi aldı. ${gf} gol attı, ${ga} gol yedi.`;
}

function probabilities(forecast:Forecast, markets:readonly Market[]=fullTime) {
  return markets.map(market=>`${marketLabel(market)} ${pct(eventProbability(forecast,[market]))}`).join(" · ");
}

function askedOdds(question:string) {
  const value=question.match(/\boran(?:[ıi])?\s*(?:[:=]\s*)?(\d{1,4}[.,]\d{1,3})|(\d{1,4}[.,]\d{1,3})\s+oran\b/iu);
  return decimalOdds(value?.[1]??value?.[2]??"");
}

function goalQuote(probability:number,odds:number|null) {
  if (!odds) return "";
  const comparison=Math.abs(probability-1/odds)<1e-8?"eşiğe eşit":probability>1/odds?"eşiğin üzerinde":"eşiğin altında";
  return ` Girilen ${formatNumber(odds)} oranın başabaş eşiği ${pct(1/odds)}. Model olasılığı bu ${comparison}.`;
}

function selectSides(question:string, item:QuestionMatch) {
  const {home,away}=item.analysis.candidate.fixture;
  const text=question.replace(/[’']/g," ");
  const q=normalize(question);
  const homeNamed=mentionsTeam(text,home)||/\b(?:ev sahib\w*|evinde)\b/.test(q);
  const awayNamed=mentionsTeam(text,away)||/\b(?:deplasman\w*|konuk takim\w*)\b/.test(q);
  return homeNamed&&!awayNamed?["home"] as const : awayNamed&&!homeNamed?["away"] as const : ["home","away"] as const;
}

function formatScenario(item:QuestionMatch) {
  const base=item.analysis.forecast;
  if (!base || !item.scenario) return "Bu maçta sayısal eksik senaryosu için maç öncesi hesap ve zamanında bildirilmiş eksik bilgisi gerekiyor.";
  const adjusted=item.scenario.forecast;
  return `Temel gol beklentisi ${formatNumber(base.homeGoals)} – ${formatNumber(base.awayGoals)}. ${item.scenario.homeOut} ev sahibi ve ${item.scenario.awayOut} deplasman eksiği, ayrıca ${item.scenario.homeChanges.length} ev sahibi ve ${item.scenario.awayChanges.length} deplasman ilk 11 değişikliğiyle senaryo ${formatNumber(adjusted.homeGoals)} – ${formatNumber(adjusted.awayGoals)}. Temel · ${probabilities(base)}. Senaryo · ${probabilities(adjusted)}. Bu varsayımsal düzeltme geçmiş maçlarda kalibre edilmedi.`;
}

function matchAnswer(question:string,item:QuestionMatch) {
  const {candidate,reason}=item.analysis;
  const {fixture,feed}=candidate;
  const q=normalize(question);
  const header=title(candidate);
  const sides=selectSides(question,item);
  const lines:string[]=[];
  if (/\bpenalti\w*\b/.test(q) && !/\b(?:penaltici|penaltiyi kim|penaltiyi kimin)\b/.test(q)) {
    return [`${header} · Penaltı olasılığı hesaplanmadı. Maç içinde penaltı verilmesi ve seri penaltılara gidilmesi farklı olaylardır; ikisi için de doğrulanmış model yok.`];
  }
  const lineup=/\b(?:kadro\w*|ilk 11\w*|ilk on bir|muhtemel 11|dizilis|sahaya kim)\b/.test(q);
  const absence=/\b(?:sakat\w*|eksik\w*|cezali\w*|oynayama\w*|oynami\w*|forma giyeme\w*)\b/.test(q);
  const impact=/\b(?:etki\w*|degis\w*|senaryo\w*|olmazsa|yoksa|yans\w*)\b/.test(q);
  if (lineup||absence) {
    const section=lineup&&absence?"all":lineup?"lineup":"absences";
    for (const side of sides) lines.push(...matchNewsLines(fixture[side],item.news?.[side]??emptyTeamNews,section));
  }
  if (item.news&&/\b(?:oyna\w*|forma\w*|durumu|saglik)\b/.test(q)) {
    const words=normalize(question.replace(/[’']/g," "));
    const playerMentioned=(name:string)=>{
      const full=normalize(name);
      const surname=full.split(" ").at(-1)??"";
      return (" "+words+" ").includes(" "+full+" ")||(surname.length>=4&&(" "+words+" ").includes(" "+surname+" "));
    };
    for (const side of sides) {
      const team=item.news[side];
      const listed=team.lineup?.players.find(playerMentioned);
      const player=team.absences.find(entry=>playerMentioned(entry.name));
      if (listed&&team.lineup) lines.push(`${listed}, ${team.lineup.status==="confirmed"?"açıklanan ilk 11’de":"muhtemel ilk 11’de"} görünüyor. ${team.lineup.source.name}, ${sourceDate(team.lineup.source.date)}.`);
      if (player) lines.push(`${player.name} · ${player.status==="out"?"eksik bildirildi":"durumu belirsiz"} · ${player.reason}. ${player.source.name}, ${sourceDate(player.source.date)}.`);
    }
  }
  if (impact&&(lineup||absence||/\bsenaryo\w*\b/.test(q))) lines.push(formatScenario(item));
  if (/\b(?:saat\w*|ne zaman|tarih\w*|hangi lig\w*)\b/.test(q)) {
    lines.push(`${feed.league.name} · ${formatHistoryDate(fixture)}.`);
  }
  if (/\b(?:canli|mac bitti|gercek skor|mac sonucu ne oldu|su an kac)\b/.test(q)) {
    const live=liveState(fixture,Date.now());
    lines.push(live?`Kayıtlı canlı skor ${live.score.join("–")} · ${live.source==="OpenLigaDB"?"yaklaşık ":""}${live.minute}. dakika · ${live.source}.`:fixture.score?`Kaynakta 90 dakika skoru ${fixture.score.join("–")}.`:"Kesin 90 dakika skoru kaynakta bekleniyor.");
  }
  if (/\b(?:aralarin\w*|ikili rekabet|onceki karsilasma\w*|h2h)\b/.test(q)) {
    const cutoff=predictionCutoff(fixture,Date.now());
    const last=feed.fixtures.filter(row=>row.score&&row.regularTimeVerified!==false&&row.id!==fixture.id&&Date.parse(row.kickoff)+(row.dateOnly?48:2)*3_600_000<=cutoff&&
      ((sameTeam(row.home,fixture.home)&&sameTeam(row.away,fixture.away))||(sameTeam(row.home,fixture.away)&&sameTeam(row.away,fixture.home))))
      .sort((a,b)=>b.kickoff.localeCompare(a.kickoff)).slice(0,5);
    lines.push(last.length?`Yüklü sezonun önceki karşılaşmaları · ${last.map(row=>`${formatHistoryDate(row)} ${row.home} ${row.score?.join("–")} ${row.away}`).join(" · ")}.`
      :"Yüklü sezon verisinde bu iki takımın önceki tamamlanmış maçı görünmüyor.");
  }
  const teamGoal=/\b(?:gol atma\w*|gol bulma\w*|gol atar mi|gol bulur mu)\b/.test(q)&&sides.length===1;
  const goalTarget=question.toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"")
    .match(/(?<![\d.,])\b([1-9]|1[0-9])\s*\+?\s+(?:ve\s+)?(?:gol\w*|uzeri|ustu)\b/);
  const picked=marketMentions(question);
  const countKind=/\bkorner\w*\b/.test(q)?"corners":/\bkart\w*\b/.test(q)?"cards":null;
  const firstHalf=/\bilk yari\w*\b/.test(q);
  const countValue=countKind==="corners"?(firstHalf?item.forecast?.setPieces?.cornersFirstHalf:item.forecast?.setPieces?.corners):countKind==="cards"&&!firstHalf?item.forecast?.setPieces?.cards:null;
  const countLine=question.match(/\b(\d{1,2})[.,]5\b/);
  if(countKind){
    if(countValue){
      const term=countKind==="corners"?"korner":"kart adedi";
      lines.push(`${firstHalf?"İlk yarı":"Maç geneli"} ${term} model beklentisi · ${fixture.home} ${formatNumber(countValue.home)}, ${fixture.away} ${formatNumber(countValue.away)}; toplam ${formatNumber(countValue.home+countValue.away)}.`);
      if(countLine){const line=Number(countLine[1])+.5,p=over(countValue.total,line);lines.push(`${String(line).replace(".",",")} ${term} Üst ${pct(p)} · Alt ${pct(1-p)}.`);}
      if(countKind==="cards")lines.push("Bu kart adedi modelidir; İddaa kart puanı veya oynanabilir pazar doğrulaması değildir.");
      lines.push(`Kaynak ${feed.source.name}. Ham sayım modeli olasılıklarıdır; gerçek oran ve kalibre başarı oranı değildir.`);
    }else lines.push(`${firstHalf?"İlk yarı":"Maç geneli"} ${countKind==="corners"?"korner":"kart"} sorusu için bu sohbet bağlamında doğrulanmış sayım verisi yok; ek veri gerekiyor. Diğer paneldeki bağımsız veriler bu yanıta otomatik aktarılmıyor.`);
  }
  if(/\b(?:sut\w*|isabetli sut\w*)\b/.test(q))lines.push("Oyuncu ve isabetli şut geçmişi bu soru bölümüne bağlı değil. Oyuncu tablosundaki veriler olmadan isim veya yüzde üretmiyorum.");
  if(/\b(?:hakem\w*|hava durumu|transfer\w*|sampiyon\w*)\b/.test(q))lines.push("Hakem, hava, transfer veya sezon sonu için gereken güncel veri bu konuşmaya bağlı değil; seçili maçın gol yüzdeleri bu soruya yanıt sayılmaz.");
  if(/\bxg\b/.test(q)){
    const xg=measuredMatchXg(item.analysis.candidate,Date.now());
    lines.push(xg?`Maç xG’si · ${fixture.home} ${formatNumber(xg.values[0])}, ${fixture.away} ${formatNumber(xg.values[1])} · Football-Data.`:
      "Bu maç için şutlardan hesaplanmış kaynak xG değeri bulunamadı.");
  }
  const unsupported=!!countKind||/\b(?:sut\w*|hakem\w*|hava durumu|transfer\w*|xg|sampiyon\w*)\b/.test(q)
    ||(!picked.length&&/\b(?:ilk yari|ikinci yari|handikap\w*)\b/.test(q))
    ||(!teamGoal&&!goalTarget&&/\b(?:gol atar mi|gol bulur mu)\b/.test(q));
  const f=item.forecast;
  const totals=question.match(/\b([0-4])[.,]5\b/);
  if (totals&&/\balt\b/.test(q)&&/\bust\b/.test(q)) {
    picked.push(...[`under-${totals[1]}.5`,`over-${totals[1]}.5`].filter(isMarket));
  } else if (!picked.length&&/\b(?:kg|karsilikli gol)\b/.test(q)) picked.push("btts","no-btts");
  else if (!picked.length&&/\bcifte sans\b/.test(q)) picked.push("1x","x2","12");
  const form=/\b(?:form\w*|son [1-5] mac\w*|son mac\w*|ev performansi|deplasman performansi)\b/.test(q);
  const expected=/\b(?:gol beklenti\w*|beklenen gol\w*|gol ortalama\w*|kac gol bek\w*)\b/.test(q);
  const exact=question.match(/\b(\d{1,2})\s*[-–—]\s*(\d{1,2})\b/);
  const scores=/\b(?:kac kac|skor tahmini|en olasi skor\w*|olasi skor\w*|skor ihtimal\w*|tam skor\w*)\b/.test(q);
  const clean=/\b(?:gol yemez\w*|gol yememe\w*|kalesini kapat\w*|gol yemeden)\b/.test(q);
  const basis=/\b(?:kaynak\w*|orneklem\w*|guven\w*|model nasil|neden favori)\b/.test(q);
  const general=/\b(?:favori\w*|kazan\w*|berabere\w*|beraberlik\w*|tahmin\w*|1x2|sonuc olasilik\w*|ne olur|karsilastir\w*)\b/.test(q);
  const wantsModel=picked.length||form||expected||exact||scores||clean||teamGoal||goalTarget||basis||(general&&!unsupported);
  if (!f) {
    if (wantsModel) lines.push(reason??"Bu maç için hesaplanmış olasılık yok.");
    return lines.length?[header,...lines]:[];
  }
  const formLimit=Number(q.match(/\bson ([1-5]) mac\w*\b/)?.[1]??5);
  if (form) for (const side of sides) lines.push(formLine(fixture[side],side==="home"?f.homeForm:f.awayForm,formLimit));
  if (expected) lines.push(`Beklenen gol · ${fixture.home} ${formatNumber(f.homeGoals)}, ${fixture.away} ${formatNumber(f.awayGoals)}.`);
  if (exact&&!unsupported) {
    const [,home,away]=exact;
    if (Number(home)<=22&&Number(away)<=22) {
      const p=f.distribution.find(score=>score.home===Number(home)&&score.away===Number(away))?.p??0;
      lines.push(`${home}–${away} tam skorunun model olasılığı ${pct(p)}.`);
    }
  } else if (scores) {
    lines.push(`En olası üç skor · ${f.distribution.slice(0,3).map(score=>`${score.home}–${score.away} ${pct(score.p)}`).join(" · ")}.`);
  }
  if (goalTarget&&!unsupported) {
    const goals=Number(goalTarget[1]);
    const odds=askedOdds(question);
    if (sides.length===1) {
      const side=sides[0];
      const atLeast=goalsProbability(f,side,goals);
      const exactly=goalsProbability(f,side,goals,goals);
      const exactOnly=/\b(?:tam|sadece)\s+\d+\s+gol\b/.test(q);
      lines.push(`${fixture[side]} · ${goals}+ gol ${pct(atLeast)}, tam ${goals} gol ${pct(exactly)}.${goalQuote(exactOnly?exactly:atLeast,odds)}`);
    } else if (/\b(?:toplam|mac genelinde|iki takim toplam)\b/.test(q)) {
      const atLeast=goalsProbability(f,"total",goals);
      lines.push(`Maç toplamı · ${goals}+ gol ${pct(atLeast)}, tam ${goals} gol ${pct(goalsProbability(f,"total",goals,goals))}.${goalQuote(atLeast,odds)}`);
    } else {
      lines.push(`${goals}+ gol · ${fixture.home} ${pct(goalsProbability(f,"home",goals))}, ${fixture.away} ${pct(goalsProbability(f,"away",goals))}. Oran karşılaştırması için takım adını veya maç toplamını belirt.`);
    }
  }
  if (clean||(teamGoal&&!goalTarget)) for (const side of sides) {
    const other=side==="home"?"away":"home";
    if (clean) lines.push(`${fixture[side]} gol yemez · ${pct(goalsProbability(f,other,0,0))}.`);
    if (teamGoal&&!goalTarget) {
      const p=goalsProbability(f,side,1);
      lines.push(`${fixture[side]} gol atar · ${pct(p)}.${goalQuote(p,askedOdds(question))}`);
    }
  }
  if (basis) lines.push(f.basis==="national"
    ?`${f.modelName??"Milli takım Poisson · deneysel"}: ${f.leagueSample} doğrulanmış eğitim maçı; ${fixture.home} için ${f.homeSample}, ${fixture.away} için ${f.awaySample} eğitim kaydı (tüm sahalar). Son form/kanıt maçı ${formatHistoryDate({kickoff:f.latestScore,dateOnly:f.latestScoreDateOnly})}. Geçmiş kaynağı ${feed.nationalHistory?.source??"doğrulanmış milli takım arşivi"}. Olasılıklar deneysel ham tahminlerdir; kalibrasyon kanıtı değildir.`
    :f.phaseTeamSample?`${f.modelName}. Lig aşamasında ${f.leagueSample} tamamlanmış maç. ${fixture.home} için ${f.phaseTeamSample[0]}, ${fixture.away} için ${f.phaseTeamSample[1]} iç ve dış saha kaydı kullanıldı. Fikstür ve skor kaynağı ${feed.source.name}.`
    :f.leagueTeamSample?`${f.modelName}. ${f.leagueSample} tamamlanmış lig maçı. ${fixture.home} için ${f.leagueTeamSample[0]}, ${fixture.away} için ${f.leagueTeamSample[1]} iç ve dış saha kaydı kullanıldı. Fikstür ve skor kaynağı ${feed.source.name}.`
    :`${f.modelName??(f.basis==="claude"?"Takım gücü Dixon–Coles":"Poisson · lig ve saha")} modeli: ${f.leagueSample} lig maçı, ${f.homeSample} ev sahibi iç saha ve ${f.awaySample} deplasman dış saha maçı. Son işlenen maç ${formatHistoryDate({kickoff:f.latestScore,dateOnly:f.latestScoreDateOnly})}. Fikstür ve skor kaynağı ${feed.source.name}. Olasılıklar ham tahminlerdir.`);
  const markets=[...new Set(picked)].filter(market=>!unsupported&&marketAvailable(f,market));
  if (!unsupported&&picked.length&&!markets.length) lines.push("Bu seçim için mevcut canlı skor ve devre bilgisi yeterli değil.");
  if (markets.length) {
    lines.push(probabilities(f,markets)+".");
    if(/\b(?:neden\w*|niye|risk\w*|acikla\w*)\b/.test(q))for(const market of markets){
      const evidence=recommendationEvidence(f,market);
      lines.push(`${marketLabel(market)} için eldeki bulgular: ${[...evidence.support,...evidence.contrary].join(" ")}`);
    }
    if (markets.length>1&&/\b(?:ve|birlikte|ayni anda)\b/.test(q)&&!(totals&&/\balt\b/.test(q)&&/\bust\b/.test(q))) {
      lines.push(`Aynı maçta birlikte gerçekleşme olasılığı ${pct(eventProbability(f,markets))}.`);
    }
  } else if (general&&!unsupported&&!impact) lines.push(probabilities(f)+".");
  if (lines.length&&f===item.scenario?.forecast&&wantsModel) lines.push("Hesapta seçili eksik senaryosu kullanıldı.");
  return lines.length?[header,...lines]:[];
}

function questionScope(question:string,all:(QuestionMatch|null)[]) {
  const q=normalize(question);
  const index=/\b(?:ikinci mac\w*|mac 2)\b/.test(q)?1:/\b(?:birinci mac\w*|ilk mac\w*|mac 1)\b/.test(q)?0:null;
  const available=all.filter((item):item is QuestionMatch=>item!==null);
  if (index!==null) return all.slice(index,index+1).filter((item):item is QuestionMatch=>item!==null);
  const text=question.replace(/[’']/g," ");
  const named=available.filter(({analysis:{candidate:{fixture}}})=>mentionsTeam(text,fixture.home)||mentionsTeam(text,fixture.away));
  return named.length?named:available;
}

function outsideTeams(question:string,all:(QuestionMatch|null)[]){
  const available=all.filter((item):item is QuestionMatch=>item!==null);
  const selected=available.flatMap(item=>[item.analysis.candidate.fixture.home,item.analysis.candidate.fixture.away]);
  const catalogue=[...new Set([...knownTeams,...available.flatMap(item=>item.analysis.candidate.feed.fixtures.flatMap(row=>[row.home,row.away]))])];
  // A known person's full name (e.g. Milan Škriniar) is not a new club selection.
  let teamText=normalize(question.replace(/[’']/g," "));
  const people=available.flatMap(item=>item.news?(["home","away"] as const).flatMap(side=>[
    ...(item.news![side].lineup?.players??[]),...item.news![side].absences.map(player=>player.name),
  ]):[]).sort((a,b)=>b.length-a.length);
  for(const person of people){const name=normalize(person);if(name.includes(" "))teamText=(" "+teamText+" ").replaceAll(" "+name+" "," ").trim();}
  const named=catalogue.filter(team=>mentionsTeam(teamText,team)&&!selected.some(other=>sameTeam(team,other)));
  return named.filter((team,index)=>named.findIndex(other=>sameTeam(team,other))===index);
}

export function answerQuestion(question:string, all:(QuestionMatch|null)[],coupon:Coupon,oddsText:string) {
  const q=normalize(question);
  const scope=questionScope(question,all);
  const lines:string[]=[];
  const outside=outsideTeams(question,all);
  if(outside.length)return [`Soruda ${outside.join(", ")} geçiyor; bu takımın doğru tarih ve organizasyondaki maçı seçili değil. Önce o karşılaşmayı seç. Şu an seçili başka maçın yüzdelerini bu takıma aitmiş gibi göstermiyorum.`];
  if (/\b(?:kupon\w*|risk\w*|basabas\w*)\b/.test(q)) {
    if (!coupon) lines.push("Kupon hesabı için maç ve seçimleri kupon alanında eşleştirip hesapla.");
    else {
      const weakest=[...coupon.matches].sort((a,b)=>a.p-b.p)[0];
      const odds=decimalOdds(oddsText);
      lines.push(`Kuponun model olasılığı ${coupon.underflow?"pozitif, ancak sayısal gösterim sınırının altında; tam sıfır olarak yorumlanmamalı":pct(coupon.p)}. En düşük maç grubu ${title(weakest.forecast)} · ${pct(weakest.p)}.`);
      if (coupon.matches.length>1) lines.push("Farklı maçlar bağımsız kabul edildi.");
      if (odds) lines.push(`Girdiğin ${formatNumber(odds)} oran için başabaş eşiği ${pct(1/odds)}.`);
    }
  }
  if (!scope.length) return lines.length?lines:["Yanıtı maçla ilişkilendirebilmem için önce bir karşılaşma seç."];
  lines.push(...scope.flatMap(item=>matchAnswer(question,item)));
  return lines.length?lines:["Bu soruyu bağlı maç verileriyle eşleştiremedim. Bu bölüm genel amaçlı bir dil modeli değil; seçili maçın hesaplarını ve kaynakta bulunan olguları kullanıyor. Hangi takım, istatistik veya tercihi kastettiğini belirtirsen mevcut verileri karşılaştırabilirim."];
}

export function questionPrompt(question:string,all:(QuestionMatch|null)[],coupon:Coupon,odds:string) {
  const outside=outsideTeams(question,all);
  if(outside.length)return `Sorulan ${outside.join(", ")} için doğru karşılaşma panelde seçili değil. Bu soruya ait doğrulanmış maç verisi aktarılmadı. Seçili başka takımın verisini bu takıma mal etme.\nSoru: ${question.trim()}`;
  const facts=questionScope(question,all).flatMap(item=>{
    const {fixture,feed}=item.analysis.candidate;
    const f=item.forecast;
    const sources=[...new Set([feed.source.url,...(["home","away"] as const).flatMap(side=>{
      const news=item.news?.[side];
      return news?[news.lineup?.source.url,...news.absences.map(player=>player.source.url)].filter(Boolean):[];
    })])];
    return [title(item.analysis.candidate),`${feed.league.name} · ${formatHistoryDate(fixture)}`,
      ...(f?[`Seçili model · ${probabilities(f)}. Beklenen goller ${formatNumber(f.homeGoals)} – ${formatNumber(f.awayGoals)}.`,
        formLine(fixture.home,f.homeForm),formLine(fixture.away,f.awayForm),
        `Ev sahibi 1+ gol ${pct(goalsProbability(f,"home",1))}. Deplasman 1+ gol ${pct(goalsProbability(f,"away",1))}.`,
        `Olası skorlar · ${f.distribution.slice(0,5).map(score=>`${score.home}–${score.away} ${pct(score.p)}`).join(", ")}.`]:
        [item.analysis.reason??"Model sonucu yok."]),
      ...(item.news?[...matchNewsLines(fixture.home,item.news.home),...matchNewsLines(fixture.away,item.news.away)]:[]),
      ...(item.scenario?[formatScenario(item)]:[]),
      ...sources];
  });
  if (coupon) facts.push(`Kuponun model olasılığı ${pct(coupon.p)}. Girilen toplam oran ${decimalOdds(odds)??"yok"}.`);
  return ["Aşağıdaki MatchAnaliz verisini kullanarak sorumu Türkçe yanıtla. Belirsizlikleri ayır ve kaynakta olmayan bir bilgiyi kesinmiş gibi verme.",
    ...facts,"Sorumu yanıtla",question.trim()].join("\n");
}
