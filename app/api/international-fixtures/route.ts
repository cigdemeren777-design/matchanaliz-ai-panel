import {leagues} from "../../analysis/league-catalog";
import {internationalCodes} from "../../analysis/international-catalog";
import {readInternationalLeague} from "../../analysis/international-source";
import {attachNationalHistory} from "../../analysis/national-history";
import archive from "../../data/national-history.json";
import {storedFixtureFetch} from "../../../lib/source-fetch";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 const q=new URL(request.url).searchParams,slug=q.get("league")??"",year=Number(q.get("year")),now=new Date().getUTCFullYear();
 if(!Object.hasOwn(internationalCodes,slug)||!Number.isInteger(year)||year<now-1||year>now+1)return Response.json({error:"Organizasyon veya yıl geçersiz."},{status:400});
 try{return Response.json(attachNationalHistory(await readInternationalLeague(leagues.find(l=>l.slug===slug)!,year,storedFixtureFetch()),archive,Date.now()),{headers:{"Cache-Control":"public, max-age=60, s-maxage=120"}});}
 catch{return Response.json({error:"Milli takım fikstürü şu anda alınamadı."},{status:503});}
}
