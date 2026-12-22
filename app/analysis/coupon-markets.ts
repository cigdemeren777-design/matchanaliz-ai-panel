import {eventProbability,marketAvailable,marketLabel,isMarket} from "./model";
import type {Forecast} from "./model";
import type {CountForecast} from "./set-pieces";
import {over} from "./set-pieces";

export type CornerMarket={kind:"corners"|"cornersFirstHalf";side:"over"|"under";line:number};
export function parseCornerMarket(id:string):CornerMarket|null {
  const match=id.match(/^count:(corners|cornersFirstHalf):(over|under):(\d{1,2}\.5)$/);
  if(!match)return null;
  const line=Number(match[3]);
  return line>0&&line<40?{kind:match[1] as CornerMarket["kind"],side:match[2] as CornerMarket["side"],line}:null;
}

export function cornerForecast(f:Forecast,kind:CornerMarket["kind"]):CountForecast|null {
  const model=f.setPieces?.[kind],sample=model?.sample;
  if(!model||!sample||sample.league<30||sample.home<5||sample.away<5||!model.total.length||
    !model.total.every(p=>Number.isFinite(p)&&p>=0)||Math.abs(model.total.reduce((sum,p)=>sum+p,0)-1)>1e-6)return null;
  return model;
}

export function couponSelectionLabel(id:string) {
  const parsed=parseCornerMarket(id);
  return parsed?`${parsed.kind==="corners"?"Maç":"İlk yarı"} korneri · ${String(parsed.line).replace(".",",")} ${parsed.side==="over"?"Üst":"Alt"}`:marketLabel(id);
}

export function couponSelectionAvailable(f:Forecast,id:string) {
  const parsed=parseCornerMarket(id);
  return parsed?!!cornerForecast(f,parsed.kind):isMarket(id)&&marketAvailable(f,id);
}

export function couponSelectionProbability(f:Forecast,ids:string[]) {
  const cornerIds=ids.filter(id=>parseCornerMarket(id));
  // Score/corner dependence is not calibrated. Never multiply same-match markets.
  if(cornerIds.length){
    if(ids.length!==1)return NaN;
    const parsed=parseCornerMarket(ids[0])!,model=cornerForecast(f,parsed.kind);
    if(!model)return NaN;
    const upper=over(model.total,parsed.line);
    return parsed.side==="over"?upper:1-upper;
  }
  return ids.every(id=>couponSelectionAvailable(f,id))?eventProbability(f,ids):NaN;
}

export function cornerMarketOptions(f:Forecast) {
  return (["corners","cornersFirstHalf"] as const).flatMap(kind=>{
    const model=cornerForecast(f,kind);if(!model)return [];
    const mean=model.home+model.away;
    const center=Math.floor(mean)+.5;
    return [center-2,center-1,center,center+1].filter(line=>line>0&&line<40&&Math.abs(line-mean)<=1.5).flatMap(line=>(["over","under"] as const).map(side=>{
      const id=`count:${kind}:${side}:${line}`;
      return {id,label:couponSelectionLabel(id)};
    }));
  });
}
