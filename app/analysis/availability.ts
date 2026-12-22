// Same cap and coefficients in the live, opt-in scenario and the historical replay.
export function availabilityGoals(home:number,away:number,homeOut:number,awayOut:number,homeChanges=0,awayChanges=0){
  const effect=(out:number,changes:number)=>Math.min(.06,out*.015+changes*.005);
  const h=effect(homeOut,homeChanges),a=effect(awayOut,awayChanges);
  return [home*(1-h)*(1+a),away*(1-a)*(1+h)] as const;
}

type Snapshot={time:string;sha:string;teams:Record<string,number[]>};
export function availabilityAt(snapshots:Snapshot[],kickoff:string,home:number,away:number){
  const start=Date.parse(kickoff);
  if(!Number.isFinite(start)||home===away)return null;
  const valid=(v:number[])=>Array.isArray(v)&&v.length===5&&v.every(x=>Number.isInteger(x)&&x>=0)&&
    v[0]>=11&&v[1]+v[2]<=v[0]&&v[3]<=v[1]&&v[4]<=v[2];
  return snapshots.filter(s=>{
    const age=start-Date.parse(s.time);
    return age>=3600000&&age<=7*86400000&&valid(s.teams[home])&&valid(s.teams[away]);
  }).sort((a,b)=>Date.parse(b.time)-Date.parse(a.time))[0]??null;
}
