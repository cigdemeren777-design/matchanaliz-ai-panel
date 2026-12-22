import {matchedIddaaFixture,quoteFor} from './iddaa-odds';
import type {IddaaSnapshot} from './iddaa-odds';
export type AutomaticCountKind='cards'|'cardsFirstHalf'|'corners'|'cornersFirstHalf';
export const countDefaultLines:Record<AutomaticCountKind,readonly number[]>={cards:[2.5,3.5,4.5,5.5],cardsFirstHalf:[.5,1.5,2.5],corners:[7.5,8.5,9.5,10.5,11.5],cornersFirstHalf:[3.5,4.5,6.5]};
/** Card count and provider card points are incompatible. Only matched, fresh
 * corner prices can supply bookmaker lines. Other rows are analysis scenarios. */
export function automaticCountLines(kind:AutomaticCountKind,chanceAt:(line:number)=>number|undefined,fixture:{home:string;away:string;kickoff:string},snapshot:IddaaSnapshot|null|undefined,now:number){
 const available:number[]=[];
 if(now<Date.parse(fixture.kickoff)&&kind.startsWith('corners')&&snapshot?.mode==='prematch'&&matchedIddaaFixture(snapshot.event,fixture.home,fixture.away,Date.parse(fixture.kickoff))){
  for(const market of snapshot.markets.filter(m=>m.statusVerified===true))for(const outcome of market.outcomes){
   const match=outcome.marketId?.match(/^count:(corners|cornersFirstHalf):(over|under):(\d+\.5)$/);
   if(match&&match[1]===kind&&Number(match[3])<=39.5&&quoteFor(snapshot,outcome.marketId!,now)!==null)available.push(Number(match[3]));
  }
 }
 const bookmaker=available.length>0;
 const rows=[...new Set(bookmaker?available:countDefaultLines[kind])].sort((a,b)=>a-b).flatMap(line=>{
  const upper=chanceAt(line);return upper!==undefined&&Number.isFinite(upper)&&upper>=0&&upper<=1?[{line,over:upper,under:1-upper}]:[];
 });
 const central=rows.reduce<(typeof rows)[number]|null>((best,row)=>!best||Math.abs(row.over-.5)<Math.abs(best.over-.5)?row:best,null);
 return {rows,central,bookmaker};
}
