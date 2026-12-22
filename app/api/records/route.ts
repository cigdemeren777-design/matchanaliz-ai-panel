import { and, eq } from "drizzle-orm";
import { getChatGPTUser } from "../../chatgpt-auth";
import { getDb } from "../../../db";
import { workspaces } from "../../../db/schema";
import { baseMatches, emptyWorkspace, picks, workspaceSchema } from "../../data/records";
import {readLimitedBody} from "../../../lib/request-body";

export const dynamic = "force-dynamic";

function json(data:unknown, status=200) {
  return Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
}

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return json({error:"Kaydetmek için ChatGPT hesabınla giriş yap."},401);
  try {
    const row = await getDb().select().from(workspaces).where(eq(workspaces.owner,user.userId)).get();
    return json(row ? {revision:row.revision,data:JSON.parse(row.data)} : {revision:0,data:emptyWorkspace});
  } catch {
    return json({error:"Kayıtlar şu anda yüklenemedi."},503);
  }
}

export async function PUT(request:Request) {
  const user = await getChatGPTUser();
  if (!user) return json({error:"Kaydetmek için ChatGPT hesabınla giriş yap."},401);
  if (request.headers.get("origin") !== new URL(request.url).origin) return json({error:"İstek kaynağı geçersiz."},403);
  const body=await readLimitedBody(request,1_200_000);
  if(body.kind==="oversized")return json({error:"Kayıt alanı sınırına ulaşıldı."},413);
  if(body.kind!=="ready")return json({error:"Kayıt biçimi okunamadı."},400);
  const raw=body.text;
  let input;
  try { input = JSON.parse(raw); } catch { return json({error:"Kayıt biçimi okunamadı."},400); }
  if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0) return json({error:"Kayıt sürümü geçersiz."},400);
  const parsed = workspaceSchema.safeParse(input.data);
  if (!parsed.success) return json({error:parsed.error.issues[0]?.message ?? "Kayıt alanlarını kontrol et."},400);
  const revision = input.revision + 1;
  try {
    const db = getDb();
    const previous = await db.select().from(workspaces).where(eq(workspaces.owner,user.userId)).get();
    if ((previous?.revision ?? 0) !== input.revision) return json({error:"Kayıt başka bir oturumda güncellendi. Veriler yeniden yüklendi, düzenlemeni tekrar kaydet."},409);
    // Only immutable matches are needed here. Other legacy fields may fail a
    // tightened validator; users must still be able to submit corrected data.
    const prior = previous ? workspaceSchema.shape.matches.parse(JSON.parse(previous.data).matches) : {};
    for (const [id, old] of Object.entries(prior)) {
      if (!old.fixtureId) continue;
      const next = parsed.data.matches[id];
      if (!next) return json({error:"Kilitli model tahmini silinemez."},400);
      next.locked=old.locked;
      next.predictedAt=old.predictedAt;
      if (JSON.stringify(next) !== JSON.stringify(old)) return json({error:"Kilitli model tahmini değiştirilemez."},400);
    }
    for (const [id, match] of Object.entries(parsed.data.matches)) {
      if (id !== match.id || !id.startsWith("MAN-")) return json({error:"Maç kimliği geçersiz."},400);
      if (!match.fixtureId) { delete match.locked; continue; }
      if (prior[id]?.fixtureId) continue;
      const fixture = baseMatches.find(m=>m.id===match.fixtureId&&m.cohort==="forward"&&m.locked&&!m.fixtureId);
      const today = new Date().toLocaleDateString("en-CA",{timeZone:"Europe/Istanbul"});
      if (!fixture || fixture.date <= today || match.cohort!=="forward" || match.market!=="1X2" ||
          !match.prob || !match.sourceUrl || match.model.toLowerCase()==="poisson" ||
          match.prob[picks.indexOf(match.pick as typeof picks[number])] < Math.max(...match.prob)-.001 ||
          [match.home,match.away,match.league,match.date].join("|")!==[fixture.home,fixture.away,fixture.league,fixture.date].join("|")) {
        return json({error:"Karşılaştırma tahmini için maç gününden önce geçerli bir kaynak ve 1X2 dağılımı gir."},400);
      }
      if ([...baseMatches, ...Object.values(parsed.data.matches)].some(m=>m.id!==id&&m.fixtureId===match.fixtureId&&m.model.toLocaleLowerCase("tr-TR")===match.model.toLocaleLowerCase("tr-TR"))) {
        return json({error:"Bu model için maçta zaten kilitli bir kayıt var."},400);
      }
      match.locked=true;
      match.predictedAt=new Date().toISOString();
    }
    const data = JSON.stringify(parsed.data);
    const affected = input.revision === 0
      ? await db.insert(workspaces).values({owner:user.userId,revision,data}).onConflictDoNothing().returning({revision:workspaces.revision})
      : await db.update(workspaces).set({revision,data}).where(and(eq(workspaces.owner,user.userId),eq(workspaces.revision,input.revision))).returning({revision:workspaces.revision});
    if (!affected.length) return json({error:"Kayıt başka bir oturumda güncellendi. Veriler yeniden yüklendi, düzenlemeni tekrar kaydet."},409);
    return json({revision,data:parsed.data});
  } catch {
    return json({error:"Kayıt şu anda kaydedilemedi. Formdaki değişiklikleri tekrar deneyebilirsin."},503);
  }
}
