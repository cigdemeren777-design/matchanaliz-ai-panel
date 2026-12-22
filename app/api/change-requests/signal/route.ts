import { and, gte, lt } from "drizzle-orm";
import { getDb } from "../../../../db";
import { changeRequests } from "../../../../db/schema";
import { lastCompleteHour } from "../../../change-request-state";

export const dynamic = "force-dynamic";

export async function GET() {
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };
  try {
    const { start, end } = lastCompleteHour(Date.now());
    const found = await getDb().select({ id: changeRequests.id }).from(changeRequests).where(and(
      gte(changeRequests.createdAt, start), lt(changeRequests.createdAt, end),
    )).limit(1).get();
    // The unattended notification uses only this signal. Request details require sign-in.
    return Response.json({ newRequest: !!found }, { headers });
  } catch {
    return Response.json({ error: "Notification check unavailable" }, { status: 503, headers });
  }
}
