import {sameTeam} from "../app/analysis/fixtures";
import type {Fixture} from "../app/analysis/fixtures";

export const jLeagueSlug="JPN_1_j1-league";
const origin="https://www.jleague.jp";
const minute=60_000;
type Team={fullName?:string;score?:number};
type Row={id?:string;state?:string;detailHref?:string;time?:string;homeTeam?:Team;awayTeam?:Team};

function arrayAt(source:string,start:number):unknown{
 let depth=0,quoted=false,escape=false;
 for(let i=start;i<source.length;i++){
  const c=source[i];
  if(quoted){if(escape)escape=false;else if(c==="\\")escape=true;else if(c==='"')quoted=false;continue;}
  if(c==='"')quoted=true;
  else if(c==="[")depth++;
  else if(c==="]"&&--depth===0){try{return JSON.parse(source.slice(start,i+1));}catch{return null;}}
 }
 return null;
}

export function reconcileJLeagueFinals(fixtures:Fixture[],html:string,now:number,observedAt=now){
 const groups=/<script>self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)<\/script>/g;
 const payload=[...html.matchAll(groups)].map(m=>JSON.parse(m[1]) as string).join("");
 const rows=new Map<string,{id:string;home:string;away:string;h:number;a:number;when:number;path:string}>();
 const conflicts=new Set<string>();
 for(const group of payload.matchAll(/"gameKindId":2,[^{}\[\]]{0,160}"leagueName":"j1",[^{}\[\]]{0,180}"matchDate":"\$D(\d{4}-\d{2}-\d{2})T00:00:00\.000Z",[^{}\[\]]{0,140}"matches":\[/g)){
  const day=group[1], weekday=arrayAt(payload,group.index!+group[0].length-1);
  if(!Array.isArray(weekday)||weekday.length>30)continue;
  for(const row of weekday as Row[]){
   if(!row||row.state!=="game-over"||!row.id||!/^[0-9]{10}$/.test(row.id)||!row.id.startsWith(day.replaceAll("-",""))||
    !row.detailHref||!/^\/match\/j1\/\d{4}\/\d{6}$/.test(row.detailHref)||!row.time||!/^\d\d:\d\d$/.test(row.time))continue;
   const home=row.homeTeam?.fullName,away=row.awayTeam?.fullName,h=row.homeTeam?.score,a=row.awayTeam?.score;
   const when=Date.parse(day+"T"+row.time+":00+09:00");
   if(typeof home!=="string"||typeof away!=="string"||typeof h!=="number"||typeof a!=="number"||
    ![h,a].every(x=>Number.isInteger(x)&&x>=0&&x<=30)||!Number.isFinite(when))continue;
   const entry={id:row.id,home,away,h,a,when,path:row.detailHref}, prior=rows.get(row.id);
   if(prior&&JSON.stringify(prior)!==JSON.stringify(entry))conflicts.add(row.id);
   rows.set(row.id,entry);
  }
 }
 return fixtures.map(f=>{
  const kickoff=Date.parse(f.kickoff);
  if(f.score||f.dateOnly||!Number.isFinite(kickoff)||now-kickoff<90*minute||now-kickoff>36*60*minute)return f;
  const matches=[...rows.values()].filter(r=>!conflicts.has(r.id)&&r.when+90*minute<=now&&
    Math.abs(r.when-kickoff)<=5*minute&&sameTeam(r.home,f.home)&&sameTeam(r.away,f.away));
  if(matches.length!==1)return f;
  const m=matches[0];
  return {...f,score:[m.h,m.a] as [number,number],live:undefined,regularTimeVerified:true,
   scoreObservedAt:new Date(observedAt).toISOString(),sourceUrl:origin+"/en"+m.path+"/"};
 });
}

export async function readJLeagueFinals(fixtures:Fixture[],request:typeof fetch,now:number){
 const response=await request(origin+"/en/j1/match/",{signal:AbortSignal.timeout(4500),cache:"no-store"});
 if(!response.ok)return fixtures;
 const html=await response.text();if(html.length>2_000_000)return fixtures;
 return reconcileJLeagueFinals(fixtures,html,now,Math.max(now,Date.now()));
}
