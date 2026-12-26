import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aio-google-"));
Object.assign(process.env, {
  DATABASE_PATH: path.join(dir, "t.db"),
  GOOGLE_OAUTH_CLIENT_ID: "cid", GOOGLE_OAUTH_CLIENT_SECRET: "sec",
  GOOGLE_OAUTH_REDIRECT_URI: "https://app.example/api/google/callback",
  GOOGLE_TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
});

import { db } from "../src/lib/db";
import * as g from "../src/lib/site/google-oauth";
import { fetchGsc, gscSummary, pacificDate, saveGsc } from "../src/lib/site/gsc";

type Call = { url: string; body: string };
let calls: Call[] = [];
let reply: (url: string, body: string) => [number, unknown] = () => [500, {}];
const realFetch = globalThis.fetch;
globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
  const call = { url: String(url), body: String(init?.body ?? "") };
  calls.push(call);
  const [status, json] = reply(call.url, call.body);
  return new Response(JSON.stringify(json), { status });
}) as typeof fetch;
after(() => { globalThis.fetch = realFetch; fs.rmSync(dir, { recursive: true, force: true }); });

let pid = 0;
beforeEach(() => {
  calls = [];
  delete process.env.GOOGLE_OAUTH_GA4;
  db().exec("DELETE FROM projects");
  pid = Number(db().prepare("INSERT INTO projects (name, brand_name) VALUES ('p', 'p')").run().lastInsertRowid);
});

const google = (scope: string, refresh = "rt-1") => (url: string): [number, unknown] => {
  if (url.endsWith("/token")) return [200, { access_token: "at", refresh_token: refresh, scope }];
  if (url.endsWith("/sites")) return [200, { siteEntry: [
    { siteUrl: "sc-domain:a.example", permissionLevel: "siteOwner" }, { siteUrl: "https://b.example/", permissionLevel: "siteUnverifiedUser" },
  ] }];
  if (url.includes("accountSummaries")) return url.endsWith("pageToken=")
    ? [200, { accountSummaries: [{ displayName: "A", propertySummaries: [{ property: "properties/1", displayName: "P1" }] }], nextPageToken: "n" }]
    : [200, { accountSummaries: [{ displayName: "B", propertySummaries: [{ property: "properties/2" }] }] }];
  return [200, {}];
};

test("同意URL: 読み取り専用の権限を1つだけ要求し、PKCEを付ける", () => {
  const p = g.newPending(pid, "gsc");
  const q = new URL(g.authorizationUrl(p)).searchParams;
  assert.equal(q.get("scope"), "https://www.googleapis.com/auth/webmasters.readonly");
  assert.equal(q.get("access_type"), "offline");
  assert.equal(q.get("code_challenge"), crypto.createHash("sha256").update(p.verifier).digest("base64url"));
});

test("GA4 は GOOGLE_OAUTH_GA4=on のときだけ使える", () => {
  assert.equal(g.googleOAuthAvailable("gsc"), true);
  assert.equal(g.googleOAuthAvailable("ga4"), false);
  process.env.GOOGLE_OAUTH_GA4 = "on";
  assert.equal(g.googleOAuthAvailable("ga4"), true);
});

test("state が一致しない戻りは拒否する", () => {
  const p = g.newPending(1, "gsc");
  assert.deepEqual(g.parsePending(JSON.stringify(p), p.state), p);
  assert.equal(g.parsePending(JSON.stringify(p), "x"), null);
  assert.equal(g.parsePending(JSON.stringify(p), null), null);
  assert.equal(g.parsePending(undefined, p.state), null);
  assert.equal(g.parsePending("{", p.state), null);
});

test("接続: トークンは暗号化して保存し、閲覧できるプロパティだけを選べる", async () => {
  reply = google(g.GOOGLE_SCOPES.gsc);
  assert.equal(await g.completeConnection(g.newPending(pid, "gsc"), "code"), "ok");
  const raw = (db().prepare("SELECT refresh_token t FROM google_connections").get() as { t: string }).t;
  assert.ok(!raw.includes("rt-1"));
  assert.equal(g.decryptToken(raw), "rt-1");
  const c = g.getConnection(pid, "gsc")!;
  assert.ok(!("refresh_token" in c));
  assert.deepEqual(c.properties.map((p) => p.id), ["sc-domain:a.example"]);
  assert.equal(g.selectProperty(pid, "gsc", "https://b.example/"), false);
  assert.equal(g.selectProperty(pid, "gsc", "sc-domain:a.example"), true);
});

test("接続: GA4 のプロパティ一覧は全ページを読む", async () => {
  reply = google(g.GOOGLE_SCOPES.ga4);
  await g.completeConnection(g.newPending(pid, "ga4"), "code");
  assert.deepEqual(g.getConnection(pid, "ga4")!.properties.map((p) => p.id), ["1", "2"]);
});

test("接続: 権限のチェックを外された場合は保存しない", async () => {
  reply = google("openid");
  assert.equal(await g.completeConnection(g.newPending(pid, "gsc"), "code"), "scope");
  assert.equal(g.getConnection(pid, "gsc"), null);
});

test("Google側で取り消された接続は再接続を案内する", async () => {
  reply = google(g.GOOGLE_SCOPES.gsc);
  await g.completeConnection(g.newPending(pid, "gsc"), "code");
  reply = () => [400, { error: "invalid_grant" }];
  await assert.rejects(g.connectionAccessToken(pid, "gsc"), /もう一度接続/);
});

test("解除: ほかの接続が残る間はGoogle側の許可を取り消さない", async () => {
  reply = google(`${g.GOOGLE_SCOPES.gsc} ${g.GOOGLE_SCOPES.ga4}`);
  await g.completeConnection(g.newPending(pid, "gsc"), "code");
  await g.completeConnection(g.newPending(pid, "ga4"), "code");
  calls = [];
  await g.disconnectGoogle(pid, "gsc");
  assert.equal(calls.length, 0);
  assert.equal(g.getConnection(pid, "gsc"), null);
  await g.disconnectGoogle(pid, "ga4");
  assert.deepEqual(calls.map((c) => c.url), ["https://oauth2.googleapis.com/revoke"]);
  assert.match(calls[0].body, /token=rt-1/);
});

test("GSC: 生成AIはクエリ別に要求せず、全体の内数として保存する", async () => {
  reply = (_url, body) => {
    const b = JSON.parse(body);
    const ai = b.scope === "generativeAi";
    const key = { date: "2026-12-01", page: "https://a.example/x", query: "q" }[b.dimensions[0] as "date"];
    return [200, { rows: [{ keys: [key], clicks: ai ? 1 : 10, impressions: ai ? 20 : 100, ...(ai ? {} : { position: 3.2 }) }] }];
  };
  const rows = await fetchGsc("at", "sc-domain:a.example", 28);
  assert.ok(calls.every((c) => c.url.includes("/sites/sc-domain%3Aa.example/")));
  const bodies = calls.map((c) => JSON.parse(c.body));
  assert.ok(!bodies.some((b) => b.scope === "generativeAi" && b.dimensions[0] === "query"));
  saveGsc(pid, rows);
  const s = gscSummary(pid);
  assert.deepEqual([s.overall.clicks, s.ai.clicks], [10, 1]);
  assert.deepEqual(s.pages[0], { page: "https://a.example/x", clicks: 10, impressions: 100, aiClicks: 1, aiImpressions: 20 });
  assert.equal(s.queries[0].position, 3.2);
});

test("GSC: 日付は米国太平洋時間で数える", () => {
  assert.equal(pacificDate(1, new Date("2026-12-26T05:00:00Z")), "2026-12-24");
});
