import { db, tx } from "../db";
import { googleApi } from "./google-oauth";

/** overall = 生成AI機能を含む検索全体 / ai = AI Overviews・AI Mode などの生成AI機能のみ（overall の内数） */
export type GscScope = "overall" | "ai";
export type GscDimension = "date" | "page" | "query";

export interface GscRow {
  scope: GscScope;
  dimension: GscDimension;
  key: string;
  clicks: number;
  impressions: number;
  position: number | null;
}

interface ApiRow { keys?: string[]; clicks?: number; impressions?: number; position?: number }

/** 生成AIはクエリ別に取得できないため、クエリは全体だけを取る */
const REPORTS: { scope: GscScope; dimension: GscDimension }[] = [
  { scope: "overall", dimension: "date" },
  { scope: "overall", dimension: "page" },
  { scope: "overall", dimension: "query" },
  { scope: "ai", dimension: "date" },
  { scope: "ai", dimension: "page" },
];

/** Search Console の日付は米国太平洋時間 */
export function pacificDate(daysAgo: number, now = new Date()): string {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(now);
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - daysAgo);
  return d.toISOString().slice(0, 10);
}

export async function fetchGsc(token: string, siteUrl: string, days: number): Promise<GscRow[]> {
  const url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const range = { startDate: pacificDate(days), endDate: pacificDate(1) };
  const results = await Promise.all(
    REPORTS.map(async ({ scope, dimension }) => {
      const r = await googleApi<{ rows?: ApiRow[] }>(token, url, {
        ...range, type: "web", dimensions: [dimension], rowLimit: 25000,
        ...(scope === "ai" ? { scope: "generativeAi" } : {}),
      });
      return (r.rows ?? []).map((x) => ({
        scope, dimension, key: x.keys?.[0] ?? "", clicks: x.clicks ?? 0, impressions: x.impressions ?? 0, position: x.position ?? null,
      }));
    }),
  );
  return results.flat();
}

export function saveGsc(projectId: number, rows: GscRow[]) {
  tx(() => {
    db().prepare("DELETE FROM gsc_metrics WHERE project_id = ?").run(projectId);
    const ins = db().prepare(
      "INSERT INTO gsc_metrics (project_id, scope, dimension, key, clicks, impressions, position) VALUES (?, ?, ?, ?, ?, ?, ?)",
    );
    for (const r of rows) ins.run(projectId, r.scope, r.dimension, r.key, r.clicks, r.impressions, r.position);
  });
}

export function gscSummary(projectId: number) {
  const d = db();
  const total = (scope: GscScope) =>
    d.prepare(
      "SELECT COUNT(*) n, COALESCE(SUM(clicks),0) clicks, COALESCE(SUM(impressions),0) impressions, MIN(key) first, MAX(key) last FROM gsc_metrics WHERE project_id = ? AND scope = ? AND dimension = 'date'",
    ).get(projectId, scope) as { n: number; clicks: number; impressions: number; first: string | null; last: string | null };
  const pages = d
    .prepare(
      `SELECT key page, SUM(CASE scope WHEN 'overall' THEN clicks ELSE 0 END) clicks, SUM(CASE scope WHEN 'overall' THEN impressions ELSE 0 END) impressions,
         SUM(CASE scope WHEN 'ai' THEN clicks ELSE 0 END) aiClicks, SUM(CASE scope WHEN 'ai' THEN impressions ELSE 0 END) aiImpressions
       FROM gsc_metrics WHERE project_id = ? AND dimension = 'page' GROUP BY key ORDER BY aiImpressions DESC, impressions DESC LIMIT 20`,
    )
    .all(projectId) as { page: string; clicks: number; impressions: number; aiClicks: number; aiImpressions: number }[];
  const queries = d
    .prepare(
      "SELECT key query, clicks, impressions, position FROM gsc_metrics WHERE project_id = ? AND scope = 'overall' AND dimension = 'query' ORDER BY clicks DESC, impressions DESC LIMIT 20",
    )
    .all(projectId) as { query: string; clicks: number; impressions: number; position: number | null }[];
  return { overall: total("overall"), ai: total("ai"), pages, queries };
}
