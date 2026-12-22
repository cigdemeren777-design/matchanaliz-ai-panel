import { env } from "cloudflare:workers";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getChatGPTUser } from "../../chatgpt-auth";
import { previousStatus, requestDecision, requestDraft } from "../../change-request-state";
import { getDb } from "../../../db";
import { changeRequests } from "../../../db/schema";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function isOwner(email: string) {
  return !!env.MATCHANALIZ_OWNER_EMAIL && email.toLowerCase() === env.MATCHANALIZ_OWNER_EMAIL.trim().toLowerCase();
}

function sameOrigin(request: Request) {
  return request.headers.get("origin") === new URL(request.url).origin;
}

async function input(request: Request): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let data = "";
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(data + decoder.decode());
      size += value.byteLength;
      if (size > 8192) {
        await reader.cancel();
        return null;
      }
      data += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
}

export async function GET() {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "ChatGPT hesabınla giriş yap." }, 401);
  const canReview = isOwner(user.email);
  try {
    const rows = await getDb().select({
      id: changeRequests.id, title: changeRequests.title, message: changeRequests.message,
      status: changeRequests.status, authorName: changeRequests.authorName, createdAt: changeRequests.createdAt,
    }).from(changeRequests).where(canReview ? undefined : eq(changeRequests.authorId, user.userId))
      .orderBy(asc(sql`CASE ${changeRequests.status} WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END`),
        desc(changeRequests.createdAt), desc(changeRequests.id)).limit(100);
    return json({ canReview, requests: rows });
  } catch {
    return json({ error: "Değişiklik istekleri yüklenemedi." }, 503);
  }
}

export async function POST(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "ChatGPT hesabınla giriş yap." }, 401);
  if (!sameOrigin(request)) return json({ error: "İstek kaynağı geçersiz." }, 403);
  const draft = requestDraft.safeParse(await input(request));
  if (!draft.success) return json({ error: "Başlık 4–90, açıklama 15–1500 karakter olmalı." }, 400);
  const now = Date.now();
  const { title, message } = draft.data;
  const authorName = user.fullName?.trim().slice(0, 90) || "ChatGPT kullanıcısı";
  try {
    // The check and insert run as one statement, even for simultaneous submissions.
    const result = await getDb().run(sql`
      INSERT INTO ${changeRequests} (id, author_id, author_name, title, message, status, created_at)
      SELECT ${crypto.randomUUID()}, ${user.userId}, ${authorName}, ${title}, ${message}, 'pending', ${now}
      WHERE NOT EXISTS (
        SELECT 1 FROM ${changeRequests}
        WHERE author_id = ${user.userId} AND created_at > ${now - 60_000}
      )`);
    if (result.meta.changes === 0) return json({ error: "Yeni bir istek göndermeden önce bir dakika bekle." }, 429);
    return json({ success: true }, 201);
  } catch {
    return json({ error: "İstek kaydedilemedi. Tekrar dene." }, 503);
  }
}

export async function PATCH(request: Request) {
  const user = await getChatGPTUser();
  if (!user) return json({ error: "ChatGPT hesabınla giriş yap." }, 401);
  if (!isOwner(user.email) || !sameOrigin(request)) return json({ error: "Bu işlem panel sahibine ait." }, 403);
  const decision = requestDecision.safeParse(await input(request));
  if (!decision.success) return json({ error: "İstek kimliği veya karar geçersiz." }, 400);
  const { id, status } = decision.data;
  try {
    const updated = await getDb().update(changeRequests).set({ status }).where(and(
      eq(changeRequests.id, id), eq(changeRequests.status, previousStatus[status]),
    )).returning({ id: changeRequests.id });
    if (!updated.length) return json({ error: "İsteğin durumu değişmiş olabilir. Liste yenilendi." }, 409);
    return json({ success: true });
  } catch {
    return json({ error: "Karar kaydedilemedi. Tekrar dene." }, 503);
  }
}
