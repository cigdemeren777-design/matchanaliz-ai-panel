import {moreThan} from "./set-pieces";
import type {CountForecast,SetPieceForecast} from "./set-pieces";
import {recentCountWindow} from "./count-history";
import type {RecentCountMatch} from "./count-history";

type Pair=[number,number];
function poisson(mean:number) {
  const out=[Math.exp(-mean)];
  for(let i=1;i<=120;i++)out.push(out[i-1]*mean/i);
  const sum=out.reduce((a,b)=>a+b,0);
  return out.map(n=>n/sum);
}

export function countComparison(kind:"cornersFirstHalf"|"cards",automatic:SetPieceForecast|null|undefined,recent:[RecentCountMatch[],RecentCountMatch[]]|undefined,cutoff:number) {
  const league=automatic?.[kind];
  const sample=league?.sample;
  if(league&&sample&&sample.league>=30&&sample.home>=5&&sample.away>=5){
    return {probabilities:league.comparison??moreThan(league),expected:[league.home,league.away] as Pair,sample:[sample.home,sample.away] as Pair,source:"Lig ve takım geçmişi · negatif binom",records:undefined};
  }
  if(!recent)return null;
  const read=(row:RecentCountMatch):Pair|null=>{
    const stats=row.conflict?null:row.stats;
    const pair=kind==="cornersFirstHalf"?stats?.firstHalfByTeam:
      stats?.yellow&&stats.red?[stats.yellow[0]+stats.red[0],stats.yellow[1]+stats.red[1]]:null;
    return pair&&pair.every(n=>Number.isInteger(n)&&n>=0)?pair as Pair:null;
  };
  const windows=recent.map(rows=>recentCountWindow(rows,cutoff,read));
  if(windows.some(rows=>rows.length!==5))return null;
  const pairs=windows.map(rows=>rows.map(row=>{
    const pair=read(row);
    return pair?[pair[row.side],pair[1-row.side]] as Pair:null;
  }));
  if(pairs.some(rows=>rows.some(pair=>pair===null)))return null;
  const mean=(side:number,index:number)=>pairs[side].reduce((sum,pair)=>sum+pair![index],0)/5;
  const expected:Pair=[(mean(0,0)+mean(1,1))/2,(mean(1,0)+mean(0,1))/2];
  const f={homeDist:poisson(expected[0]),awayDist:poisson(expected[1])} as CountForecast;
  return {probabilities:moreThan(f),expected,sample:[5,5] as Pair,source:"Son beş maç · deneysel bağımsız Poisson",records:windows};
}
