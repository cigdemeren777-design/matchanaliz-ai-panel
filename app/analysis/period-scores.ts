import {sameTeam} from "./fixtures";
import type {Score} from "./fixtures";
import type {EspnEvent,EspnSummary} from "./match-insights";

type Competition=NonNullable<EspnEvent["competitions"]>[number];
type Side=NonNullable<Competition["competitors"]>[number];
const goal=(v:unknown)=>["number","string"].includes(typeof v)&&/^\d{1,2}$/.test(String(v))?Number(v):NaN;
function names(side:Side){
  const team=side.team;
  return [team?.displayName,team?.shortDisplayName,team?.name].filter((s):s is string=>typeof s==="string"&&s.length>0);
}
function firstPeriod(side:Side,final:number){
  const lines=side.linescores;
  if(!Array.isArray(lines)||lines.length!==2)return;
  const byPeriod=[1,2].map(n=>lines.filter(line=>line?.period===n));
  if(!byPeriod.every(rows=>rows.length===1))return;
  const [first,second]=byPeriod.map(([row])=>goal(row.value));
  return first+second===final?first:undefined;
}

/** Only explicit period scores from an identified, completed regulation game. */
export function espnPeriodScore(competition:Competition,score:Score,summary?:EspnSummary):{halfScore?:Score;halfConflict?:true} {
  const type=competition.status?.type;
  if(type?.name!=="STATUS_FULL_TIME"&&!(type?.name==="STATUS_FINAL"&&type.shortDetail==="FT"))return {};
  if(!Array.isArray(competition.competitors)||competition.competitors.length!==2)return {};
  const [home,away]=["home","away"].map(side=>competition.competitors?.find(team=>team.homeAway===side));
  if(!home||!away)return {};
  const reports:Score[]=[];
  const h=firstPeriod(home,score[0]),a=firstPeriod(away,score[1]);
  if(h!==undefined&&a!==undefined)reports.push([h,a]);
  const matches=(side:Side,name:string)=>names(side).some(s=>sameTeam(s,name));
  const events=Array.isArray(summary?.commentary)?summary.commentary:[];
  const markers=Array.isArray(summary?.keyEvents)?summary.keyEvents:[];
  for(const entry of [...events,...markers.map(play=>({text:play?.text,play}))]){
    for(const text of [entry?.text,entry?.play?.text]){
      if(typeof text!=="string"||text.length>300)continue;
      const marker=text.trim().match(/^(First Half ends|Second Half begins)[.,:]?\s+([^,]+?)\s+(\d{1,2}),\s+([^,]+?)\s+(\d{1,2})\.?$/i);
      if(!marker)continue;
      const [,period,left,hg,right,ag]=marker;
      const noted=entry.play?.period?.number;
      if(noted!==undefined&&noted!==(/^first/i.test(period)?1:2))continue;
      if(!matches(home,left)||!matches(away,right)||matches(away,left)||matches(home,right))continue;
      if(+hg>score[0]||+ag>score[1])return {halfConflict:true};
      reports.push([+hg,+ag]);
    }
  }
  if(reports.some(pair=>pair[0]!==reports[0][0]||pair[1]!==reports[0][1]))return {halfConflict:true};
  return reports.length?{halfScore:reports[0]}:{};
}
