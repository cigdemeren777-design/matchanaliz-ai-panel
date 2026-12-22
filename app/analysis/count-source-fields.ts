import type {Score} from "./fixtures";

function count(value:string|undefined) {
  const raw=value?.trim()??"";
  return /^\d{1,2}$/.test(raw)?Number(raw):null;
}

export function readCountPair(values:Record<string,string>,field:string):Score|null {
  const home=count(values["home_"+field]),away=count(values["away_"+field]);
  return home===null||away===null?null:[home,away];
}

export function readFirstHalfCorners(values:Record<string,string>):Score|null {
  const first=readCountPair(values,"corners_1h");
  return first&&["home","away"].every((side,i)=>{
    const full=count(values[side+"_corners"]),second=count(values[side+"_corners_2h"]);
    return full===null || (first[i]<=full && (second===null||first[i]+second===full));
  })?first:null;
}
