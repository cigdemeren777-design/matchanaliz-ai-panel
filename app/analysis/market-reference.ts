import {quoteFor} from "./iddaa-odds";
import type {IddaaSnapshot} from "./iddaa-odds";

// Comparison only. Proportional margin removal is not an independent model,
// does not prove that a price is correct, and never replaces model probability.
export function marketReferenceFor(snapshot:IddaaSnapshot|null,market:string,now:number):number|undefined {
  if(!snapshot||snapshot.mode!=="prematch")return;
  const prefix=market.startsWith("iy-")?"iy-":"",pick=market.slice(prefix.length);
  let group:string[],selected:number[];
  if(["home","draw","away","1x","x2","12"].includes(pick)){
    group=["home","draw","away"].map(id=>prefix+id);
    selected=({home:[0],draw:[1],away:[2],"1x":[0,1],x2:[1,2],"12":[0,2]} as Record<string,number[]>)[pick];
  }else if(pick==="btts"||pick==="no-btts"){
    group=[prefix+"btts",prefix+"no-btts"];selected=[pick==="btts"?0:1];
  }else{
    const count=market.match(/^(count:(?:corners|cornersFirstHalf):)(over|under):(.+)$/);
    const total=market.match(/^(iy-)?(over|under)-(.+)$/);
    if(count){group=[count[1]+"over:"+count[3],count[1]+"under:"+count[3]];selected=[count[2]==="over"?0:1];}
    else if(total){group=[(total[1]??"")+"over-"+total[3],(total[1]??"")+"under-"+total[3]];selected=[total[2]==="over"?0:1];}
    else return;
  }
  const odds=group.map(id=>quoteFor(snapshot,id,now));
  if(odds.some(value=>value===null))return;
  const implied=odds.map(value=>1/value!),sum=implied.reduce((a,b)=>a+b,0);
  return selected.reduce((n,index)=>n+implied[index],0)/sum;
}
