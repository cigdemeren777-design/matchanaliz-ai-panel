import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const db = new DatabaseSync(":memory:");
db.exec(readFileSync(new URL("drizzle/0001_brief_lyja.sql", root), "utf8"));
const owner = "owner@example.test";
let currentUser;
const env = {
  MATCHANALIZ_OWNER_EMAIL: owner,
  DB: {
    prepare(query) {
      return {
        bind(...params) {
          return {
            async run() { return { meta: db.prepare(query).run(...params) }; },
            async raw() {
              const statement = db.prepare(query);
              statement.setReturnArrays(true);
              return statement.all(...params);
            },
          };
        },
      };
    },
  },
};

const { outputFiles } = await build({
  stdin: {
    contents: `
      export { GET, POST, PATCH } from "./app/api/change-requests/route.ts";
      export { GET as signal } from "./app/api/change-requests/signal/route.ts";
      export { lastCompleteHour } from "./app/change-request-state.ts";`,
    resolveDir: root.pathname,
  },
  bundle: true, platform: "node", format: "esm", write: false,
  plugins: [{
    name: "hosted-runtime-test",
    setup(builder) {
      builder.onResolve({ filter: /^(cloudflare:workers|next\/headers|next\/navigation)$/ }, ({ path }) => ({
        path, namespace: "test-bindings",
      }));
      builder.onLoad({ filter: /.*/, namespace: "test-bindings" }, ({ path }) => ({
        contents: {
          "cloudflare:workers": "export const env = globalThis.changeRequestTest.env",
          "next/headers": "export const headers = globalThis.changeRequestTest.headers",
          "next/navigation": "export function redirect() {}",
        }[path],
      }));
    },
  }],
});

globalThis.changeRequestTest = {
  env,
  async headers() {
    return new Headers(currentUser ? {
      "oai-authenticated-user-id": currentUser.id,
      "oai-authenticated-user-email": currentUser.email,
    } : {});
  },
};
const { GET, POST, PATCH, signal, lastCompleteHour } = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64")
);
delete globalThis.changeRequestTest;

const origin = "https://example.test";
function request(method, body, from = origin) {
  return new Request(origin + "/api/change-requests", {
    method, headers: { Origin: from, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
}
const draft = { title: "Maç filtresi", message: "Geçmiş testlerde lig filtresi ekleyelim." };

test("request access, same-origin protection, and owner-only approval use the migrated database", async () => {
  assert.equal((await GET()).status, 401);
  assert.equal((await POST(request("POST", draft))).status, 401);
  currentUser = { id: "member", email: "member@example.test" };
  assert.equal((await POST(request("POST", draft, "https://other.test"))).status, 403);
  assert.equal((await POST(request("POST", { ...draft, message: "kısa" }))).status, 400);
  assert.equal((await POST(request("POST", { ...draft, message: "A".repeat(9_000) }))).status, 400);
  const posts = await Promise.all([POST(request("POST", draft)), POST(request("POST", draft))]);
  assert.deepEqual(posts.map(response => response.status).sort(), [201, 429]);
  const own = await (await GET()).json();
  assert.equal(own.canReview, false);
  assert.equal(own.requests.length, 1);
  const { id, status } = own.requests[0];
  assert.equal(status, "pending");
  assert.equal((await PATCH(request("PATCH", { id, status: "approved" }))).status, 403);
  currentUser = { id: "other", email: "other@example.test" };
  assert.deepEqual((await (await GET()).json()).requests, []);
  assert.equal((await POST(request("POST", { ...draft, title: "Maç sıralaması" }))).status, 201);
  currentUser = { id: "owner-id", email: owner };
  const all = await (await GET()).json();
  assert.equal(all.canReview, true);
  assert.equal(all.requests.length, 2);
  assert.equal((await PATCH(request("PATCH", { id, status: "applied" }))).status, 409);
  assert.equal((await PATCH(request("PATCH", { id, status: "approved" }))).status, 200);
  assert.equal((await PATCH(request("PATCH", { id, status: "declined" }))).status, 409);
  assert.equal((await PATCH(request("PATCH", { id, status: "applied" }))).status, 200);
  const other = all.requests.find(item => item.id !== id);
  assert.equal((await PATCH(request("PATCH", { id: other.id, status: "declined" }))).status, 200);
  currentUser = { id: "member", email: "member@example.test" };
  const final = await (await GET()).json();
  assert.deepEqual(final.requests.map(item => item.status), ["applied"]);
});

test("notification exposes only a boolean for the last completed hour", async () => {
  currentUser = undefined;
  const now = Date.now();
  const { start, end } = lastCompleteHour(now);
  assert.equal(end - start, 3_600_000);
  assert.equal(end % 3_600_000, 0);
  assert.ok(end <= now);
  db.exec("DELETE FROM matchanaliz_change_requests");
  const add = db.prepare("INSERT INTO matchanaliz_change_requests VALUES (?, 'a', 'Ad', 'Başlık', 'Özel metin', 'pending', ?)");
  add.run("old", start - 1);
  add.run("current", end);
  assert.deepEqual(await (await signal()).json(), { newRequest: false });
  add.run("in-scope", start);
  assert.deepEqual(await (await signal()).json(), { newRequest: true });
});
