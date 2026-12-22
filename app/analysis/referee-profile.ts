import {normalize} from "./fixtures";

export type MatchReferee={key:string;name:string};
export type RefereeProfile={name:string;source:string;matches:number;average:number|null};

type Official={fullName?:string;displayName?:string;name?:string;position?:{name?:string;displayName?:string}};
export function matchReferee(officials:Official[]|undefined):MatchReferee|undefined {
  if(!Array.isArray(officials))return undefined;
  const names=new Map<string,string>();
  for(const official of officials){
    const role=official.position?.displayName??official.position?.name??"";
    const name=(official.fullName??official.displayName??official.name)?.trim();
    if(!["referee","main referee","center referee","head referee"].includes(normalize(role))||
      !name||name.length>100||name.trim().split(/\s+/).length<2)continue;
    names.set(normalize(name),name);
  }
  if(names.size!==1)return undefined;
  const [key,name]=[...names][0];
  return {key,name};
}
