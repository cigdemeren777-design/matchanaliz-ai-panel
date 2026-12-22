import {sameTeam,predictionCutoff} from "./fixtures";
import type {Score} from "./fixtures";
import {eventProbability,scoredBy} from "./model";
import type {Forecast} from "./model";
import {marketById} from "./score-markets";

export function formContext(f:Forecast,id:string,now:number) {
  const rule=marketById.get(id);
  if(!rule || rule.segment==="rest" || f.live || f.fixture.neutral || f.feed.league.cup ||
    f.basis==="national" || f.fixture.dateOnly) return null;
  const base=eventProbability(f,[id]);
  if(!Number.isFinite(base))return null;
  const {fixture}=f, cutoff=predictionCutoff(fixture,now);
  type Entry={home:boolean;away:boolean;reverse:boolean;hit:boolean;date:string;key:string};
  const rows:Entry[]=[];
  const firstResult=["iy-home","iy-draw","iy-away"].includes(id);
  let leagueN=0,leagueHits=0;
  const seen=new Set<string>();
  for(const r of f.feed.fixtures){
    if(r.id===fixture.id||r.neutral||!scoredBy(r,cutoff)||cutoff-Date.parse(r.kickoff)>3*365*86400000)continue;
    if(firstResult&&r.halfScore&&r.halfScore.every((v,i)=>Number.isInteger(v)&&v>=0&&v<=r.score[i])&&
      (r.periodObservedAt==null||r.periodObservedAt<=cutoff)){
      const leagueKey="league:"+[r.kickoff.slice(0,10),r.home,r.away].join("|");
      if(!seen.has(leagueKey)){
        seen.add(leagueKey);leagueN++;leagueHits+=Number(rule.test(r.halfScore));
      }
    }
    const home=sameTeam(r.home,fixture.home),away=sameTeam(r.away,fixture.away);
    const reverseHome=sameTeam(r.away,fixture.home),reverseAway=sameTeam(r.home,fixture.away);
    if(!(home||away||reverseHome||reverseAway))continue;
    const key=[r.kickoff.slice(0,10),r.home,r.away].join("|");
    if(seen.has(key))continue;
    const reverse=reverseHome||reverseAway;
    const orient=([h,a]:Score):Score=>reverse?[a,h]:[h,a];
    const full=orient(r.score),ht=r.halfScore?orient(r.halfScore):null;
    let hit:boolean;
    if(rule.segment==="full")hit=rule.test(full);
    else {
      if((r.periodObservedAt!=null&&r.periodObservedAt>cutoff)||!ht||ht.some((v,i)=>v<0||v>full[i]))continue;
      const second:Score=[full[0]-ht[0],full[1]-ht[1]];
      hit=rule.segment==="first"?rule.test(ht):rule.segment==="second"?rule.test(second):rule.combined!(ht,second,full);
    }
    seen.add(key);
    rows.push({home:home||reverseHome,away:away||reverseAway,reverse,hit,date:r.kickoff,key});
  }
  rows.sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
  // Each score contributes only once even when several samples overlap.
  const weights=new Map<string,number>();
  function sample(filter:(r:Entry)=>boolean,n:number,weight:number){
    const group=rows.filter(filter).slice(0,n);
    for(const r of group)weights.set(r.key,Math.max(weight,weights.get(r.key)??0));
    return {hits:group.filter(r=>r.hit).length,n:group.length};
  }
  const home=sample(r=>r.home,10,1),away=sample(r=>r.away,10,1);
  const local=sample(r=>r.home&&!r.reverse,10,1.25),visitor=sample(r=>r.away&&!r.reverse,10,1.25);
  const pair=sample(r=>r.home&&r.away,5,1.5);
  let sum=0,total=0;
  for(const r of rows){const w=weights.get(r.key)??0;sum+=Number(r.hit)*w;total+=w;}
  const adjusted=Math.min(home.n,away.n)<5?null:base+0.2*(sum-base*total)/(total+15);
  const leagueRate=leagueN>=60?leagueHits/leagueN:null;
  // The same blend for all three outcomes preserves their unit sum.
  const candidate=firstResult?(leagueRate===null?null:base*0.9+leagueRate*0.1):adjusted;
  return {firstResult,leagueRate,leagueN,candidate,base,adjusted,home,away,local,visitor,pair,unique:weights.size};
}
