import {teamKey} from "./fixtures";

export type SeriesSelection={market:string;label:string;family:string;p:number;odd:null;reasons:string[]};
export type SeriesHistory={id:string;kickoff:string;home:string;away:string;score:[number,number];halfScore:[number,number]|null;shots:[number,number]|null};
export type SeriesMatch={id:string;fixtureId:string;leagueId:string;league:string;home:string;away:string;kickoff:string;day:string;source:string;model:string;basis:string;leagueSample:number;homeSample:number;awaySample:number;expectedGoals:[number,number];history:[string[],string[]];selections:SeriesSelection[]};
export type DailySeries={id:string;generatedAt:string;engineHash:string;sourceCommit:string;count:number;legacyCount:number;startDay:string;endDay:string;days:Array<{day:string;count:number}>;matches:SeriesMatch[];history:Record<string,SeriesHistory>;sources:Array<{leagueId:string;url:string;sha256:string;fetchedAt:string}>;limitations:string[]};
export const seriesDay=(time:number)=>new Date(time+3*3_600_000).toISOString().slice(0,10);
export function fixtureDayKey(home:string,away:string,day:string){return JSON.stringify([teamKey(home),teamKey(away),day]);}

/** Find the earliest uninterrupted calendar block with enough distinct fixtures. */
export function selectDailySeries<T extends {id:string;home:string;away:string;kickoff:string;priority:number}>(input:T[],target:number,now:number) {
  if(!Number.isSafeInteger(target)||target<1)throw new Error("Geçersiz seri büyüklüğü.");
  const groups=new Map<string,T[]>(),seen=new Set<string>();
  for(const row of [...input].sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id))){
    const kickoff=Date.parse(row.kickoff);if(!Number.isFinite(kickoff)||kickoff<=now)continue;
    const day=seriesDay(kickoff),key=fixtureDayKey(row.home,row.away,day);
    if(seen.has(key))continue;seen.add(key);groups.set(day,[...(groups.get(day)??[]),row]);
  }
  let block:Array<[string,T[]]>=[],available=0;
  for(const entry of [...groups.entries()].sort(([a],[b])=>a.localeCompare(b))){
    const last=block.at(-1)?.[0];
    if(last&&Date.parse(entry[0])-Date.parse(last)!==86_400_000){block=[];available=0;}
    block.push(entry);available+=entry[1].length;
    if(available<target)continue;
    if(block.length>target)throw new Error("Her güne bir maç ayırmak için hedef yetersiz.");
    const chosen:T[]=[];
    for(let level=0;chosen.length<target;level++)for(const [,rows] of block){if(chosen.length===target)break;if(rows[level])chosen.push(rows[level]);}
    return chosen.sort((a,b)=>a.kickoff.localeCompare(b.kickoff)||a.id.localeCompare(b.id));
  }
  throw new Error("Kesintisiz günlük seri için yeterli doğrulanmış maç yok.");
}

/** Conditional model expectation; this never substitutes for an observed bookmaker quote. */
export function profitScenario(p:number,odd:number|null,stake:number){
  if(!Number.isFinite(p)||p<=0||p>=1||!Number.isFinite(stake)||stake<=0||stake>100_000) return null;
  if(odd!==null&&(!Number.isFinite(odd)||odd<=1||odd>10_000))return null;
  return {breakEven:1/p,expectedNet:odd===null?null:stake*(p*odd-1),winNet:odd===null?null:stake*(odd-1),lossNet:-stake};
}
