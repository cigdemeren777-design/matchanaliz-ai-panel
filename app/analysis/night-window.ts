const hour=3_600_000,day=24*hour;
/** The upcoming 00:00–06:00 Istanbul window. Before 06:00 it is the
 * current night; from 06:00 onward it is the following calendar night. */
export function nightWindow(now:number){
  if(!Number.isFinite(now))return null;
  const local=new Date(now+3*hour),midnight=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate())-3*hour;
  const start=midnight+(local.getUTCHours()<6?0:day);
  return {start,end:start+6*hour,day:new Date(start+3*hour).toISOString().slice(0,10)};
}
export function inNightWindow(kickoff:number,now:number){
  const window=nightWindow(now);
  return !!window&&Number.isFinite(kickoff)&&kickoff>now&&kickoff>=window.start&&kickoff<window.end;
}
