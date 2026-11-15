import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

const esc = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** 計測1回分の回答・言及・引用を CSV で出力（レポート作成・BIツール連携用） */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const runId = Number(new URL(req.url).searchParams.get("run"));
  const rows = db()
    .prepare(
      `SELECT r.id, p.text AS question, p.intent, p.keyword, p.volume, r.engine, r.model, r.sample_idx,
        (SELECT GROUP_CONCAT(CASE m.entity_type WHEN 'own' THEN pr.brand_name ELSE c.name END || ':' || m.rank, ' | ')
           FROM mentions m LEFT JOIN competitors c ON m.entity_type = 'competitor' AND c.id = m.entity_id
           LEFT JOIN projects pr ON m.entity_type = 'own' AND pr.id = m.entity_id WHERE m.response_id = r.id) AS mentions,
        (SELECT GROUP_CONCAT(ci.url || ' [' || ci.source_type || CASE ci.cited WHEN 1 THEN ',cited' ELSE '' END || ']', ' | ') FROM citations ci WHERE ci.response_id = r.id) AS sources,
        r.search_queries, r.answer, r.error
       FROM responses r JOIN prompts p ON p.id = r.prompt_id JOIN runs ru ON ru.id = r.run_id
       WHERE r.run_id = ? AND ru.project_id = ? ORDER BY p.id, r.engine, r.sample_idx`,
    )
    .all(runId, Number(id)) as Record<string, unknown>[];
  const header = ["id", "question", "intent", "keyword", "volume", "engine", "model", "sample_idx", "mentions", "sources", "search_queries", "answer", "error"];
  const csv = "﻿" + [header.join(","), ...rows.map((r) => header.map((h) => esc(r[h])).join(","))].join("\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="aio-run-${runId}.csv"` },
  });
}
