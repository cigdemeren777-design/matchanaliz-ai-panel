import { capturePilotSlot, pilotCoverage, pilotFixture } from "../../../lib/integrity-market-pilot";
import { sourceContext } from "../../../lib/source-context";

export const dynamic = "force-dynamic";
const reply = (data: unknown, status = 200) =>
  Response.json(data, {status, headers: {"Cache-Control":"no-store"}});

async function run(request: Request, capture: boolean) {
  const url = new URL(request.url);
  if (capture && request.headers.get("origin") !== url.origin) return reply({status:"forbidden"},403);
  const fixture = pilotFixture(url.searchParams);
  if (!fixture) return reply({status:"outside-pilot"});
  const db = sourceContext()?.db;
  if (!db) return reply({status:"unavailable"},503);
  try {
    if (capture) await capturePilotSlot(db, fixture);
    return reply(await pilotCoverage(db, fixture));
  } catch {
    return reply({status:"unavailable"},503);
  }
}

export const GET = (request: Request) => run(request, false);
export const POST = (request: Request) => run(request, true);
