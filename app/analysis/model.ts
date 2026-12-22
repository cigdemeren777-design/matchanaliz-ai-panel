import {formSample,formHalfShare} from "./form-window";
import {nationsLeagueId} from "./nations-source";
import {internationalCodes} from "./international-catalog";
import {nationalRates} from "./national-model";
import {womensGoalRates} from "./womens-model";
import {isWomensLeague} from "./womens-catalog";
import {championsLeagueAllVenueModel,championsLeaguePhaseModel,championsLeagueSlug} from "./champions-league";
import {europeanLeaguePhaseFor,hasPreviousEuropeanRound} from "./european-league-phase";
import {fixtureStatus, liveState, normalize, predictionCutoff, sameTeam} from "./fixtures";
import type {Candidate, Fixture, LiveState, Score} from "./fixtures";
import {goalRates, lowScoreRho} from "./ratings";
import {calibratedLeagueRates, leagueGoalCalibrationName} from "./league-goal-calibration";
import {firstLeagueReady} from "./matched-history";
import {pastStrength,strengthGoalRates,strengthModelName} from "./past-strength";
import type {StrengthContext} from "./past-strength";
import {strengthSetPieces} from "./strength-counts";
import {setPieceForecast} from "./set-pieces";
import type {SetPieceForecast} from "./set-pieces";

import {marketById,isMarket} from "./score-markets";
import type {Market} from "./score-markets";
export {markets,isMarket,marketLabel} from "./score-markets";
export type {Market} from "./score-markets";

type ScoredFixture = Fixture & {score:[number,number]};
type ScoreProbability = {home:number; away:number; p:number};
type Form = {last: ScoredFixture[]; wins:number; draws:number; losses:number; gf:number; ga:number};

export type Forecast = Candidate & {
  status: "upcoming" | "archive" | "live";
  leagueSample: number;
  homeSample: number;
  awaySample: number;
  latestScore: string;
  latestScoreDateOnly?:boolean;
  homeForm: Form;
  awayForm: Form;
  venueGoals:{home:Score|null;away:Score|null};
  homeGoals: number;
  awayGoals: number;
  distribution: ScoreProbability[];
  periods?:[GoalProcess,GoalProcess];
  live?:LiveState;
  rho?:number;
  halfShare?:number;
  halfScoreSample?:number;
  basis?:"claude"|"poisson"|"national";
  modelName?:string;
  phaseTeamSample?:Score;
  leagueTeamSample?:Score;
  ratingBasis?:"history"|"season";
  goalCalibration?:typeof leagueGoalCalibrationName|typeof strengthModelName;
  strength?:StrengthContext & {previousGoals:Score;previousHalfShare:number};
  setPieces?:SetPieceForecast|null;
};
export type Analysis = {candidate:Candidate; forecast:Forecast | null; reason?:string};

const day = 86_400_000;
const minDuration = 120 * 60_000;
const shrink = 5;

export function scoredBy(fixture: Fixture, cutoff: number): fixture is ScoredFixture {
  return !!fixture.score && !fixture.live && !fixture.postponed && !fixture.promotionPlayoff && !fixture.knockoutStage && fixture.regularTimeVerified!==false &&
    Date.parse(fixture.kickoff) + (fixture.dateOnly?2*day:minDuration) <= cutoff &&
    (!fixture.scoreObservedAt || Date.parse(fixture.scoreObservedAt) <= cutoff);
}

function averages(matches: ScoredFixture[], prior?: [number,number]): [number,number] {
  const n = prior ? shrink : 0;
  let home = n * (prior?.[0] ?? 0);
  let away = n * (prior?.[1] ?? 0);
  for (const {score} of matches) {
    home += score[0];
    away += score[1];
  }
  const size = matches.length + n;
  return [home / size,away / size];
}

function allVenueTeamRates(matches:ScoredFixture[],team:string,league:Score) {
  // Chosen on 2024/25 league-phase matches with insufficient venue data.
  // Each goal is scaled by the league mean for the side that scored it.
  const prior=10;
  const totals={attack:prior,defence:prior,matches:0};
  for (const row of matches) {
    const home=sameTeam(row.home,team),away=sameTeam(row.away,team);
    if (home===away) continue;
    const side=home?0:1,opponent=1-side;
    totals.attack+=row.score[side]/league[side];
    totals.defence+=row.score[opponent]/league[opponent];
    totals.matches++;
  }
  const weight=totals.matches+prior;
  return {attack:totals.attack/weight,defence:totals.defence/weight,matches:totals.matches};
}

function recentForm(rows: ScoredFixture[], team: string): Form {
  const last = rows.filter(row => sameTeam(row.home,team) || sameTeam(row.away,team)).slice(0,5);
  const form = {last,wins:0,draws:0,losses:0,gf:0,ga:0};
  for (const match of last) {
    const [forTeam,against] = sameTeam(match.home,team) ? match.score : [match.score[1],match.score[0]];
    form.gf += forTeam;
    form.ga += against;
    if (forTeam > against) form.wins++;
    else if (forTeam === against) form.draws++;
    else form.losses++;
  }
  return form;
}

function poisson(lambda: number) {
  const probabilities = [Math.exp(-lambda)];
  for (let goals = 1; goals <= 22; goals++) {
    probabilities.push(probabilities[goals-1] * lambda / goals);
  }
  return probabilities;
}

type GoalProcess={rates:Score;offset:Score};

function lowScoreWeight(h:number,a:number,homeRate:number,awayRate:number,rho:number) {
  if (!rho||h>1||a>1) return 1;
  if (h===0&&a===0) return 1-homeRate*awayRate*rho;
  if (h===0) return 1+homeRate*rho;
  if (a===0) return 1+awayRate*rho;
  return 1-rho;
}

export function scoreDistribution(homeGoals: number, awayGoals: number, offset:Score=[0,0],rho=0) {
  const home = poisson(homeGoals);
  const away = poisson(awayGoals);
  const cells = home.flatMap((homeP,h) => away.map((awayP,a) => ({home:h+offset[0],away:a+offset[1],p:homeP * awayP * lowScoreWeight(h,a,homeGoals,awayGoals,rho)})));
  const sum = cells.reduce((total,cell) => total + cell.p,0);
  return cells.map(cell => ({...cell,p:cell.p / sum})).sort((a,b) => b.p-a.p);
}

// Keep the pre-match goal split aligned with the shared Python score engine.
const firstHalfShare = 0.44;

export function goalForecast(homeRate:number,awayRate:number,live?:LiveState,rho=0,halfShare=firstHalfShare) {
  const segment=(fraction:number,offset:Score=[0,0]):GoalProcess=>({rates:[homeRate*fraction,awayRate*fraction],offset});
  const minute=live?.minute??0;
  const firstRemaining=halfShare*Math.max(0,45-minute)/45;
  const secondRemaining=(1-halfShare)*Math.max(0,90-Math.max(45,minute))/45;
  let periods:[GoalProcess,GoalProcess]|undefined;
  if (!live) periods=[segment(firstRemaining),segment(secondRemaining)];
  else if (minute<45&&!live.halfTime) periods=[segment(firstRemaining,live.score),segment(secondRemaining)];
  else if (live.halfTime&&minute>=45) {
    const [h,a]=live.halfTime;
    periods=[segment(0,live.halfTime),segment(secondRemaining,[live.score[0]-h,live.score[1]-a])];
  }
  const remaining=firstRemaining+secondRemaining;
  const offset:Score=live?.score??[0,0];
  return {homeGoals:homeRate*remaining+offset[0],awayGoals:awayRate*remaining+offset[1],
    distribution:scoreDistribution(homeRate*remaining,awayRate*remaining,offset,live?0:rho),periods,live,rho:live?0:rho,halfShare};
}

export function calculateForecast(candidate: Candidate, now: number): Analysis {
  const {fixture,feed} = candidate;
  const fixtureState = fixtureStatus(fixture,now);
  const status = fixtureState==="date-only" ? "upcoming" : fixtureState;
  const unavailable = (reason: string): Analysis => ({candidate,forecast:null,reason});
  if(fixture.promotionPlayoff)return unavailable("Bu karşılaşma yükselme elemesi. Ayrı bir eleme modeli için yeterli veri doğrulanmadı.");
  if(fixture.knockoutStage)return unavailable("Bu karşılaşma lig elemesi. Ayrı bir eleme modeli için yeterli veri doğrulanmadı.");
  if (status === "postponed") return unavailable("Karşılaşma ertelendi. Eski tarih için tahmin hesaplanmıyor.");
  if (status === "inconsistent") return unavailable("Fikstür tarihi ile kaynak skoru çelişiyor.");
  if(isWomensLeague(feed.league.slug)){
    if(status!=="upcoming"&&status!=="archive")return unavailable("Kadınlar Şampiyonlar Ligi için doğrulanmış maç öncesi geçmişi bekleniyor; canlı gol modeli bağlı değil.");
    const rates=womensGoalRates(feed,fixture.home,fixture.away,predictionCutoff(fixture,now));
    if(!rates)return unavailable("Kadınlar Şampiyonlar Ligi gol analizi için yeterli, güncel ve doğrulanmış 90 dakika geçmişi bulunamadı. Erkek takımlarının verileri kullanılmadı.");
    return {candidate,forecast:{...candidate,status,basis:"poisson",modelName:rates.model,
      leagueSample:rates.leagueSample,homeSample:rates.homeSample,awaySample:rates.awaySample,latestScore:rates.latestScore,
      homeForm:recentForm(rates.history,fixture.home),awayForm:recentForm(rates.history,fixture.away),
      venueGoals:{home:averages(rates.homeVenue),away:averages(rates.awayVenue).reverse() as [number,number]},
      ...goalForecast(rates.homeGoals,rates.awayGoals),periods:undefined,halfShare:undefined,setPieces:null}};
  }
  if(Object.hasOwn(internationalCodes,feed.league.slug)&&feed.nationalHistory){
    if(status!=="upcoming"&&status!=="archive")return unavailable("Milli takımın deneysel modeli maç öncesi içindir; doğrulanmış canlı model bağlı değil.");
    if(typeof fixture.neutral!=="boolean")return unavailable("Milli takım maçının saha / tarafsız saha bilgisi doğrulanamadı; yüzdesi hesaplanmadı.");
    const cutoff=predictionCutoff(fixture,now),rates=nationalRates(feed.nationalRecords??[],fixture.home,fixture.away,cutoff,fixture.neutral);
    if(!rates)return unavailable("Milli takım tahmini için yeterli, güncel ve doğrulanmış 90 dakika geçmişi bulunamadı. Yetersiz veriyle yüzde üretilmedi.");
    const forms=[...new Map([...rates.homeLast,...rates.awayLast].map(row=>[row.id,row])).values()].sort((a,b)=>b.kickoff.localeCompare(a.kickoff));
    const homeForm=recentForm(forms,fixture.home),awayForm=recentForm(forms,fixture.away);
    return {candidate,forecast:{...candidate,status,basis:"national",modelName:rates.model,leagueSample:rates.leagueSample,homeSample:rates.homeSample,awaySample:rates.awaySample,
      latestScore:forms[0].kickoff,latestScoreDateOnly:forms[0].dateOnly??false,homeForm,awayForm,venueGoals:{home:[homeForm.gf/homeForm.last.length,homeForm.ga/homeForm.last.length],away:[awayForm.gf/awayForm.last.length,awayForm.ga/awayForm.last.length]},
      ...goalForecast(rates.home,rates.away),periods:undefined,halfShare:undefined,setPieces:null}};
  }
  if(!firstLeagueReady(feed,fixture,predictionCutoff(fixture,now)))return unavailable("Bu 1. Lig maçı için başlama saati ve model geçmişi birlikte doğrulanamadı.");
  if (feed.league.forecastUnsupported) return unavailable(feed.league.forecastUnsupported);
  if (status === "live" && (fixture.live?.minute??0)>=90) return unavailable("Uzatma dakikaları oynanıyor; 90 dakika sonucu henüz kesinleşmedi.");
  if (status === "unconfirmed") return unavailable("Maçın kesin skoru kaynakta bekleniyor.");
  if (status === "live-pending") return unavailable("Canlı skor veya dakika bekleniyor. Skoru ve dakikayı aşağıdan girebilirsin.");
  const championsPhase = feed.league.slug===championsLeagueSlug && fixture.championsLeaguePhase===true;
  const europeanPhase = fixture.europeanLeaguePhase===true ? europeanLeaguePhaseFor(feed.league.slug) : undefined;
  const leaguePhase = championsPhase || !!europeanPhase;
  if (feed.league.cup && !leaguePhase) return unavailable("Kupa fikstürü bulundu. Bu kaynak normal süre skorunu uzatma ve penaltılardan ayrı doğrulamadığı için kupon olasılığı hesaplanmıyor.");

  const cutoff = predictionCutoff(fixture,now);
  const nations = feed.league.id===nationsLeagueId;
  const minLeague = nations ? (fixture.division==="LD" ? 4 : 12) : 30;
  const minVenue = nations ? 1 : leaguePhase ? 2 : 3;
  const freshness = nations ? 90 : 28;
  const history = feed.fixtures.filter((row): row is ScoredFixture => row.id !== fixture.id &&
    (!championsPhase || row.championsLeaguePhase===true && row.regularTimeVerified===true) &&
    (!europeanPhase || row.europeanLeaguePhase===true && row.regularTimeVerified===true) &&
    (!nations||!!fixture.division&&row.division===fixture.division) && scoredBy(row,cutoff))
    .sort((a,b) => b.kickoff.localeCompare(a.kickoff));
  const latest = history[0]?.kickoff;
  if (history.length < minLeague) return unavailable(`Model için aynı lig seviyesinde en az ${minLeague} tamamlanmış maç gerekiyor.`);
  if (cutoff-Date.parse(latest)>freshness*day&&!(leaguePhase&&hasPreviousEuropeanRound(feed.league.slug,latest,fixture.kickoff))) {
    return unavailable(`Kaynağın son tamamlanmış maçı ${freshness} günden eski. Güncel tahmin için veri bekleniyor.`);
  }

  const homeTeam = history.filter(row => sameTeam(row.home,fixture.home));
  const awayTeam = history.filter(row => sameTeam(row.away,fixture.away));
  const venueReady=homeTeam.length>=minVenue&&awayTeam.length>=minVenue;
  const usePhaseTeamHistory=!venueReady&&leaguePhase&&!fixture.neutral;
  const useLeagueTeamHistory=!venueReady&&!nations&&!feed.league.cup&&!fixture.neutral;
  if (!venueReady&&!usePhaseTeamHistory&&!useLeagueTeamHistory) {
    return unavailable(`Her takım için ilgili ev veya deplasman koşulunda en az ${minVenue} tamamlanmış maç gerekiyor.`);
  }
  const league = averages(history);
  if (league.some(goals => goals <= 0)) return unavailable("Lig skorlarının dağılımı hesaplamaya uygun değil.");
  const useAllVenues=usePhaseTeamHistory||useLeagueTeamHistory;
  const homePhase=useAllVenues?allVenueTeamRates(history,fixture.home,league):null;
  const awayPhase=useAllVenues?allVenueTeamRates(history,fixture.away,league):null;
  const teamSample:Score|null=homePhase&&awayPhase?[homePhase.matches,awayPhase.matches]:null;
  if (usePhaseTeamHistory&&teamSample&&Math.min(...teamSample)<3) {
    return unavailable(`Her takım için mevcut ${europeanPhase?.name??"Şampiyonlar Ligi"} lig aşamasında en az üç tamamlanmış maç gerekiyor.`);
  }
  if (useLeagueTeamHistory&&teamSample&&Math.min(...teamSample)<5) {
    return unavailable("İç veya dış saha örneklemi yetersiz. Yedek gol hesabı için her takımın ligde toplam en az beş tamamlanmış maçı gerekiyor.");
  }
  const home = averages(homeTeam,league);
  const away = averages(awayTeam,league);
  const homeVenue = homeTeam.length?averages(homeTeam):null;
  const awayVenue = awayTeam.length?averages(awayTeam):null;
  const homeGoals = Math.min(6, homePhase&&awayPhase?league[0]*homePhase.attack*awayPhase.defence:home[0]*away[0]/league[0]);
  const awayGoals = Math.min(6, homePhase&&awayPhase?league[1]*awayPhase.attack*homePhase.defence:away[1]*home[1]/league[1]);
  const teamMatches=(team:string)=>history.filter(row=>sameTeam(row.home,team)||sameTeam(row.away,team)).length;
  // Live conditioning must keep the same pre-match scoring rates. Switching to
  // venue averages at kickoff would change the model without new match evidence.
  const ratings=!nations && !leaguePhase && !useLeagueTeamHistory &&
    teamMatches(fixture.home)>=6 && teamMatches(fixture.away)>=6
    ? goalRates(history,fixture.home,fixture.away,feed.league.slug,cutoff) : null;
  const setPieces=status!=="live"?setPieceForecast(history.flatMap(row=>row.counts&&(!row.statisticsObservedAt||row.statisticsObservedAt<=cutoff)?[{
    ...row.counts,kickoff:row.kickoff,date:row.kickoff.slice(0,10),time:row.kickoff.slice(11,16),home:row.home,away:row.away,
  }]:[]),fixture.home,fixture.away,fixture.kickoff,feed.league.slug):null;
  const halves=history.filter(row=>row.halfScore&&(!row.statisticsObservedAt||row.statisticsObservedAt<=cutoff));
  const [early,full]=halves.reduce(([first,total],row)=>[
    first+row.halfScore![0]+row.halfScore![1],total+row.score[0]+row.score[1],
  ],[0,0]);
  const halfShare=halves.length>=30?Math.max(.25,Math.min(.65,(early+50*firstHalfShare)/(full+50))):firstHalfShare;
  const calibrated=ratings&&!fixture.neutral?calibratedLeagueRates(feed.league.slug,cutoff,ratings.home,ratings.away):null;
  const effectiveHalfShare=calibrated&&ratings
    ? halfShare*(ratings.home+ratings.away)/(calibrated[0]+calibrated[1]) : halfShare;
  const baseline:Score=calibrated??[ratings?.home??homeGoals,ratings?.away??awayGoals];
  const context=pastStrength(candidate,cutoff);
  const rates=context&&strengthGoalRates(context,baseline);
  const [homeRate,awayRate]=rates?.goals??baseline;
  return {candidate,forecast:{
    ...candidate,status,setPieces:rates&&context&&status!=="live"?strengthSetPieces(candidate,cutoff,rates.goals,context,setPieces):setPieces,
    basis:ratings?"claude":"poisson",ratingBasis:ratings?.basis,leagueSample:history.length,latestScore:latest,latestScoreDateOnly:history[0]?.dateOnly,
    ...(championsPhase?{modelName:homePhase&&awayPhase?championsLeagueAllVenueModel:championsLeaguePhaseModel}:{}),
    ...(europeanPhase?{modelName:`${europeanPhase.name} lig aşaması Poisson${homePhase&&awayPhase?" · iç ve dış saha":""} · deneysel`}:{}),
    ...(teamSample&&usePhaseTeamHistory?{phaseTeamSample:teamSample}:{}),
    ...(teamSample&&useLeagueTeamHistory?{leagueTeamSample:teamSample,modelName:"Poisson · iç ve dış saha geçmişi"}:{}),
    homeSample:homeTeam.length,awaySample:awayTeam.length,halfScoreSample:halves.length,
    homeForm:recentForm(history,fixture.home),awayForm:recentForm(history,fixture.away),
    venueGoals:{home:homeVenue,away:awayVenue?[awayVenue[1],awayVenue[0]]:null},
    ...(calibrated?{goalCalibration:leagueGoalCalibrationName,modelName:leagueGoalCalibrationName}:{}),
    ...(rates&&context?{goalCalibration:strengthModelName,modelName:strengthModelName,
      strength:{...context,previousGoals:baseline,previousHalfShare:effectiveHalfShare}}:{}),
    ...goalForecast(homeRate,awayRate,liveState(fixture,now),ratings?lowScoreRho:0,rates?formHalfShare(rates.goals,rates.halfShare,ratings?lowScoreRho:0,formSample(feed.league.slug,"half",fixture,feed.fixtures,cutoff)):effectiveHalfShare),
    ...(leaguePhase && halves.length<30 ? {periods:undefined,halfShare:undefined} : {}),
  }};
}

export function outcomeMatches(market: Market, h: number, a: number) {
  const rule=marketById.get(market);
  return rule?.segment==="full"&&rule.test([h,a]);
}

export function goalsProbability(forecast:Forecast, side:"home"|"away"|"total", min:number, max=Infinity) {
  return Math.min(1,forecast.distribution.reduce((sum,score)=>{
    const goals=side==="total"?score.home+score.away:score[side];
    return goals>=min&&goals<=max?sum+score.p:sum;
  },0));
}

export function marketAvailable(forecast:Forecast,market:Market) {
  const segment=marketById.get(market)?.segment;
  return segment==="full"||segment==="rest"&&!!forecast.live||
    !!forecast.periods&&(segment==="first"||segment==="second"||segment==="combined");
}

export function firstHalfScores(forecast:Forecast) {
  if (!forecast.periods) return null;
  const [first,second]=forecast.periods;
  const scores=scoreDistribution(...first.rates,first.offset);
  if (!forecast.rho) return scores;
  const h=poisson(second.rates[0]), a=poisson(second.rates[1]);
  for (const cell of scores) {
    let adjustment=0;
    for (let x=0;x<=1-cell.home;x++) for (let y=0;y<=1-cell.away;y++) {
      adjustment+=h[x]*a[y]*(lowScoreWeight(cell.home+x,cell.away+y,forecast.homeGoals,forecast.awayGoals,forecast.rho)-1);
    }
    cell.p*=1+adjustment;
  }
  const total=scores.reduce((sum,cell)=>sum+cell.p,0);
  return scores.map(cell=>({...cell,p:cell.p/total})).sort((a,b)=>b.p-a.p);
}

export function eventProbability(forecast: Forecast, selections: Market[]) {
  if (!selections.every(id=>marketAvailable(forecast,id))) return NaN;
  const rules=selections.map(id=>marketById.get(id)!);
  const liveScore:Score=forecast.live?.score??[0,0];
  const testFull=(full:Score)=>rules.every(rule=>rule.segment==="full"?rule.test(full):
    rule.segment==="rest"?rule.test([full[0]-liveScore[0],full[1]-liveScore[1]]):true);
  if (rules.every(rule=>rule.segment==="full"||rule.segment==="rest")) {
    return Math.min(1,forecast.distribution.reduce((sum,cell)=>testFull([cell.home,cell.away])?sum+cell.p:sum,0));
  }
  if (rules.every(rule=>rule.segment==="first")) {
    return firstHalfScores(forecast)!.reduce((sum,cell)=>rules.every(rule=>rule.test([cell.home,cell.away]))?sum+cell.p:sum,0);
  }
  const [first,second]=forecast.periods!.map(({rates,offset})=>scoreDistribution(...rates,offset).filter(cell=>cell.p>0));
  let probability=0,total=0;
  for (const x of first) for (const y of second) {
    const a:Score=[x.home,x.away], b:Score=[y.home,y.away], full:Score=[a[0]+b[0],a[1]+b[1]];
    const weight=x.p*y.p*lowScoreWeight(...full,forecast.homeGoals,forecast.awayGoals,forecast.rho??0);
    total+=weight;
    if (testFull(full)&&rules.every(rule=>rule.segment==="first"?rule.test(a):rule.segment==="second"?rule.test(b):
      rule.segment==="combined"?rule.combined!(a,b,full):true)) probability+=weight;
  }
  return Math.min(1,probability/total);
}

export {formatPercent as formatProbability} from "../../lib/probability";
export function formatNumber(value: number, digits=2) {
  return new Intl.NumberFormat("tr-TR",{maximumFractionDigits:digits,minimumFractionDigits:digits}).format(value);
}

const marketText = (value:string) => value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu,"").replaceAll("ı","i");
const totalLabel = /\balt(?:\s*\/\s*|\s+)ust\b/;
const totalHeading = new RegExp(String.raw`\b(ms|mac sonucu|cs|cifte sans|kg|karsilikli gol)\s+ve\s+${totalLabel.source}`);
const labeledTotal = new RegExp(
  String.raw`(?:${totalLabel.source}\s+(\b\d+[.,]5\b)|(\b\d+[.,]5\b)\s+${totalLabel.source})` +
  /(?:\s*[:=]\s*|\s+)(alt|ust)\b(?!\s*(?:(?:[/,–-]|ve(?:ya)?|ya\s+da)\s*)?(?:alt|ust)\b)/.source,
  "g",
);
const periodMarker = /\b(ilk yari|iy|ikinci yari|2\.? yari|ms|mac sonucu)\b/g;

export function hasCombinedTotalHeading(text:string) {
  return totalHeading.test(marketText(text));
}

export function hasGoalTotalHeading(text:string) {
  return totalLabel.test(marketText(text));
}

export function marketMentions(text: string): Market[] {
  const raw=marketText(text).replace(/\b1\.?\s+yari\b/g,"ilk yari");
  const words = normalize(raw);
  const resultId=(pick:string)=>pick==="1"?"home":pick==="2"?"away":"draw";
  const firstAndFull=words.match(/\b(?:iy ms|ilk yari mac sonucu)\s+([1x2])\s+([1x2])\b/);
  if (firstAndFull) return [`htft-${resultId(firstAndFull[1])}-${resultId(firstAndFull[2])}`];
  const segment=/\b(?:ilk yari|iy)\b/.test(words)?"iy-":/\b(?:ikinci yari|2 yari)\b/.test(words)?"2y-":"";
  const handicap=raw.match(/\bhandikap(?:li)?(?:\s+mac)?(?:\s+sonucu)?\s*\(?([0-3])\s*:\s*([0-3])\)?\s*[:=]\s*([1x2])\b/);
  if (handicap) return [`${segment}hcp-${handicap[1]}-${handicap[2]}-${resultId(handicap[3])}`].filter(isMarket);
  const heading=totalHeading.exec(raw);
  if (heading) {
    const selection=raw.slice(heading.index+heading[0].length);
    const pick=selection.match(/^\s+(\d+[.,]5)\s*[:=]?\s*(1x|x2|12|[1x2]|var|yok|evet|hayir)\s+ve\s+(alt|ust)\b/);
    if (!pick||segment||/^\s*(?:[/,–-]\s*|ve\s+)?(?:alt|ust)\b/.test(selection.slice(pick[0].length))) return [];
    const [,line,choice,direction]=pick;
    const kind=heading[1];
    let id="";
    if ((kind==="ms"||kind==="mac sonucu")&&/^[1x2]$/.test(choice)) id=resultId(choice);
    else if ((kind==="cs"||kind==="cifte sans")&&/^(?:1x|x2|12)$/.test(choice)) id=choice;
    else if ((kind==="kg"||kind==="karsilikli gol")&&/^(?:var|yok|evet|hayir)$/.test(choice)) {
      id=choice==="var"||choice==="evet"?"btts":"no-btts";
    }
    return id?[`${id}-total-${direction==="alt"?"under":"over"}-${line.replace(",",".")}`].filter(isMarket):[];
  }
  const halves=words.match(/\b(ev sahibi|deplasman)(?:\s+en az bir)?\s+yari kazanir evet\b/);
  if (halves) return [`${halves[1]==="ev sahibi"?"home":"away"}-wins-either-half`];
  const teamGoal=raw.match(/\b(ev sahibi|deplasman)\s+(?:en az\s+([1-5])|([1-5])\s*\+)\s*gol\b/);
  if (teamGoal) return [`${segment}${teamGoal[1]==="ev sahibi"?"home":"away"}-over-${Number(teamGoal[2]??teamGoal[3])-.5}`].filter(isMarket);
  const exact=raw.match(/\b(?:mac skoru|dogru skor|tam skor)\s*[:=]?\s*([0-6])\s*[-–—:]\s*([0-6])\b/);
  if (exact&&!segment) return [`score-${exact[1]}-${exact[2]}`];
  const selected = new Set<Market>();
  const segmentAt=(value:string,index:number)=>{
    const last=[...value.slice(0,index).matchAll(periodMarker)].at(-1)?.[1];
    return last==="ilk yari"||last==="iy"?"iy-":last==="ikinci yari"||last?.startsWith("2")?"2y-":"";
  };
  const totalsText=raw.replace(labeledTotal,(selection,leadingLine,trailingLine,direction,index:number)=>{
    const line=(leadingLine??trailingLine).replace(",",".");
    selected.add(segmentAt(raw,index)+(direction==="alt"?"under-":"over-")+line);
    return " ".repeat(selection.length);
  });
  if (totalLabel.test(totalsText) || [...selected].some(market=>!isMarket(market))) return [];
  const result = raw.matchAll(/\b(ms|mac sonucu|iy|ilk yari(?: sonucu)?|ikinci yari(?: sonucu)?|2\.? yari(?: sonucu)?)\s*[:=]?\s*([1x2])\b(?![.,]\d)/g);
  for (const [,label,pick] of result) {
    const prefix=label==="ms"||label==="mac sonucu"?"":label==="iy"||label.startsWith("ilk yari")?"iy-":"2y-";
    selected.add(prefix+resultId(pick));
  }
  for (const mention of words.matchAll(/\b(?:kg|karsilikli gol)\s*(var|evet|yok|hayir)\b/g)) {
    selected.add(segmentAt(words,mention.index)+(mention[1]==="var"||mention[1]==="evet"?"btts":"no-btts"));
  }
  if (!/\b1 x 2\b/.test(words)) for (const mention of words.matchAll(/\b(1 ?x|x ?2)\b/g)) {
    selected.add(segmentAt(words,mention.index)+mention[1].replace(" ",""));
  }
  for (const mention of words.matchAll(/\b(?:cifte sans|cs)\s*(?:12|1 2)\b/g)) {
    selected.add(segmentAt(words,mention.index)+"12");
  }
  for (const total of totalsText.matchAll(/\b([0-8][.,]5)\s*(ust|alt)\b|\b(ust|alt)\s*([0-8][.,]5)\b/g)) {
    const code = `${(total[2] ?? total[3]) === "ust" ? "over" : "under"}-${(total[1] ?? total[4]).replace(",",".")}`;
    selected.add(segmentAt(totalsText,total.index)+code);
  }
  return [...selected].filter(isMarket);
}
