import crypto from "node:crypto";
import { db, j } from "../db";

/**
 * Google OAuth（ユーザー本人の同意で GSC / GA4 を読む）。
 * サービスごとに別々に同意を取り、要求する権限は常に読み取り専用の1つだけにする。
 */
export type GoogleService = "gsc" | "ga4";

export const GOOGLE_SCOPES: Record<GoogleService, string> = {
  gsc: "https://www.googleapis.com/auth/webmasters.readonly",
  ga4: "https://www.googleapis.com/auth/analytics.readonly",
};

export const GOOGLE_SERVICE_LABELS: Record<GoogleService, string> = {
  gsc: "Google Search Console",
  ga4: "Google アナリティクス",
};

export const isGoogleService = (v: unknown): v is GoogleService => v === "gsc" || v === "ga4";

export interface GoogleProperty {
  id: string;
  label: string;
}

export interface GoogleConnection {
  project_id: number;
  service: GoogleService;
  property: string;
  properties: GoogleProperty[];
  last_error: string;
  last_synced_at: string | null;
  connected_at: string;
}

// ---------- 設定 ----------

function encryptionKey(): Buffer | null {
  const key = Buffer.from(process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ?? "", "base64");
  return key.length === 32 ? key : null;
}

function oauthConfig() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID ?? "";
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "";
  const redirectUri = process.env.GOOGLE_OAUTH_REDIRECT_URI ?? "";
  if (!clientId || !clientSecret || !URL.canParse(redirectUri) || !encryptionKey()) return null;
  return { clientId, clientSecret, redirectUri };
}

/**
 * GA4 は Google の審査に通るまで本番で要求しない（未確認アプリの警告と、
 * プロジェクト通算100人の上限を避けるため）。承認後に GOOGLE_OAUTH_GA4=on にする。
 */
export function googleOAuthAvailable(service: GoogleService): boolean {
  if (!oauthConfig()) return false;
  return service === "gsc" || process.env.GOOGLE_OAUTH_GA4 === "on";
}

function requireConfig() {
  const c = oauthConfig();
  if (!c) throw new Error("Google OAuth が未設定です（.env の GOOGLE_OAUTH_* と GOOGLE_TOKEN_ENCRYPTION_KEY）");
  return c;
}

/** 同意後の戻り先。リバースプロキシ配下でもずれないよう、設定済みのリダイレクトURIを基準にする */
export function appUrl(path: string): string {
  return new URL(path, requireConfig().redirectUri).toString();
}

export function redirectIsHttps(): boolean {
  return new URL(requireConfig().redirectUri).protocol === "https:";
}

// ---------- トークンの暗号化（AES-256-GCM） ----------

export function encryptToken(plain: string): string {
  const key = encryptionKey();
  if (!key) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY は32バイトをbase64で設定してください");
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function decryptToken(enc: string): string {
  const key = encryptionKey();
  if (!key) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY は32バイトをbase64で設定してください");
  const [iv, tag, body] = enc.split(".").map((s) => Buffer.from(s, "base64url"));
  const d = crypto.createDecipheriv("aes-256-gcm", key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(body), d.final()]).toString("utf8");
}

// ---------- 同意の開始と完了 ----------

export const OAUTH_COOKIE = "google_oauth";

/** 同意画面へ行く前に httpOnly Cookie へ入れ、戻りで照合する */
export interface OAuthPending {
  state: string;
  verifier: string;
  projectId: number;
  service: GoogleService;
}

export function newPending(projectId: number, service: GoogleService): OAuthPending {
  const rnd = () => crypto.randomBytes(32).toString("base64url");
  return { state: rnd(), verifier: rnd(), projectId, service };
}

export function parsePending(raw: string | undefined, state: string | null): OAuthPending | null {
  const p = j<OAuthPending | null>(raw, null);
  if (!p || !state || typeof p.state !== "string" || typeof p.verifier !== "string") return null;
  if (!Number.isInteger(p.projectId) || !isGoogleService(p.service)) return null;
  const a = Buffer.from(p.state);
  const b = Buffer.from(state);
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? p : null;
}

export function authorizationUrl(p: OAuthPending): string {
  const c = requireConfig();
  const u = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.search = new URLSearchParams({
    client_id: c.clientId,
    redirect_uri: c.redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES[p.service],
    access_type: "offline",
    prompt: "consent", // 再接続でも必ずリフレッシュトークンを受け取る
    state: p.state,
    code_challenge: crypto.createHash("sha256").update(p.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

class TokenError extends Error {
  constructor(readonly code: string) {
    super(`Google の認証に失敗しました（${code}）`);
  }
}

async function tokenRequest(params: Record<string, string>) {
  const c = requireConfig();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params }),
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string; refresh_token?: string; scope?: string; error?: string;
  };
  if (!res.ok || !body.access_token) throw new TokenError(body.error ?? `HTTP ${res.status}`);
  return { accessToken: body.access_token, refreshToken: body.refresh_token, scope: body.scope ?? "" };
}

/** 認可コードを交換して接続を保存する。プロパティ一覧の取得に失敗しても接続自体は残す */
export async function completeConnection(p: OAuthPending, code: string): Promise<"ok" | "scope" | "failed"> {
  let token;
  try {
    token = await tokenRequest({
      grant_type: "authorization_code", code, code_verifier: p.verifier, redirect_uri: requireConfig().redirectUri,
    });
  } catch (e) {
    console.error("Google OAuth:", (e as Error).message);
    return "failed";
  }
  if (!token.scope.split(" ").includes(GOOGLE_SCOPES[p.service])) return "scope";
  if (!token.refreshToken) return "failed";
  db()
    .prepare(
      `INSERT INTO google_connections (project_id, service, refresh_token) VALUES (?, ?, ?)
       ON CONFLICT(project_id, service) DO UPDATE SET refresh_token = excluded.refresh_token, property = '', properties = '[]',
         last_error = '', last_synced_at = NULL, connected_at = datetime('now')`,
    )
    .run(p.projectId, p.service, encryptToken(token.refreshToken));
  await refreshProperties(p.projectId, p.service, token.accessToken);
  return "ok";
}

// ---------- 接続の読み書き ----------

export function getConnection(projectId: number, service: GoogleService): GoogleConnection | null {
  // トークンは画面側へ渡さない
  const r = db()
    .prepare(
      "SELECT project_id, service, property, properties, last_error, last_synced_at, connected_at FROM google_connections WHERE project_id = ? AND service = ?",
    )
    .get(projectId, service) as (Omit<GoogleConnection, "properties"> & { properties: string }) | undefined;
  return r ? { ...r, properties: j(r.properties, []) } : null;
}

function storedToken(projectId: number, service: GoogleService): string | null {
  const r = db().prepare("SELECT refresh_token FROM google_connections WHERE project_id = ? AND service = ?").get(projectId, service) as
    | { refresh_token: string } | undefined;
  return r?.refresh_token ?? null;
}

export async function connectionAccessToken(projectId: number, service: GoogleService): Promise<string> {
  const enc = storedToken(projectId, service);
  if (!enc) throw new Error(`${GOOGLE_SERVICE_LABELS[service]}が未接続です`);
  let refresh: string;
  try {
    refresh = decryptToken(enc);
  } catch {
    throw new Error("保存済みの接続情報を復号できません。もう一度接続してください");
  }
  try {
    return (await tokenRequest({ grant_type: "refresh_token", refresh_token: refresh })).accessToken;
  } catch (e) {
    if (e instanceof TokenError && e.code === "invalid_grant") throw new Error("Google側で接続が無効になっています。もう一度接続してください");
    throw e;
  }
}

export function setConnectionResult(projectId: number, service: GoogleService, error: string) {
  db()
    .prepare(
      "UPDATE google_connections SET last_error = ?, last_synced_at = CASE WHEN ? = '' THEN datetime('now') ELSE last_synced_at END WHERE project_id = ? AND service = ?",
    )
    .run(error, error, projectId, service);
}

/** 一覧にあるプロパティだけを選択できる */
export function selectProperty(projectId: number, service: GoogleService, property: string): boolean {
  const c = getConnection(projectId, service);
  if (!c?.properties.some((p) => p.id === property)) return false;
  db().prepare("UPDATE google_connections SET property = ? WHERE project_id = ? AND service = ?").run(property, projectId, service);
  return true;
}

/**
 * 接続を解除する。Google 側の取り消しは同じユーザーがこのアプリに与えた許可をまとめて無効にしうるため、
 * ほかの接続が残っている間は手元のトークン削除だけにする。
 */
export async function disconnectGoogle(projectId: number, service: GoogleService) {
  const enc = storedToken(projectId, service);
  if (!enc) return;
  db().prepare("DELETE FROM google_connections WHERE project_id = ? AND service = ?").run(projectId, service);
  const { n } = db().prepare("SELECT COUNT(*) n FROM google_connections").get() as { n: number };
  if (n > 0) return;
  try {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: decryptToken(enc) }),
    });
  } catch (e) {
    console.error("Google の許可の取り消しに失敗:", (e as Error).message);
  }
}

// ---------- API 呼び出し ----------

export async function googleApi<T>(token: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Google API エラー（${res.status}）: ${(json.error?.message ?? "").slice(0, 300)}`);
  return json;
}

async function listProperties(service: GoogleService, token: string): Promise<GoogleProperty[]> {
  if (service === "gsc") {
    const r = await googleApi<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(
      token, "https://www.googleapis.com/webmasters/v3/sites",
    );
    return (r.siteEntry ?? [])
      .filter((s) => s.permissionLevel !== "siteUnverifiedUser")
      .map((s) => ({ id: s.siteUrl, label: s.siteUrl.replace(/^sc-domain:/, "ドメイン: ") }));
  }
  const out: GoogleProperty[] = [];
  let pageToken = "";
  do {
    const r = await googleApi<{
      accountSummaries?: { displayName?: string; propertySummaries?: { property: string; displayName?: string }[] }[];
      nextPageToken?: string;
    }>(token, `https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200&pageToken=${encodeURIComponent(pageToken)}`);
    for (const a of r.accountSummaries ?? [])
      for (const p of a.propertySummaries ?? []) {
        const id = p.property.replace(/^properties\//, "");
        out.push({ id, label: `${a.displayName ?? ""} / ${p.displayName ?? id}（${id}）` });
      }
    pageToken = r.nextPageToken ?? "";
  } while (pageToken);
  return out;
}

export async function refreshProperties(projectId: number, service: GoogleService, token?: string) {
  let error = "";
  try {
    const list = await listProperties(service, token ?? (await connectionAccessToken(projectId, service)));
    db().prepare("UPDATE google_connections SET properties = ? WHERE project_id = ? AND service = ?").run(JSON.stringify(list), projectId, service);
  } catch (e) {
    error = (e as Error).message;
  }
  db().prepare("UPDATE google_connections SET last_error = ? WHERE project_id = ? AND service = ?").run(error, projectId, service);
}
