import {nbaHalfQuotes} from "../../../lib/iddaa-source";
import {parseDay,readBoard,turkeyDay} from "../../basketball/model";
export async function GET(request:Request){
 const now=Date.now(),today=turkeyDay(now);
 const date=new URL(request.url).searchParams.get("date")??today;
 if(!Number.isFinite(parseDay(date))||Math.abs(parseDay(date)-parseDay(today))>7*86_400_000)
  return Response.json({error:"Bugünden en fazla 7 gün uzakta bir tarih seç."},{status:400});
 try{
  const board=await readBoard(date,now,fetch,nbaHalfQuotes);
  return Response.json(board,{headers:{"Cache-Control":board.partial?"no-store":"public, max-age=45, s-maxage=90"}});
 }catch{return Response.json({error:"NBA fikstürü şu anda alınamadı. Lütfen yeniden dene."},{status:503,headers:{"Cache-Control":"no-store"}});}
}
