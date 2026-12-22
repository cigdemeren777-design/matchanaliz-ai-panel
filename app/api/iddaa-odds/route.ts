import {readIddaaOdds} from "../../../lib/iddaa-source";
import {iddaaSource,iddaaLiveSource} from "../../analysis/iddaa-odds";

export const dynamic="force-dynamic";
export async function GET(request:Request) {
  const params=new URL(request.url).searchParams;
  const home=params.get("home")?.trim()??"",away=params.get("away")?.trim()??"";
  const kickoff=Date.parse(params.get("kickoff")??""),now=Date.now();
  if (!home||!away||home===away||home.length>100||away.length>100||!Number.isFinite(kickoff)||
    kickoff<now-7*86_400_000||kickoff>now+90*86_400_000)
    return Response.json({error:"Geçersiz maç bilgisi."},{status:400,headers:{"Cache-Control":"no-store"}});
  let result=await readIddaaOdds(home,away,kickoff,now);
  const serverNow=Date.now(),mode=serverNow>=kickoff?"live":"prematch";
  // A slow provider request must not return pre-match prices after kickoff.
  if(result.status==="ready"&&result.mode!==mode)result={status:"unavailable",mode,source:mode==="live"?iddaaLiveSource:iddaaSource,markets:[]};
  console.info("iddaa-odds",JSON.stringify({status:result.status,mode:result.mode,eventId:result.eventId,partial:result.partial,
    linked:result.markets.reduce((count,market)=>count+(market.statusVerified===true?market.outcomes.filter(outcome=>outcome.marketId).length:0),0)}));
  return Response.json({...result,serverNow},{status:result.status==="unavailable"?503:200,headers:{"Cache-Control":"no-store"}});
}
