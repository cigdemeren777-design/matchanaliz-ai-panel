import {lt} from "drizzle-orm";
import {getDb} from "../../../../db";
import {couponSync} from "../../../../db/schema";
import {recoverCountResults} from "../../../../lib/count-journal-store";
import {updateProspectiveCountPilot} from "../../../../lib/prospective-count-store";

export const dynamic="force-dynamic";

export async function POST() {
  const now=Date.now();
  try{
    const db=getDb(),availableAt=now+15*60_000;
    const [lease]=await db.insert(couponSync).values({id:2,availableAt}).onConflictDoUpdate({
      target:couponSync.id,set:{availableAt},setWhere:lt(couponSync.availableAt,now),
    }).returning({id:couponSync.id});
    if(!lease)return Response.json({ok:true,checked:0},{headers:{"Cache-Control":"no-store"}});
    const updated=await recoverCountResults(db,now);
    const pilot=await updateProspectiveCountPilot(db,now).catch(()=>{
      console.warn("prospective-count-pilot-unavailable");
      return null;
    });
    return Response.json({ok:true,...updated,...(pilot?{pilot}:{})},{headers:{"Cache-Control":"no-store"}});
  }catch{return Response.json({ok:false},{status:503,headers:{"Cache-Control":"no-store"}});}
}
