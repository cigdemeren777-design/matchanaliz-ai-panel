import {leagues} from "../../analysis/league-catalog";
import {nationsLeagueId,readNationsLeague} from "../../analysis/nations-source";

export const dynamic = "force-dynamic";

export async function GET(request:Request) {
  const edition=Number(new URL(request.url).searchParams.get("edition"));
  if (!Number.isInteger(edition)||edition%2!==0||edition<2018||edition>new Date().getUTCFullYear()+1) {
    return Response.json({error:"Uluslar Ligi sezonu geçersiz."},{status:400});
  }
  try {
    const feed=await readNationsLeague(leagues.find(league=>league.id===nationsLeagueId)!,edition);
    return Response.json(feed,{headers:{"Cache-Control":"public, max-age=120, s-maxage=300"}});
  } catch {
    return Response.json({error:"UEFA kaynağı şu anda okunamadı."},{status:503});
  }
}
