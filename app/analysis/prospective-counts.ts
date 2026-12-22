import {calculateForecast,eventProbability,goalForecast} from "./model";
import {leagueCardTotal,leagueCornerComparison} from "./league-count-history";
import {teamShotForecast} from "./team-shot-model";
import {strengthModelName} from "./past-strength";
import {over} from "./set-pieces";
import type {Candidate,Score} from "./fixtures";
import type {CountFixture} from "./count-journal";

export const prospectiveCountLeagues=["TUR_1_super-lig","ITA_1_serie-a","ENG_1_premier-league"] as const;
export const prospectiveCountModels={matchResult:strengthModelName,awayOrDraw:strengthModelName,totalGoals:strengthModelName,firstHalfGoals:"İlk yarı golü · lig ve gol beklentisi",corners:"Toplam korner · doğrulanmış lig önseli",cards:"Toplam kart · bağlam v182",homeShots:"Takım şutu · bağlam v182",awayShots:"Takım şutu · bağlam v182"} as const;
export type ProspectiveCountMarket=keyof typeof prospectiveCountModels;
export const prospectiveCountLabels={matchResult:"Maç sonucu · 1/X/2",awayOrDraw:"Çifte şans X2",totalGoals:"Toplam 2,5 gol üstü",firstHalfGoals:"İlk yarı 0,5 gol üstü",corners:"Toplam 10+ korner",cards:"Toplam 5+ kart",homeShots:"Ev sahibi 4+ isabetli şut",awayShots:"Deplasman 4+ isabetli şut"} as const;
export const prospectiveCountLine={matchResult:0,awayOrDraw:.5,totalGoals:2.5,firstHalfGoals:.5,corners:9.5,cards:4.5,homeShots:3.5,awayShots:3.5} as const;
export type ProspectiveCountState="pending"|"verified"|"conflict"|"unavailable";
export type ProspectiveCountPick={id:string;fixture:CountFixture;market:ProspectiveCountMarket;model:string;probability:number;baseline:number;lockedAt:number};
export type ProspectiveCountResult=ProspectiveCountPick&{state:ProspectiveCountState;value:number|null;checkedAt:number|null};
export const pilotMinLead=3_600_000;
export const pilotMaxLead=5*3_600_000;

// Coefficients fitted on 2022/23–2023/24. This candidate is collected only
// as a paired end-to-end experiment because the later intervals cross zero.
const halfLeagueAdjustment:Record<string,number>={
  "ENG_1_premier-league":0.05392833619367434,"ITA_1_serie-a":-0.0070174647901748485,"TUR_1_super-lig":0.07508705857169755,
};

export function prospectiveCountPicks({fixture,feed}:Candidate,lockedAt:number):ProspectiveCountPick[] {
  const kickoff=Date.parse(fixture.kickoff);
  const lead=kickoff-lockedAt;
  if(!prospectiveCountLeagues.some(slug=>slug===feed.league.slug)||fixture.score||fixture.live||fixture.dateOnly||fixture.postponed||fixture.neutral||fixture.resumeFrom||
    fixture.promotionPlayoff||fixture.knockoutStage||fixture.regularTimeVerified===false||!(lead>=pilotMinLead&&lead<=pilotMaxLead))return [];
  const forecast=calculateForecast({fixture,feed},lockedAt).forecast;
  if(forecast?.status!=="upcoming")return [];
  const goals:Score=[forecast.homeGoals,forecast.awayGoals];
  const match:CountFixture={id:fixture.id,home:fixture.home,away:fixture.away,kickoff:fixture.kickoff,leagueId:feed.league.id,season:feed.season};
  const picks:ProspectiveCountPick[]=[];
  function add(market:ProspectiveCountMarket,probability:number,baseline:number) {
    if(![probability,baseline].every(n=>Number.isFinite(n)&&n>=0&&n<=1))return;
    const model=match.evidence?strengthModelName:prospectiveCountModels[market];
    picks.push({id:JSON.stringify([match.leagueId,match.season,match.id,market,model]),fixture:match,market,model,probability,baseline,lockedAt});
  }
  const context=forecast.strength;
  if(context) {
    const previous={...forecast,...goalForecast(...context.previousGoals,undefined,forecast.rho,context.previousHalfShare)};
    const triplet=(f:typeof forecast)=>(["home","draw","away"] as const).map(key=>eventProbability(f,[key]));
    const before=triplet(previous),current=triplet(forecast);
    if(![before,current].every(values=>values.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&
      Math.abs(values.reduce((s,v)=>s+v,0)-1)<1e-8))return [];
    const {source,digest,observedAt,through,sample}=context;
    match.evidence={source,digest,observedAt,through,sample,previous:before,current};
    add("matchResult",Math.max(...current),Math.max(...before));
    add("awayOrDraw",current[1]+current[2],before[1]+before[2]);
    add("totalGoals",eventProbability(forecast,["over-2.5"]),eventProbability(previous,["over-2.5"]));
    add("firstHalfGoals",eventProbability(forecast,["iy-over-0.5"]),eventProbability(previous,["iy-over-0.5"]));
    const oldCards=leagueCardTotal({fixture,feed},lockedAt,context.previousGoals);
    for(const kind of ["cards","corners"] as const) {
      const model=forecast.setPieces?.[kind];
      if(!model?.strengthBaseline)continue;
      const reference=kind==="cards"&&oldCards?oldCards.total:model.strengthBaseline;
      add(kind,over(model.total,prospectiveCountLine[kind]),over(reference,prospectiveCountLine[kind]));
    }
    const baseline=teamShotForecast({fixture,feed},lockedAt,context.previousGoals,true);
    teamShotForecast({fixture,feed},lockedAt,goals)?.forEach((shot,side)=>{
      const prior=baseline?.[side];
      if(shot?.strengthAdjusted&&prior)add(side===0?"homeShots":"awayShots",shot.probability,prior.probability);
    });
    return picks;
  }
  const half=forecast.periods?.[0]?.rates;
  const [home,away]=goals,total=home+away,leagueAdjustment=halfLeagueAdjustment[feed.league.slug];
  if(half&&total>0&&leagueAdjustment!==undefined){
    const initial=half[0]+half[1];
    const shift=0.041498463937544465-0.20649778508507358*Math.log(Math.max(.1,initial))+
      0.03750610336788566*Math.abs(home-away)+leagueAdjustment;
    const expected=Math.min(total*.65,Math.max(.05,initial*Math.exp(shift)));
    const active=eventProbability(forecast,["iy-over-0.5"]);
    const candidate=eventProbability({...forecast,...goalForecast(home,away,undefined,forecast.rho,expected/total)},["iy-over-0.5"]);
    if(active!==null&&candidate!==null)add("firstHalfGoals",candidate,active);
  }
  const cards=leagueCardTotal({fixture,feed},lockedAt,goals);
  if(cards)add("cards",over(cards.total,prospectiveCountLine.cards),over(cards.baselineTotal,prospectiveCountLine.cards));
  const corners=leagueCornerComparison({fixture,feed},lockedAt);
  if(corners)add("corners",over(corners.total,prospectiveCountLine.corners),over(corners.baselineTotal,prospectiveCountLine.corners));
  teamShotForecast({fixture,feed},lockedAt,goals)?.forEach((shot,side)=>{
    if(shot?.calibrated&&shot.baselineProbability!==undefined)add(side===0?"homeShots":"awayShots",shot.probability,shot.baselineProbability);
  });
  return picks;
}

export function summarizeProspectiveCounts(rows:ProspectiveCountResult[]) {
  const groups=new Map<string,ProspectiveCountResult[]>();
  for(const row of rows){
    const key=JSON.stringify([row.fixture.leagueId,row.market,row.model]);
    const group=groups.get(key)??[];
    group.push(row);
    groups.set(key,group);
  }
  const metrics=[...groups.values()].map(group=>{
    const sample=group[0],market=sample.market,threshold=prospectiveCountLine[market];
    const verified=group.flatMap(row=>{
      if(row.state!=="verified"||row.value===null)return [];
      if(market!=="matchResult")return [{row,outcome:Number(row.value>threshold)}];
      const evidence=row.fixture.evidence;
      if(!evidence||![0,1,2].includes(row.value))return [];
      return [{row,outcome:row.value}];
    });
    const mean=(fn:(row:typeof verified[number])=>number)=>verified.length?verified.reduce((sum,row)=>sum+fn(row),0)/verified.length:null;
    const logLoss=(p:number,outcome:number)=>-Math.log(Math.max(1e-8,outcome?p:1-p));
    const accuracy=(key:"baseline"|"probability")=>{
      if(market==="matchResult"){
        const vector=(row:ProspectiveCountResult)=>row.fixture.evidence![key==="baseline"?"previous":"current"];
        return {brier:mean(({row,outcome})=>vector(row).reduce((s,v,i)=>s+(v-Number(i===outcome))**2,0)),
          logLoss:mean(({row,outcome})=>-Math.log(Math.max(1e-8,vector(row)[outcome]))),mean:mean(({row})=>row[key]),
          correct:verified.filter(({row,outcome})=>vector(row).indexOf(Math.max(...vector(row)))===outcome).length};
      }
      return {brier:mean(({row,outcome})=>(row[key]-outcome)**2),logLoss:mean(({row,outcome})=>logLoss(row[key],outcome)),
        mean:mean(({row})=>row[key]),correct:verified.filter(({row,outcome})=>Number(row[key]>=.5)===outcome).length};
    };
    return {leagueId:sample.fixture.leagueId,market,model:sample.model,locked:group.length,settled:verified.length,
      pending:group.filter(row=>row.state==="pending").length,excluded:group.filter(row=>row.state==="conflict"||row.state==="unavailable").length,
      occurred:market==="matchResult"?null:verified.reduce((sum,{outcome})=>sum+outcome,0),previous:accuracy("baseline"),current:accuracy("probability")};
  });
  return {locked:rows.length,settled:metrics.reduce((sum,row)=>sum+row.settled,0),
    lastLockedAt:rows.length?Math.max(...rows.map(row=>row.lockedAt)):null,
    lastCheckedAt:rows.some(row=>row.checkedAt!==null)?Math.max(...rows.map(row=>row.checkedAt??0)):null,metrics};
}
