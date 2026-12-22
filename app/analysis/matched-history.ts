import recovery from "../data/detail-recovery-20261212.json";
import tffCheck from "../data/tff-first-league-checks.json";
import {normalize} from "./fixtures";
import type {Feed,Fixture,Score} from "./fixtures";
import {readCountPair} from "./count-source-fields";

const firstLeague="TUR_2_first-league";
type Report={at:number;extra:boolean;source:string;corroboration:string;events:string;rows:unknown[][]};
const reports:Readonly<Record<string,Report>>=recovery;
const key=(t:number,h:string,a:string)=>JSON.stringify([t,normalize(h),normalize(a)]);
const equal=(a:Score,b:Score)=>a[0]===b[0]&&a[1]===b[1];
function pair(value:unknown):Score|undefined{
  if(!Array.isArray(value)||value.length!==2||!value.every(k=>Number.isInteger(k)&&k>=0&&k<=60))return;
  return [value[0],value[1]];
}

// Rows contain UTC minute, ordered names, score, disputed fields, period card
// total and optional pairs (HT, on target, attempts, fouls, corners, cards).
// Disagreements suppress just that measurement, including an existing value.
function recover(row:Fixture,record:unknown[],ref:Report){
  if(!row.score||row.live||row.postponed||row.neutral||row.knockoutStage||row.promotionPlayoff||row.dateOnly||
     row.regularTimeVerified===false||row.resumeFrom||row.score[0]!==record[3]||row.score[1]!==record[4])return row;
  let mask=Number(record[5]);
  if(!Number.isInteger(mask)||mask<0||mask>63)return row;
  const reconcile=(existing:Score|undefined,addition:unknown,bit:number)=>{
    const next=pair(addition);
    if(existing&&next&&!equal(existing,next))mask|=bit;
    return mask&bit?undefined:existing??next;
  };
  const halfScore=reconcile(row.halfScore,record[7],1);
  const shots=reconcile(row.shots,record[8],2);
  const counts={...row.counts};
  const cards=Array.isArray(record[12])&&record[12].length===4?record[12]:[];
  const fields:[string,unknown,number][]=[
    ["shots",record[9],4],["fouls",record[10],8],["corners",record[11],16],
    ["yellow",cards.slice(0,2),32],["red",cards.slice(2),32],
  ];
  for(const [field,value,bit] of fields){
    const result=reconcile(readCountPair(counts,field)??undefined,value,bit);
    for(const i of [0,1] as const){
      const name=(i?"away_":"home_")+field;
      if(result)counts[name]=String(result[i]);
      else if(mask&bit)delete counts[name];
    }
  }
  if(mask&32)for(const name of ["home_yellow","away_yellow","home_red","away_red"])delete counts[name];
  const period=record[6];
  const cardPair=readCountPair(counts,"yellow"),dismissals=readCountPair(counts,"red");
  const observed=typeof period==="number"&&Number.isSafeInteger(period)&&period>=0&&cardPair&&dismissals&&
    dismissals.every(n=>n===0)&&period<=cardPair[0]+cardPair[1]?period:undefined;
  const firstHalfCardTotal=mask&32||observed!==undefined&&row.firstHalfCardTotal!==undefined&&observed!==row.firstHalfCardTotal?
    undefined:observed??row.firstHalfCardTotal;
  const updated:Fixture={...row,shots,halfScore,counts,firstHalfCardTotal,
    ...(mask?{disputedFields:mask}:{}),
    ...(observed!==undefined?{periodSourceUrl:ref.events,periodObservedAt:ref.at}:{}),
    ...(ref.extra?{statisticsSourceUrl:ref.source,statisticsCorroborationUrl:ref.corroboration,statisticsObservedAt:ref.at}:{})};
  return updated;
}

function patchDetails(fixtures:Fixture[],report:Report){
  const indexed=new Map<string,unknown[]|null>();
  for(const r of report.rows){
    const t=Number(r[0])*60_000;
    if(!Number.isSafeInteger(t)||t+10_800_000>report.at)continue;
    const k=key(t,String(r[1]),String(r[2]));
    indexed.set(k,indexed.has(k)?null:r);
  }
  const keys=fixtures.map(f=>key(Date.parse(f.kickoff),f.home,f.away));
  const seen=new Set<string>();
  for(const k of keys){if(seen.has(k))indexed.delete(k);else seen.add(k);}
  return fixtures.map((f,i)=>{
    const match=indexed.get(keys[i]);
    return match?recover(f,match,report):f;
  });
}

export function attachMatchDetails(feed:Feed,now:number):Feed{
  const {slug}=feed.league;
  const ref=Object.hasOwn(reports,slug)?reports[slug]:null;
  if(!ref||feed.season!==2026||feed.league.cup||!(now>=ref.at))return feed;
  const details={observedAt:ref.at,source:ref.source,corroboration:ref.corroboration,events:ref.events};
  if(slug===firstLeague){
    // Keep TFF ids, fixture times and future schedule. Never add a fixture from
    // a secondary calendar. Only historical scores agreed by two sources enter.
    if(now<tffCheck.schedule.at)return feed;
    const approved=feed.fixtures.filter(f=>!f.dateOnly&&!f.neutral&&!f.postponed&&!f.resumeFrom&&
      tffCheck.confirmed.some(([id,h,a,t])=>f.id===id&&f.home===h&&f.away===a&&f.kickoff===t));
    if(!approved.length)return feed;
    const history=ref.rows.flatMap((r,i)=>{
      const kickoff=new Date(Number(r[0])*60000).toISOString();
      const score=pair([r[3],r[4]]);
      const home=String(r[1]),away=String(r[2]);
      if(!score||Date.parse(kickoff)+10_800_000>ref.at||
        feed.fixtures.some(f=>f.home===home&&f.away===away))return [];
      return [{id:"tr1-evidence-"+i,home,away,kickoff,score,
        scoreObservedAt:new Date(ref.at).toISOString(),sourceUrl:ref.corroboration,regularTimeVerified:true}];
    });
    if(history.length<60)return feed;
    return {...feed,league:{...feed.league,forecastUnsupported:undefined},
      fixtures:[...feed.fixtures,...patchDetails(history,ref)],details:{...details,schedule:tffCheck.schedule.url}};
  }
  const fixtures=patchDetails(feed.fixtures,ref);
  const shotHistory=feed.shotHistory?{...feed.shotHistory,fixtures:patchDetails(feed.shotHistory.fixtures,ref)}:undefined;
  return {...feed,fixtures,...(shotHistory?{shotHistory}:{}),details};
}

export function firstLeagueReady(feed:Feed,f:Fixture,cutoff:number){
  if(feed.league.slug!==firstLeague)return true;
  return feed.season===2026&&feed.details?.schedule===tffCheck.schedule.url&&
    feed.details.observedAt<=cutoff&&tffCheck.schedule.at<=cutoff&&
    tffCheck.confirmed.some(([id,h,a,t])=>f.id===id&&f.home===h&&f.away===a&&f.kickoff===t);
}
