import type {Forecast} from "./model";
import {formatNumber} from "./model";
import type {IddaaSnapshot} from "./iddaa-odds";
import {quoteFor} from "./iddaa-odds";
import {sameTeam} from "./fixtures";
import {readCountPair,readFirstHalfCorners} from "./count-source-fields";
import {cornerForecast,cornerMarketOptions,parseCornerMarket,couponSelectionProbability} from "./coupon-markets";
import type {Recommendation} from "./recommendations";

function recentCornerEvidence(f:Forecast,kind:"corners"|"cornersFirstHalf") {
  return [[f.fixture.home,f.homeForm.last],[f.fixture.away,f.awayForm.last]].map(([name,rawRows])=>{
    const rows=rawRows as Forecast["homeForm"]["last"];
    const totals=rows.flatMap(row=>{
      const counts=row.counts??{};
      const values=kind==="corners"?readCountPair(counts,"corners"):readFirstHalfCorners(counts);
      if(!values)return [];
      const side=sameTeam(row.home,name as string)?0:1;
      return [{made:values[side],allowed:values[1-side]}];
    });
    const sum=(key:"made"|"allowed")=>totals.reduce((n,row)=>n+row[key],0);
    return `${name}: son ${rows.length} maçtan ${totals.length} doğrulanmış korner kaydı${totals.length?`; ortalama kullanılan ${formatNumber(sum("made")/totals.length,1)}, verilen ${formatNumber(sum("allowed")/totals.length,1)}`:""}.`;
  });
}

export function cornerRecommendations(f:Forecast,snapshot:IddaaSnapshot|null,now:number,pricedOnly=false):Recommendation[] {
  const ids=new Set(cornerMarketOptions(f).map(row=>row.id));
  // Include a source line only near the predicted center, rather than selecting
  // a very wide under solely because it has a trivial near-one probability.
  for(const market of snapshot?.markets??[])for(const outcome of market.outcomes??[]){
    const parsed=parseCornerMarket(outcome.marketId??"");
    if(!parsed)continue;const model=cornerForecast(f,parsed.kind);
    if(model&&Math.abs(parsed.line-model.home-model.away)<=1.5)ids.add(outcome.marketId!);
  }
  return [...ids].flatMap(id=>{
    const parsed=parseCornerMarket(id)!;
    const model=cornerForecast(f,parsed.kind);if(!model)return [];
    const odd=snapshot?.mode==="prematch"?quoteFor(snapshot,id,now):null;
    if(pricedOnly&&odd===null)return [];
    const p=couponSelectionProbability(f,[id]);
    if(!Number.isFinite(p)||p<=0||p>=1)return [];
    const sample=model.sample!;
    return [{forecast:f,market:id,family:parsed.kind==="corners"?"Maç korneri":"İlk yarı korneri",p,odd,
      observedAt:odd!==null?snapshot?.fetchedAt:undefined,
      reasons:[...recentCornerEvidence(f,parsed.kind),
        `Korner modeli takım üretimi ve rakibin izin verdiği adetleri lig/saha ortalamasıyla dengeler. Beklenen toplam ${formatNumber(model.home+model.away,2)}; örneklem lig ${sample.league}, ev sahibi ${sample.home}, deplasman ${sample.away} maç.`,
        `Bu yüzde gol modelinden türetilmez; negatif binom korner dağılımından hesaplanır. İlk yarı çizgileri ilk yarı verisi gerektirir. Küçük son maç örneklemi ve takım dağılımlarının bağımsızlığı belirsizlik oluşturur.`]}];
  });
}
