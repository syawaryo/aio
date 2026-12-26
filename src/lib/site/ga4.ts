import crypto from "node:crypto";
import fs from "node:fs";
import { db, tx } from "../db";
import { classifyChannel } from "./bots";

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

function serviceAccount(): ServiceAccount | null {
  const raw =
    process.env.GA4_SERVICE_ACCOUNT_JSON ||
    (process.env.GA4_SERVICE_ACCOUNT_FILE && fs.existsSync(process.env.GA4_SERVICE_ACCOUNT_FILE)
      ? fs.readFileSync(process.env.GA4_SERVICE_ACCOUNT_FILE, "utf8")
      : "");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function ga4Configured() {
  return !!serviceAccount();
}

export function ga4ServiceEmail() {
  return serviceAccount()?.client_email ?? null;
}

async function accessToken(sa: ServiceAccount): Promise<string> {
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/analytics.readonly",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  })}`;
  const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${sig}` }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`GA4 認証に失敗: ${JSON.stringify(j).slice(0, 300)}`);
  return j.access_token;
}

export interface TrafficRow {
  date: string;
  source: string;
  medium: string;
  landing_page: string;
  sessions: number;
  conversions: number;
}

/** GA4_SERVICE_ACCOUNT_JSON のサービスアカウントで取得したトークン（OAuth 未接続のプロジェクト用） */
export async function serviceAccountToken(): Promise<string> {
  const sa = serviceAccount();
  if (!sa) throw new Error("GA4 のサービスアカウントが未設定です（.env の GA4_SERVICE_ACCOUNT_JSON）");
  return accessToken(sa);
}

export async function fetchGa4(token: string, propertyId: string, days: number): Promise<TrafficRow[]> {
  const rows: TrafficRow[] = [];
  let offset = 0;
  for (;;) {
    const res = await fetch(`https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({
        dateRanges: [{ startDate: `${days}daysAgo`, endDate: "yesterday" }],
        dimensions: [{ name: "date" }, { name: "sessionSource" }, { name: "sessionMedium" }, { name: "landingPage" }],
        metrics: [{ name: "sessions" }, { name: "keyEvents" }],
        limit: 100000,
        offset,
      }),
    });
    const j = await res.json();
    if (!res.ok) throw new Error(`GA4 API エラー: ${JSON.stringify(j).slice(0, 400)}`);
    for (const r of j.rows ?? []) {
      const [date, source, medium, lp] = r.dimensionValues.map((v: { value: string }) => v.value);
      rows.push({
        date: `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`,
        source, medium, landing_page: lp,
        sessions: Number(r.metricValues[0].value),
        conversions: Number(r.metricValues[1].value),
      });
    }
    offset += j.rows?.length ?? 0;
    if (!j.rows?.length || offset >= (j.rowCount ?? 0)) break;
  }
  return rows;
}

/** CSV: date,source,medium,landing_page,sessions,conversions（GA4探索のエクスポート等を想定） */
export function parseTrafficCsv(csv: string): TrafficRow[] {
  const lines = csv.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#"));
  if (!lines.length) return [];
  const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const idx = (names: string[]) => header.findIndex((h) => names.includes(h));
  const iDate = idx(["date", "日付"]);
  const iSrc = idx(["source", "sessionsource", "session source", "参照元", "セッションの参照元"]);
  const iMed = idx(["medium", "sessionmedium", "session medium", "メディア", "セッションのメディア"]);
  const iLp = idx(["landing_page", "landingpage", "landing page", "ランディング ページ", "ランディングページ"]);
  const iSes = idx(["sessions", "セッション"]);
  const iCv = idx(["conversions", "keyevents", "key events", "キーイベント", "コンバージョン"]);
  if (iDate < 0 || iSrc < 0 || iSes < 0) throw new Error("CSVに date / source / sessions 列が必要です");
  return lines.slice(1).map((l) => {
    const c = l.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
    let date = c[iDate];
    if (/^\d{8}$/.test(date)) date = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    return {
      date,
      source: c[iSrc] ?? "",
      medium: iMed >= 0 ? c[iMed] : "",
      landing_page: iLp >= 0 ? c[iLp] : "",
      sessions: Number(c[iSes]) || 0,
      conversions: iCv >= 0 ? Number(c[iCv]) || 0 : 0,
    };
  });
}

export function saveTraffic(projectId: number, rows: TrafficRow[], origin: "ga4" | "csv") {
  const d = db();
  tx(() => {
    if (rows.length) {
      const dates = rows.map((r) => r.date).sort();
      d.prepare("DELETE FROM traffic_daily WHERE project_id = ? AND origin = ? AND date BETWEEN ? AND ?").run(
        projectId, origin, dates[0], dates[dates.length - 1],
      );
    }
    const ins = d.prepare(
      "INSERT INTO traffic_daily (project_id, date, source, medium, channel, ai_engine, landing_page, sessions, conversions, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    for (const r of rows) {
      const c = classifyChannel(r.source, r.medium);
      ins.run(projectId, r.date, r.source, r.medium, c.channel, c.engine, r.landing_page, r.sessions, r.conversions, origin);
    }
  });
  return rows.length;
}
