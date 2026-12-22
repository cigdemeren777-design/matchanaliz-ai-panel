import type {GeneratedCoupon,GenerationScope,Recommendation} from "./recommendations";
import {couponHistoryReady,inGenerationScope,recommendationFamily,recommendationPolicy} from "./recommendations";
import {observationAge,oddsFreshness} from "./iddaa-odds";
import {physicalMatchKey,priceProduct,comparePrice} from "./coupon-constraints";

export type ExplorationOptions={minimumOdds:number;maximumOdds?:number|null;minimumLegProbability?:number;minimumCouponProbability?:number;maxMatches?:number|null;limit?:number;offset?:number};
type Settings={minimumOdds:number;maximumOdds:number|null;minimumLegProbability:number;minimumCouponProbability:number;maxMatches:number|null;limit:number;offset:number};
const scopeToday:GenerationScope={mode:"today"};
const beamWidth=256;
const rowKey=(row:Recommendation)=>row.forecast.fixture.id+":"+row.market;
const order=(a:GeneratedCoupon,b:GeneratedCoupon)=>b.p-a.p||a.selections.length-b.selections.length||a.odd-b.odd||a.key.localeCompare(b.key);

function settings(input:ExplorationOptions):Settings{
  const value={minimumOdds:input.minimumOdds,maximumOdds:input.maximumOdds??null,minimumLegProbability:input.minimumLegProbability??.2,minimumCouponProbability:input.minimumCouponProbability??0,maxMatches:input.maxMatches??null,limit:input.limit??10,offset:input.offset??0};
  if(!Number.isFinite(value.minimumOdds)||value.minimumOdds<=1||value.maximumOdds!==null&&(!Number.isFinite(value.maximumOdds)||value.maximumOdds<value.minimumOdds)||
    !Number.isFinite(value.minimumLegProbability)||value.minimumLegProbability<=0||value.minimumLegProbability>=1||!Number.isFinite(value.minimumCouponProbability)||value.minimumCouponProbability<0||value.minimumCouponProbability>=1||
    value.maxMatches!==null&&(!Number.isSafeInteger(value.maxMatches)||value.maxMatches<1)||!Number.isSafeInteger(value.limit)||value.limit<1||value.limit>100||!Number.isSafeInteger(value.offset)||value.offset<0||!Number.isSafeInteger(value.offset+value.limit+1))throw new Error("Serbest kupon ayarlarını kontrol et. Her sayfada 1–100 sonuç gösterilebilir.");
  return value;
}

function eligible(row:Recommendation,now:number,scope:GenerationScope,policy:Settings){
  const age=observationAge(row.observedAt,now,row.quoteClock),n=row.minimumSelections;
  return !!recommendationFamily(row.market)&&inGenerationScope(row.forecast,now,scope)&&row.odd!==null&&Number.isFinite(row.odd)&&row.odd>1&&row.odd<=100_000&&
    age!==null&&age<=oddsFreshness&&Number.isFinite(row.p)&&row.p>=policy.minimumLegProbability&&row.p<1&&Number.isInteger(n)&&n!>=1&&
    (row.marketReference===undefined||Number.isFinite(row.marketReference)&&row.marketReference>=0&&row.marketReference<=1&&Math.abs(row.p-row.marketReference)<recommendationPolicy.maximumMarketDisagreement)&&couponHistoryReady(row.forecast,now);
}

/** Caller must supply source-event-verified rows, as returned by splitRecommendationAvailability.
 * Prices are still checked here and must be re-read before transfer. No model or odds are invented. */
export function higherOddsAlternatives(rows:Recommendation[],now:number,input:{minimumOdd?:number;excludeMarkets?:string[]}={}){
  const minimumOdd=input.minimumOdd??1.5;
  if(!Number.isFinite(minimumOdd)||minimumOdd<=1)return [];
  const excluded=new Set(input.excludeMarkets??[]),policy=settings({minimumOdds:minimumOdd});
  const unique=new Map<string,Recommendation>(),conflicts=new Set<string>();
  for(const row of rows){
    const scope:GenerationScope={mode:"manual",fixtureIds:[row.forecast.fixture.id]};
    if(excluded.has(row.market)||!eligible(row,now,scope,policy)||row.odd!<minimumOdd)continue;
    const key=physicalMatchKey(row.forecast)+":"+row.market,prior=unique.get(key);
    if(prior&&(prior.p!==row.p||prior.odd!==row.odd||prior.minimumSelections!==row.minimumSelections))conflicts.add(key);
    if(!prior||rowKey(row).localeCompare(rowKey(prior))<0)unique.set(key,row);
  }
  return [...unique.entries()].filter(([key])=>!conflicts.has(key)).map(([,row])=>row).sort((a,b)=>b.p-a.p||a.odd!-b.odd!||rowKey(a).localeCompare(rowKey(b)));
}

function candidate(selections:Recommendation[],policy:Settings):GeneratedCoupon|null{
  if(!selections.length||policy.maxMatches!==null&&selections.length>policy.maxMatches||selections.some(row=>selections.length<row.minimumSelections!))return null;
  if(new Set(selections.map(row=>physicalMatchKey(row.forecast))).size!==selections.length)return null;
  const product=priceProduct(selections.map(row=>row.odd!)),odd=productNumber(product),p=selections.reduce((n,row)=>n*row.p,1);
  if(!Number.isFinite(odd)||!Number.isFinite(p)||p<=0||p<policy.minimumCouponProbability||comparePrice(product,policy.minimumOdds)<0||policy.maximumOdds!==null&&comparePrice(product,policy.maximumOdds)>0)return null;
  const sorted=[...selections].sort((a,b)=>rowKey(a).localeCompare(rowKey(b)));
  return {key:sorted.map(rowKey).join("|"),odd,p,selections:sorted};
}

function productNumber(product:ReturnType<typeof priceProduct>){
  const n=String(product.numerator),d=String(product.denominator);
  const leading=(text:string)=>Number(text[0]+"."+text.slice(1,16));
  return leading(n)/leading(d)*10**(n.length-d.length);
}

export function validateExploratoryCoupon(rows:Recommendation[],now:number,scope:GenerationScope,options:ExplorationOptions){
  const policy=settings(options);
  return rows.every(row=>eligible(row,now,scope,policy))?candidate(rows,policy):null;
}

type State={selections:Recommendation[];p:number;odd:number;key:string};
const stateOrder=(a:State,b:State)=>b.p-a.p||a.odd-b.odd||a.key.localeCompare(b.key);

/** Deterministic beam search, not exhaustive or a guarantee of global optimality.
 * It retains probability and model-return diversity at each match count. User
 * options do not impose a three-match, 3.00-price or three-result ceiling.
 * The finite beam is a compute bound, reported through searchLimited. */
export async function exploreCoupons(input:Recommendation[],now:number,options:ExplorationOptions,signal?:AbortSignal,scope:GenerationScope=scopeToday){
  const policy=settings(options);signal?.throwIfAborted();
  const unique=new Map<string,Recommendation>(),conflicts=new Set<string>();
  for(const row of input){
    if(!eligible(row,now,scope,policy))continue;
    const key=physicalMatchKey(row.forecast)+":"+row.market,prior=unique.get(key);
    if(prior&&(prior.odd!==row.odd||prior.p!==row.p||prior.minimumSelections!==row.minimumSelections))conflicts.add(key);
    if(!prior||rowKey(row).localeCompare(rowKey(prior))<0)unique.set(key,row);
  }
  const groups=new Map<string,Recommendation[]>();
  for(const [,row] of [...unique.entries()].filter(([key])=>!conflicts.has(key)).sort(([a],[b])=>a.localeCompare(b))){
    const fixture=physicalMatchKey(row.forecast);groups.set(fixture,[...(groups.get(fixture)??[]),row]);
  }
  const maximumMatches=Math.min(policy.maxMatches??groups.size,groups.size),keep=policy.offset+policy.limit+1;
  let frontier:State[]=[{selections:[],p:1,odd:1,key:""}],searchLimited=false,examined=0;
  let offered=new Map<string,GeneratedCoupon>();
  function offer(value:GeneratedCoupon){
    offered.set(value.key,value);
    if(offered.size>Math.max(keep*2,100))offered=new Map([...offered.values()].sort(order).slice(0,keep).map(row=>[row.key,row]));
  }
  let groupIndex=0;
  for(const rows of groups.values()){
    signal?.throwIfAborted();
    const pool=[...frontier];
    for(const state of frontier){
      if(state.selections.length>=maximumMatches)continue;
      for(const row of rows){
        if(++examined%512===0){await new Promise(resolve=>setTimeout(resolve,0));signal?.throwIfAborted();}
        const selections=[...state.selections,row],p=state.p*row.p,odd=state.odd*row.odd!;
        if(!Number.isFinite(odd)||p<=0||p<policy.minimumCouponProbability)continue;
        if(policy.maximumOdds!==null&&comparePrice(priceProduct(selections.map(s=>s.odd!)),policy.maximumOdds)>0)continue;
        const next={selections,p,odd,key:selections.map(rowKey).sort().join("|")};pool.push(next);
        const valid=candidate(selections,policy);if(valid)offer(valid);
      }
    }
    const byCount=new Map<number,State[]>();for(const state of pool){const group=byCount.get(state.selections.length);if(group)group.push(state);else byCount.set(state.selections.length,[state]);}
    const counts=[...byCount.keys()].sort((a,b)=>a-b),slots=Math.max(1,Math.floor(beamWidth/counts.length)),retained:State[]=[];
    for(const count of counts){
      const values=byCount.get(count)!.sort(stateOrder),selected=new Map<string,State>();
      // Keep high-probability paths and some higher-price paths, instead of only
      // retaining broad short-price selections which cannot reach the target.
      const primary=Math.ceil(slots/2);for(const value of values.slice(0,primary))selected.set(value.key,value);
      const valueOrder=[...values].sort((a,b)=>b.p*b.odd-a.p*a.odd||stateOrder(a,b));
      for(const value of valueOrder){if(selected.size>=slots)break;selected.set(value.key,value);}
      if(selected.size<values.length)searchLimited=true;
      retained.push(...selected.values());
    }
    frontier=retained;
    if(++groupIndex%4===0){await new Promise(resolve=>setTimeout(resolve,0));signal?.throwIfAborted();}
  }
  const results=[...offered.values()].sort(order);
  return {coupons:results.slice(policy.offset,policy.offset+policy.limit),hasMore:results.length>policy.offset+policy.limit,searchLimited,examined,eligibleFixtures:groups.size};
}
