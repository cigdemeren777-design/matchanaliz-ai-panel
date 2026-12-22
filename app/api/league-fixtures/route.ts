import {leagues} from "../../analysis/league-catalog";
import {internationalCodes} from "../../analysis/international-catalog";
import {isWomensLeague} from "../../analysis/womens-catalog";
import {nationsLeagueId} from "../../analysis/nations-source";
import {enrichRecentScores} from "../../../lib/fixture-live";
import {readSearchLeague} from "../../../lib/league-fixtures";
import {storedFixtureFetch} from "../../../lib/source-fetch";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const params=new URL(request.url).searchParams,league=leagues.find(l=>l.id===params.get("league")),season=Number(params.get("season")),year=new Date().getUTCFullYear();
 if(!league||Object.hasOwn(internationalCodes,league.slug)||isWomensLeague(league.slug)||league.id===nationsLeagueId||!Number.isInteger(season)||season<year-2||season>year+1)return Response.json({error:"Lig veya sezon geçersiz."},{status:400});
 try{const feed=await readSearchLeague(league,season,storedFixtureFetch(),Date.now(),params.get("verify")==="1");
 return Response.json(await enrichRecentScores(feed,fetch,Date.now()),{headers:{"Cache-Control":"public, max-age=15, s-maxage=25"}});}
 catch{return Response.json({error:"Lig fikstürü alınamadı."},{status:503});}
}
