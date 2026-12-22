import {eventProbability,marketAvailable,marketLabel,markets,formatNumber,isMarket} from "./model";
import type {Forecast,Market} from "./model";
import {fixtureStatus} from "./fixtures";
import {quoteFor,observationAge,quoteMinimumSelections} from "./iddaa-odds";
import type {IddaaSnapshot,OddsClock} from "./iddaa-odds";
import {recommendationEvidence} from "./recommendation-evidence";
import {marketReferenceFor} from "./market-reference";
import {cornerRecommendations} from "./recommendation-corners";
import {physicalMatchKey,priceProduct,multiplyPrice,comparePrice,displayPrice} from "./coupon-constraints";
import {inNightWindow} from "./night-window";

export {recommendationEvidence} from "./recommendation-evidence";
export type GenerationScope={mode:"today"|"manual"|"tonight";fixtureIds?:string[]};
export const recommendationPolicy={minimumLegProbability:.60,minimumCouponProbability:.40,minimumOdds:2,maximumOdds:3,minimumTeamMatches:5,maximumMarketDisagreement:.20,
  fullTimeGoalLines:[1.5,2.5,3.5],firstHalfGoalLines:[.5,1.5]} as const;
export type Recommendation={forecast:Forecast;market:Market;family:string;p:number;odd:number|null;observedAt?:number;marketReference?:number;quoteClock?:OddsClock;minimumSelections?:number|null;reasons:string[]};
export type GeneratedCoupon={key:string;p:number;odd:number;selections:Recommendation[]};

export function recommendationLabel(id:string) {
  if(isMarket(id))return marketLabel(id);
  const count=id.match(/^count:(corners|cornersFirstHalf):(over|under):(\d+\.5)$/);
  return count?`${count[1]==="cornersFirstHalf"?"İlk yarı":"Maç"} korneri ${count[3].replace(".",",")} ${count[2]==="over"?"Üst":"Alt"}`:"Desteklenmeyen pazar";
}

export function recommendationFamily(id:string):string|null {
  const corner=id.match(/^count:(corners|cornersFirstHalf):(over|under):(\d+\.5)$/);
  if(corner&&Number(corner[3])>0&&Number(corner[3])<40)return corner[1]==="cornersFirstHalf"?"İlk yarı korneri":"Maç korneri";
  if (/^(home|draw|away|1x|x2|12)$/.test(id)) return "Maç sonucu ve çifte şans";
  if (/^(over|under)-[1-3]\.5$/.test(id)) return "Toplam gol";
  if (/^(btts|no-btts)$/.test(id)) return "Karşılıklı gol";
  if (/^iy-(home|draw|away|1x|x2|12|btts|no-btts|(over|under)-[01]\.5)$/.test(id)) return "İlk yarı";
  return null;
}

export function recommendationReasons(f:Forecast,market:Market,now=Date.now()) {
  const first=market.startsWith("iy-");
  const expected=first&&f.periods?f.periods[0].rates:[f.homeGoals,f.awayGoals];
  const evidence=recommendationEvidence(f,market,now);
  const form=evidence.teams.map(t=>`${t.name}: bağlı kaynakta son ${t.sample} maçta ${t.gf} gol attı, ${t.ga} gol yedi; ${t.over25}/${t.sample} maç 2,5 üst, ${t.btts}/${t.sample} maç KG Var.`).join(" ");
  return [form,
    `${first?"İlk yarı":"Maç geneli"} model beklentisi ${formatNumber(expected[0],2)} – ${formatNumber(expected[1],2)} gol. ${marketLabel(market)} olasılığı bu skor dağılımından hesaplandı; son beş maç sıklığı doğrudan yüzdeye çevrilmedi.`,
    ...evidence.support,...evidence.contrary,
    f.phaseTeamSample
      ? `${f.modelName}. Lig aşamasında ${f.leagueSample} maç, ev sahibi için ${f.phaseTeamSample[0]} ve deplasman takımı için ${f.phaseTeamSample[1]} iç ve dış saha kaydı kullanıldı.`
      : f.leagueTeamSample?`${f.modelName}. ${f.leagueSample} lig maçından ev sahibi için ${f.leagueTeamSample[0]}, deplasman takımı için ${f.leagueTeamSample[1]} iç ve dış saha kaydı kullanıldı.`
      : `Uzun dönem örneklemi: lig ${f.leagueSample}, ev sahibi ${f.homeSample}, deplasman ${f.awaySample} maç. ${f.basis==="national"?"Milli takım deneysel Poisson modeliyle":f.basis==="claude"?"Takım gücü ve rakip savunması Dixon–Coles modeliyle":"Lig ve saha gol ortalamaları Poisson modeliyle"} değerlendirildi. Kadro ve haber bilgisi doğrulanmadıkça gerekçeye eklenmez.`,
  ];
}

export function recommendations(f:Forecast,snapshot:IddaaSnapshot|null,now:number,pricedOnly=false):Recommendation[] {
  if(!upcomingForecast(f,now))return [];
  const scoreRows=markets.flatMap(({id})=>{
    const family=recommendationFamily(id);
    if(!family||!marketAvailable(f,id))return [];
    const p=eventProbability(f,[id]);
    const odd=snapshot?.mode==="prematch"?quoteFor(snapshot,id,now):null;
    if(!Number.isFinite(p)||p<=0||p>=1||pricedOnly&&odd===null)return [];
    return [{forecast:f,market:id,family,p,odd,observedAt:odd!==null?snapshot?.fetchedAt:undefined,reasons:recommendationReasons(f,id,now)}];
  });
  return [...scoreRows,...cornerRecommendations(f,snapshot,now,pricedOnly)]
    .map(row=>({...row,marketReference:marketReferenceFor(snapshot,row.market,now),quoteClock:snapshot?.clock,
      minimumSelections:snapshot?.minimumSelections===undefined?undefined:quoteMinimumSelections(snapshot,row.market)}))
    .sort((a,b)=>b.p-a.p||a.market.localeCompare(b.market));
}

export function matchRecommendations(rows:Recommendation[],pricedFirst=false) {
  const seen=new Set<string>();
  const comparePriceAvailability=(a:Recommendation,b:Recommendation)=>pricedFirst?Number(b.odd!==null)-Number(a.odd!==null):0;
  return [...rows].sort((a,b)=>comparePriceAvailability(a,b)||b.p-a.p||a.market.localeCompare(b.market)).filter(row=>{if(seen.has(row.family))return false;seen.add(row.family);return true;}).slice(0,3);
}

/** Both sides of the same central event, rather than guaranteed broad lines. */
export function recommendationShortlists(rows:Recommendation[]) {
  const shortlist=(direction:"under"|"over")=>{
    const seen=new Set<string>();
    return [...rows].filter(row=>row.market===direction+"-2.5"&&row.p>=recommendationPolicy.minimumLegProbability)
      .sort((a,b)=>b.p-a.p||a.forecast.fixture.id.localeCompare(b.forecast.fixture.id)).filter(row=>{const id=physicalMatchKey(row.forecast);if(seen.has(id))return false;seen.add(id);return true;}).slice(0,5);
  };
  return {under:shortlist("under"),over:shortlist("over")};
}

export function turkeyDay(now:number) {
  return Number.isFinite(now)?new Date(now+3*3_600_000).toISOString().slice(0,10):"";
}
export function upcomingForecast(f:Forecast,now:number) {
  return f.status==="upcoming"&&Number.isFinite(Date.parse(f.fixture.kickoff))&&Date.parse(f.fixture.kickoff)>now&&fixtureStatus(f.fixture,now)==="upcoming";
}
export function todayUpcoming(f:Forecast,now:number) {
  return upcomingForecast(f,now)&&turkeyDay(Date.parse(f.fixture.kickoff))===turkeyDay(now);
}
export function inGenerationScope(f:Forecast,now:number,scope:GenerationScope={mode:"today"}) {
  if(!upcomingForecast(f,now))return false;
  if(scope.mode==="tonight")return inNightWindow(Date.parse(f.fixture.kickoff),now)&&(scope.fixtureIds===undefined||scope.fixtureIds.includes(f.fixture.id));
  return scope.mode==="today"?todayUpcoming(f,now):scope.mode==="manual"&&!!scope.fixtureIds?.includes(f.fixture.id);
}
const selectionKey=(row:Recommendation)=>row.forecast.fixture.id+":"+row.market;
const couponKey=(rows:Recommendation[])=>rows.map(selectionKey).sort().join("|");
const order=(a:GeneratedCoupon,b:GeneratedCoupon)=>b.p-a.p||a.selections.length-b.selections.length||a.odd-b.odd||a.key.localeCompare(b.key);

export function couponHistoryReady(f:Forecast,now:number) {
  return recommendationEvidence(f,"",now).teams.every(team=>team.sample>=recommendationPolicy.minimumTeamMatches);
}

export function couponSelectionEligible(row:Recommendation,now:number,scope:GenerationScope={mode:"today"}) {
  const age=row.observedAt===undefined?null:observationAge(row.observedAt,now,row.quoteClock);
  return !!recommendationFamily(row.market)&&inGenerationScope(row.forecast,now,scope)&&row.odd!==null&&Number.isFinite(row.odd)&&row.odd>1&&row.odd<=recommendationPolicy.maximumOdds&&
    age!==null&&age<=60_000&&Number.isFinite(row.p)&&row.p>=recommendationPolicy.minimumLegProbability&&row.p<1&&
    (row.marketReference===undefined||Number.isFinite(row.marketReference)&&row.marketReference>=0&&row.marketReference<=1&&Math.abs(row.p-row.marketReference)<recommendationPolicy.maximumMarketDisagreement)&&
    (row.minimumSelections===undefined||Number.isInteger(row.minimumSelections)&&row.minimumSelections!>=1&&row.minimumSelections!<=3)&&couponHistoryReady(row.forecast,now);
}
export function validateGeneratedCoupon(selections:Recommendation[],now:number,scope:GenerationScope={mode:"today"}):GeneratedCoupon|null {
  if(!selections.length||selections.length>3||new Set(selections.map(row=>physicalMatchKey(row.forecast))).size!==selections.length||selections.some(row=>!couponSelectionEligible(row,now,scope)||selections.length<(row.minimumSelections??1)))return null;
  const sorted=[...selections].sort((a,b)=>selectionKey(a).localeCompare(selectionKey(b)));
  const product=priceProduct(sorted.map(row=>row.odd!)),odd=displayPrice(product),p=sorted.reduce((n,row)=>n*row.p,1);
  return comparePrice(product,recommendationPolicy.minimumOdds)>=0&&comparePrice(product,recommendationPolicy.maximumOdds)<=0&&p>=recommendationPolicy.minimumCouponProbability?{key:couponKey(sorted),selections:sorted,odd,p}:null;
}

// Range tree lists preserve the three best selections per fixture and nine in
// total. A query excludes at most two fixtures (six records), so the best three
// eligible third selections remain. Both minimum and maximum odds are enforced.
export async function generateCoupons(input:Recommendation[],now:number,signal?:AbortSignal,scope:GenerationScope={mode:"today"}) {
  signal?.throwIfAborted();
  const unique=new Map<string,Recommendation>(),conflicts=new Set<string>();
  for(const row of input.filter(row=>couponSelectionEligible(row,now,scope))){
    const key=physicalMatchKey(row.forecast)+":"+row.market,prior=unique.get(key);
    if(prior&&(prior.odd!==row.odd||prior.p!==row.p||prior.minimumSelections!==row.minimumSelections))conflicts.add(key);
    if(!prior||selectionKey(row).localeCompare(selectionKey(prior))<0)unique.set(key,row);
  }
  const rows=[...unique.entries()].filter(([key])=>!conflicts.has(key)).map(([,row])=>row)
    .sort((a,b)=>a.odd!-b.odd!||b.p-a.p||selectionKey(a).localeCompare(selectionKey(b)));
  const merge=(a:Recommendation[],b:Recommendation[])=>{
    const perFixture=new Map<string,number>();
    return [...a,...b].sort((x,y)=>y.p-x.p||x.odd!-y.odd!||selectionKey(x).localeCompare(selectionKey(y))).filter(row=>{
      const id=physicalMatchKey(row.forecast),n=perFixture.get(id)??0;perFixture.set(id,n+1);return n<3;
    }).slice(0,9);
  };
  let width=1;while(width<rows.length)width*=2;
  const tree:Recommendation[][]=Array.from({length:width*2},()=>[]);
  for(let i=0;i<rows.length;i++)tree[width+i]=[rows[i]];
  for(let i=width-1;i;i--)tree[i]=merge(tree[i*2],tree[i*2+1]);
  const bound=(pair:ReturnType<typeof priceProduct>,value:number,inclusive:boolean)=>{
    let lo=0,hi=rows.length;
    while(lo<hi){const mid=(lo+hi)>>>1,comparison=comparePrice(multiplyPrice(pair,rows[mid].odd!),value);if(comparison<0||inclusive&&comparison===0)lo=mid+1;else hi=mid;}
    return lo;
  };
  const thirds=(pair:ReturnType<typeof priceProduct>)=>{
    let l=bound(pair,recommendationPolicy.minimumOdds,false)+width,r=bound(pair,recommendationPolicy.maximumOdds,true)+width,out:Recommendation[]=[];
    while(l<r){if(l%2)out=merge(out,tree[l++]);if(r%2)out=merge(out,tree[--r]);l=Math.floor(l/2);r=Math.floor(r/2);}
    return out;
  };
  let best:GeneratedCoupon[]=[];
  function offer(selections:Recommendation[]) {
    const candidate=validateGeneratedCoupon(selections,now,scope);
    if(!candidate||best.some(item=>item.key===candidate.key))return;
    best=[...best,candidate].sort(order).slice(0,3);
  }
  for(const row of rows)offer([row]);
  for(let i=0;i<rows.length;i++){
    if(i%12===0){await new Promise(resolve=>setTimeout(resolve,0));signal?.throwIfAborted();}
    for(let j=i+1;j<rows.length;j++){
      const a=rows[i],b=rows[j];if(physicalMatchKey(a.forecast)===physicalMatchKey(b.forecast))continue;
      const pairP=a.p*b.p;
      if(pairP<recommendationPolicy.minimumCouponProbability)continue;
      offer([a,b]);
      if(best.length===3&&pairP<best[2].p)continue;
      const pairOdds=priceProduct([a.odd!,b.odd!]);
      if(comparePrice(pairOdds,recommendationPolicy.maximumOdds)>=0)continue;
      let used=0;
      for(const c of thirds(pairOdds)){
        if(physicalMatchKey(c.forecast)===physicalMatchKey(a.forecast)||physicalMatchKey(c.forecast)===physicalMatchKey(b.forecast))continue;
        offer([a,b,c]);if(++used===3)break;
      }
    }
  }
  return best;
}
