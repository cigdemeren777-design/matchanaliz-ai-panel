import {getDb} from "../../../db";
import {getProspectiveCountSummary} from "../../../lib/prospective-count-store";

export const dynamic="force-dynamic";
export async function GET() {
  try {
    const summary=await getProspectiveCountSummary(getDb());
    return Response.json({status:"ready",...summary},{headers:{"Cache-Control":"public, max-age=120"}});
  }catch{
    return Response.json({status:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
