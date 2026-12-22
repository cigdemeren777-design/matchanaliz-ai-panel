import {sourceContext} from "./source-context";
import type {MatchReferee,RefereeProfile} from "../app/analysis/referee-profile";

export type RefereeRecord={id:string;kickoff:string;key:string;cards:number};

export async function refereeProfile(referee:MatchReferee,id:string,competition:string,cutoff:number,seen:RefereeRecord[]):Promise<RefereeProfile> {
  const earliest=cutoff-365*86_400_000,end=cutoff-2*3_600_000;
  const db=sourceContext()?.db;
  let saved:RefereeRecord[]=[];
  if(db){
    try{
      const rows=await db.prepare(`SELECT event_id AS id,kickoff,cards,json_extract(counts,'$.referee.key') AS key
        FROM matchanaliz_source_matches WHERE competition=? AND cards IS NOT NULL AND kickoff>=? AND kickoff<=?
        AND json_extract(counts,'$.referee.key')=? ORDER BY kickoff DESC LIMIT 30`)
        .bind(competition,new Date(earliest).toISOString(),new Date(end).toISOString(),referee.key).all<RefereeRecord>();
      saved=rows.results;
    }catch{/* The selected official remains available if storage is unavailable. */}
  }
  const samples=new Map<string,number|null>();
  for(const row of [...saved,...seen]){
    const time=Date.parse(row.kickoff);
    if(row.id===id||row.key!==referee.key||!(earliest<=time&&time<=end)||!Number.isSafeInteger(row.cards)||row.cards<0)continue;
    const before=samples.get(row.id);
    samples.set(row.id,before===undefined||before===row.cards?row.cards:null);
  }
  const totals=[...samples.values()].filter(value=>value!==null);
  return {name:referee.name,source:"https://www.espn.com/soccer/match/_/gameId/"+id,matches:totals.length,
    average:totals.length?totals.reduce((a,b)=>a+b,0)/totals.length:null};
}
