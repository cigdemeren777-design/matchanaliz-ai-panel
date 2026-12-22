import {leagues} from "../../analysis/league-catalog";
import {womensChampionsSlug} from "../../analysis/womens-catalog";
import {readWomensChampions} from "../../analysis/womens-source";
import {storedFixtureFetch} from "../../../lib/source-fetch";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const season=Number(new URL(request.url).searchParams.get("season")),year=new Date().getUTCFullYear();
 if(!Number.isInteger(season)||season<year-2||season>year+1)return Response.json({error:"Sezon geçersiz."},{status:400});
 try{return Response.json(await readWomensChampions(leagues.find(league=>league.slug===womensChampionsSlug)!,season,storedFixtureFetch()),{headers:{"Cache-Control":"public, max-age=60, s-maxage=120"}});}
 catch{return Response.json({error:"Kadınlar Şampiyonlar Ligi fikstürü şu anda alınamadı."},{status:503});}
}
