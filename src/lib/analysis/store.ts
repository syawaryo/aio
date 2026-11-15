import { db, j, tx } from "../db";
import { domainLabels, entitiesFor, type Entity } from "../models";
import type { EngineSource } from "../engines/types";
import { classifyDomain, detectMentions, domainOf } from "./extract";

/** 1件の回答について、言及・引用元を（再）計算して保存する */
export function analyzeResponse(
  responseId: number,
  answer: string,
  sources: EngineSource[],
  entities: Entity[],
  overrides: Map<string, string>,
) {
  const d = db();
  d.prepare("DELETE FROM mentions WHERE response_id = ?").run(responseId);
  d.prepare("DELETE FROM citations WHERE response_id = ?").run(responseId);
  const insM = d.prepare(
    "INSERT INTO mentions (response_id, entity_type, entity_id, first_pos, rank) VALUES (?, ?, ?, ?, ?)",
  );
  for (const m of detectMentions(answer, entities)) insM.run(responseId, m.entity.type, m.entity.id, m.firstPos, m.rank);

  const insC = d.prepare(
    "INSERT INTO citations (response_id, url, domain, title, cited, position, source_type, entity_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  );
  sources.forEach((s, i) => {
    const domain = domainOf(s.url);
    if (!domain) return;
    const c = classifyDomain(domain, entities, overrides);
    insC.run(responseId, s.url, domain, s.title || "", s.cited ? 1 : 0, i + 1, c.type, c.entityId);
  });
}

/** 競合や自社ドメインの設定を変えたときに、プロジェクト全回答を再分析する */
export function reanalyzeProject(projectId: number) {
  const entities = entitiesFor(projectId);
  const overrides = domainLabels(projectId);
  const rows = db()
    .prepare(
      `SELECT r.id, r.answer, r.raw FROM responses r JOIN runs ru ON ru.id = r.run_id
       WHERE ru.project_id = ? AND r.error IS NULL`,
    )
    .all(projectId) as { id: number; answer: string; raw: string }[];
  tx(() => {
    for (const r of rows) {
      // 取得元一覧は citations テーブルの再構築用に raw の sources を使う
      const stored = j<{ sources?: EngineSource[] }>(r.raw, {});
      const sources =
        stored.sources ??
        (db()
          .prepare("SELECT url, title, cited FROM citations WHERE response_id = ? ORDER BY position")
          .all(r.id) as { url: string; title: string; cited: number }[]).map((c) => ({ ...c, cited: !!c.cited }));
      analyzeResponse(r.id, r.answer, sources, entities, overrides);
    }
  });
  return rows.length;
}
