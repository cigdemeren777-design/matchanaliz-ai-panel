import {mentionsTeam, normalize, searchFixtures} from "./fixtures";
import {hasCombinedTotalHeading, hasGoalTotalHeading, marketMentions} from "./model";
import type {Candidate, Feed} from "./fixtures";
import type {Forecast, Market} from "./model";
import {couponSelectionProbability,parseCornerMarket} from "./coupon-markets";
import {physicalMatchKey} from "./coupon-constraints";

export type Leg = {fixtureId:string; market:Market | ""};

export function couponLines(text:string) {
  const lines=text.split("\n");
  const joined:string[]=[];
  for (let i=0;i<lines.length;i++) {
    let line=lines[i].trim();
    if (hasCombinedTotalHeading(line)&&!marketMentions(line).length) {
      if (/(?:^|[/\s])[ÜüUu]st$/u.test(line)&&/^\s*\d+[.,]5(?:[\s:=]|$)/.test(lines[i+1]??"")) {
        line+=" "+lines[++i].trim();
      }
      if (/\d+[.,]5\s*[:=]?$/.test(line)&&/^\s*(?:1x|x2|12|[1x2]|var|yok|evet|hay[ıi]r)\s+ve\b/iu.test(lines[i+1]??"")) {
        line+=" "+lines[++i].trim();
      }
      if (/\bve$/iu.test(line)&&/^\s*(?:alt|[üu]st)\s*$/iu.test(lines[i+1]??"")) {
        line+=" "+lines[++i].trim();
      }
    } else if (hasGoalTotalHeading(line)&&!marketMentions(line).length) {
      const next=lines[i+1]?.trim()??"";
      if (/^(?:\d+[.,]5\s*[:=]?\s*)?(?:alt|[üu]st)$/iu.test(next)&&marketMentions(line+" "+next).length) {
        line+=" "+next;
        i++;
      }
    }
    joined.push(line);
  }
  return joined;
}

export function couponFixtureQueries(text: string, feeds: Feed[], now: number) {
  const queries = new Set<string>();
  for (const line of couponLines(text)) {
    const clean = line.trim();
    if (clean.length < 5 || clean.length > 120 || unsupportedLine(clean) || marketMentions(clean).length) continue;
    const {matches} = searchFixtures(clean,feeds,now);
    const exact = matches.find(({fixture}) => mentionsTeam(clean,fixture.home) && mentionsTeam(clean,fixture.away));
    if (exact) queries.add(exact.fixture.home+" – "+exact.fixture.away);
  }
  return [...queries];
}
function unsupportedLine(line: string, markets=marketMentions(line)) {
  const q=normalize(line);
  return /\b(?:korner\w*|kart\w*|penalti\w*|uzatma\w*|oyuncu\w*|sonraki gol|ilk gol|beraberlikte iade|var kullanimi)\b/.test(q) ||
    !markets.length && (hasGoalTotalHeading(line) ||
      /\b(?:iy|ilk yari|1 yari|ikinci yari|2 yari|handikap\w*)\b/.test(q));
}

export function readCouponSelections(text: string, matchesInCoupon: Candidate[], limit=4) {
  let current = matchesInCoupon.length === 1 ? matchesInCoupon[0].fixture.id : "";
  const legs: Leg[] = [];
  let unsupported = false;
  let prior = "";
  for (const line of couponLines(text)) {
    const paired = (value: string) => matchesInCoupon.filter(({fixture}) => mentionsTeam(value,fixture.home) && mentionsTeam(value,fixture.away));
    const direct = paired(line);
    const matches = direct.length ? direct : paired(prior+" "+line);
    prior = line;
    const markets = marketMentions(line);
    if (matches.length === 1) current = matches[0].fixture.id;
    else if (matches.length > 1 || /\p{L}.*[-–—].*\p{L}/u.test(line) && !markets.length) current = "";
    if (unsupportedLine(line,markets)) {
      unsupported = true;
      continue;
    }
    for (const market of markets) {
      if (!legs.some(leg => leg.fixtureId === current && leg.market === market)) legs.push({fixtureId:current,market});
    }
  }
  const total = text.match(/(?:toplam oran|kupon oran[ıi])\s*[:=]?\s*(\d{1,4}[,.]\d{1,3})/iu)?.[1] ?? "";
  return {legs:legs.slice(0,limit),total,unsupported,extra:legs.length>limit};
}

export function couponEstimate(legs: Leg[], forecasts: Forecast[]) {
  if (!legs.length || legs.some(leg => !leg.fixtureId || !leg.market)) return null;
  const groups = new Map<string,{forecasts:Forecast[];markets:Set<Market>}>();
  for (const leg of legs) {
    const forecast=forecasts.find(item=>item.fixture.id===leg.fixtureId);
    if(!forecast)return null;
    if(typeof forecast.fixture.home!=="string"||!forecast.fixture.home.trim()||typeof forecast.fixture.away!=="string"||!forecast.fixture.away.trim()||!Number.isFinite(Date.parse(forecast.fixture.kickoff)))return null;
    const key=physicalMatchKey(forecast);
    const group=groups.get(key)??{forecasts:[],markets:new Set<Market>()};
    if(!group.forecasts.includes(forecast))group.forecasts.push(forecast);
    group.markets.add(leg.market as Market);
    groups.set(key,group);
  }
  const matches = [...groups.values()].flatMap(group => {
    const forecast=group.forecasts[0],marketIds=[...group.markets];
    const probabilities=group.forecasts.map(item=>couponSelectionProbability(item,marketIds)),p=probabilities[0];
    // Aliases/sources for the same physical game describe one joint event.
    // Conflicting model snapshots cannot be silently resolved to the first one.
    return probabilities.every(value=>Number.isFinite(value)&&value>=0&&value<=1&&Math.abs(value-p)<=1e-12)
      ? [{forecast,marketIds,p}] : [];
  });
  if (matches.length !== groups.size) return null;
  const p=matches.reduce((value,match) => value*match.p,1);
  const logProbability=matches.reduce((value,match)=>value+Math.log(match.p),0);
  return {p,matches,logProbability,underflow:p===0&&matches.every(match=>match.p>0)};
}

export function couponSelectionImpact(legs: Leg[], forecasts: Forecast[], estimate: NonNullable<ReturnType<typeof couponEstimate>>) {
  if (estimate.matches.reduce((total,match)=>total+match.marketIds.length,0)<2) return [];
  const usedIds = new Set(legs.map(leg=>leg.fixtureId));
  const matchesById = new Map(forecasts.filter(forecast=>usedIds.has(forecast.fixture.id))
    .map(forecast=>[forecast.fixture.id,physicalMatchKey(forecast)]));
  return estimate.matches.flatMap(({forecast,marketIds})=>{
    const key = physicalMatchKey(forecast);
    return marketIds.map(market=>{
      const remaining = legs.filter(leg=>leg.market!==market||matchesById.get(leg.fixtureId)!==key);
      return {forecast,market,without:couponEstimate(remaining,forecasts)};
    });
  }).sort((a,b)=>{
    if (!a.without || !b.without) return Number(Boolean(b.without))-Number(Boolean(a.without));
    const first = a.without.logProbability, second = b.without.logProbability;
    return first===second ? 0 : first>second ? -1 : 1;
  });
}

export function hasUnsupportedCornerCombination(legs:Leg[]) {
  const byFixture=new Map<string,Set<string>>();
  for(const leg of legs){if(!leg.fixtureId||!leg.market)continue;const ids=byFixture.get(leg.fixtureId)??new Set<string>();ids.add(leg.market);byFixture.set(leg.fixtureId,ids);}
  return [...byFixture.values()].some(ids=>ids.size>1&&[...ids].some(id=>parseCornerMarket(id)));
}

export function decimalOdds(text: string) {
  const value=text.trim();
  // Generated long coupons may legitimately use JavaScript's scientific
  // notation. Bound parsing work, not the finite price to an arbitrary cap.
  if(value.length>400||!/^\d+(?:[.,]\d+)?(?:[eE][+-]?\d{1,3})?$/.test(value))return null;
  const odds=Number(value.replace(",","."));
  return Number.isFinite(odds)&&odds>1?odds:null;
}
