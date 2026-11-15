import { db } from "../db";
import { entitiesFor, listPrompts, type EngineId, type Entity, type SourceType } from "../models";

/** Wilson score interval (95%) — サンプル数が少ないときの言及率のブレ幅を示す */
export function wilson(k: number, n: number, z = 1.96): [number, number] {
  if (n === 0) return [0, 0];
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return [Math.max(0, center - half), Math.min(1, center + half)];
}

export interface RespRow {
  id: number;
  run_id: number;
  prompt_id: number;
  engine: EngineId;
  sample_idx: number;
}

export interface Dataset {
  responses: RespRow[];
  /** response_id -> entityKey("own:1" / "competitor:3") -> rank */
  mentions: Map<number, Map<string, number>>;
  /** response_id -> citations */
  citations: Map<number, { domain: string; url: string; title: string; cited: boolean; type: SourceType; entityId: number | null }[]>;
  entities: Entity[];
}

export const ek = (e: { type: string; id: number }) => `${e.type}:${e.id}`;

export function loadDataset(projectId: number, runIds: number[]): Dataset {
  const entities = entitiesFor(projectId);
  if (runIds.length === 0) return { responses: [], mentions: new Map(), citations: new Map(), entities };
  const ph = runIds.map(() => "?").join(",");
  const d = db();
  const responses = d
    .prepare(`SELECT id, run_id, prompt_id, engine, sample_idx FROM responses WHERE run_id IN (${ph}) AND error IS NULL`)
    .all(...runIds) as RespRow[];
  const mentions = new Map<number, Map<string, number>>();
  for (const m of d
    .prepare(
      `SELECT m.response_id, m.entity_type, m.entity_id, m.rank FROM mentions m JOIN responses r ON r.id = m.response_id WHERE r.run_id IN (${ph})`,
    )
    .all(...runIds) as { response_id: number; entity_type: string; entity_id: number; rank: number }[]) {
    if (!mentions.has(m.response_id)) mentions.set(m.response_id, new Map());
    mentions.get(m.response_id)!.set(`${m.entity_type}:${m.entity_id}`, m.rank);
  }
  const citations: Dataset["citations"] = new Map();
  for (const c of d
    .prepare(
      `SELECT c.response_id, c.domain, c.url, c.title, c.cited, c.source_type, c.entity_id FROM citations c JOIN responses r ON r.id = c.response_id WHERE r.run_id IN (${ph}) ORDER BY c.position`,
    )
    .all(...runIds) as {
    response_id: number; domain: string; url: string; title: string; cited: number; source_type: SourceType; entity_id: number | null;
  }[]) {
    if (!citations.has(c.response_id)) citations.set(c.response_id, []);
    citations.get(c.response_id)!.push({
      domain: c.domain, url: c.url, title: c.title, cited: !!c.cited, type: c.source_type, entityId: c.entity_id,
    });
  }
  return { responses, mentions, citations, entities };
}

export interface EntityStat {
  key: string;
  name: string;
  type: "own" | "competitor";
  n: number;
  mentioned: number;
  rate: number;
  ci: [number, number];
  avgRank: number | null;
  firstPlace: number;
  citedResponses: number;
  citedRate: number;
  sov: number;
}

/** 回答集合に対する、自社・競合それぞれの可視性指標 */
export function entityStats(ds: Dataset, filter: (r: RespRow) => boolean = () => true): EntityStat[] {
  const rs = ds.responses.filter(filter);
  const n = rs.length;
  let totalMentions = 0;
  const stats = ds.entities.map((e) => {
    const key = ek(e);
    let mentioned = 0, rankSum = 0, first = 0, cited = 0;
    for (const r of rs) {
      const rank = ds.mentions.get(r.id)?.get(key);
      if (rank) {
        mentioned++;
        rankSum += rank;
        if (rank === 1) first++;
      }
      if ((ds.citations.get(r.id) ?? []).some((c) => c.cited && c.type === e.type && (e.type === "own" || c.entityId === e.id)))
        cited++;
    }
    totalMentions += mentioned;
    return {
      key, name: e.name, type: e.type, n, mentioned,
      rate: n ? mentioned / n : 0,
      ci: wilson(mentioned, n),
      avgRank: mentioned ? rankSum / mentioned : null,
      firstPlace: first,
      citedResponses: cited,
      citedRate: n ? cited / n : 0,
      sov: 0,
    };
  });
  for (const s of stats) s.sov = totalMentions ? s.mentioned / totalMentions : 0;
  return stats;
}

export type PromptStatus = "own_leads" | "both" | "competitor_only" | "none" | "own_only";

export const PROMPT_STATUS_LABELS: Record<PromptStatus, string> = {
  own_only: "自社のみ",
  own_leads: "自社優勢",
  both: "競合優勢",
  competitor_only: "競合のみ表示",
  none: "誰も出ない",
};

export interface PromptRow {
  promptId: number;
  text: string;
  intent: string;
  topicId: number | null;
  volume: number | null;
  n: number;
  ownRate: number;
  bestCompetitor: { name: string; rate: number } | null;
  perEngine: Record<string, { n: number; ownRate: number; compRate: number }>;
  status: PromptStatus;
  ownCitedRate: number;
}

export function promptRows(projectId: number, ds: Dataset): PromptRow[] {
  const prompts = listPrompts(projectId);
  const own = ds.entities.find((e) => e.type === "own");
  const comps = ds.entities.filter((e) => e.type === "competitor");
  return prompts
    .map((p) => {
      const rs = ds.responses.filter((r) => r.prompt_id === p.id);
      const n = rs.length;
      const has = (r: RespRow, key: string) => !!ds.mentions.get(r.id)?.get(key);
      const ownKey = own ? ek(own) : "";
      const ownHits = rs.filter((r) => has(r, ownKey)).length;
      let best: PromptRow["bestCompetitor"] = null;
      for (const c of comps) {
        const rate = n ? rs.filter((r) => has(r, ek(c))).length / n : 0;
        if (!best || rate > best.rate) best = { name: c.name, rate };
      }
      const perEngine: PromptRow["perEngine"] = {};
      for (const r of rs) {
        const pe = (perEngine[r.engine] ??= { n: 0, ownRate: 0, compRate: 0 });
        pe.n++;
        if (has(r, ownKey)) pe.ownRate++;
        if (comps.some((c) => has(r, ek(c)))) pe.compRate++;
      }
      for (const pe of Object.values(perEngine)) {
        pe.ownRate = pe.n ? pe.ownRate / pe.n : 0;
        pe.compRate = pe.n ? pe.compRate / pe.n : 0;
      }
      const ownRate = n ? ownHits / n : 0;
      const compRate = best?.rate ?? 0;
      const status: PromptStatus =
        ownRate === 0 && compRate === 0 ? "none"
        : ownRate === 0 ? "competitor_only"
        : compRate === 0 ? "own_only"
        : ownRate >= compRate ? "own_leads" : "both";
      const ownCited = rs.filter((r) => (ds.citations.get(r.id) ?? []).some((c) => c.cited && c.type === "own")).length;
      return {
        promptId: p.id, text: p.text, intent: p.intent, topicId: p.topic_id, volume: p.volume, n,
        ownRate, bestCompetitor: best, perEngine, status, ownCitedRate: n ? ownCited / n : 0,
      };
    })
    .filter((r) => r.n > 0);
}

/** 検索ボリュームで重み付けした可視性（ボリューム未設定の質問は重み1） */
export function weightedVisibility(rows: PromptRow[]): { weighted: number; simple: number; coverage: number } {
  if (!rows.length) return { weighted: 0, simple: 0, coverage: 0 };
  let w = 0, ws = 0;
  for (const r of rows) {
    const v = r.volume && r.volume > 0 ? r.volume : 1;
    w += v;
    ws += v * r.ownRate;
  }
  return {
    weighted: w ? ws / w : 0,
    simple: rows.reduce((s, r) => s + r.ownRate, 0) / rows.length,
    coverage: rows.filter((r) => r.volume != null).length / rows.length,
  };
}

export interface DomainRow {
  domain: string;
  type: SourceType;
  responses: number;
  citedResponses: number;
  share: number;
  engines: Record<string, number>;
  withOwn: number;
  competitorOnly: number;
  sampleUrls: { url: string; title: string; count: number }[];
}

/** 引用元ドメインの集計。「競合だけが言及される回答で引用されている第三者サイト」＝掲載働きかけ候補 */
export function domainRows(ds: Dataset): DomainRow[] {
  const own = ds.entities.find((e) => e.type === "own");
  const comps = ds.entities.filter((e) => e.type === "competitor");
  const map = new Map<string, DomainRow & { urlCounts: Map<string, { title: string; count: number }> }>();
  const totalResp = ds.responses.length || 1;
  for (const r of ds.responses) {
    const cits = ds.citations.get(r.id) ?? [];
    const ownMentioned = own ? !!ds.mentions.get(r.id)?.get(ek(own)) : false;
    const compMentioned = comps.some((c) => !!ds.mentions.get(r.id)?.get(ek(c)));
    const seen = new Set<string>();
    for (const c of cits) {
      let row = map.get(c.domain);
      if (!row) {
        row = { domain: c.domain, type: c.type, responses: 0, citedResponses: 0, share: 0, engines: {}, withOwn: 0, competitorOnly: 0, sampleUrls: [], urlCounts: new Map() };
        map.set(c.domain, row);
      }
      const u = row.urlCounts.get(c.url) ?? { title: c.title, count: 0 };
      u.count++;
      row.urlCounts.set(c.url, u);
      if (seen.has(c.domain)) continue;
      seen.add(c.domain);
      row.responses++;
      if (cits.some((x) => x.domain === c.domain && x.cited)) row.citedResponses++;
      row.engines[r.engine] = (row.engines[r.engine] ?? 0) + 1;
      if (ownMentioned) row.withOwn++;
      else if (compMentioned) row.competitorOnly++;
    }
  }
  return [...map.values()]
    .map(({ urlCounts, ...r }) => ({
      ...r,
      share: r.responses / totalResp,
      sampleUrls: [...urlCounts.entries()]
        .map(([url, v]) => ({ url, ...v }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    }))
    .sort((a, b) => b.responses - a.responses);
}

export function sourceTypeBreakdown(ds: Dataset, filter: (r: RespRow) => boolean = () => true) {
  const counts: Record<string, number> = {};
  let total = 0;
  for (const r of ds.responses.filter(filter)) {
    for (const c of ds.citations.get(r.id) ?? []) {
      if (!c.cited) continue;
      counts[c.type] = (counts[c.type] ?? 0) + 1;
      total++;
    }
  }
  return { counts, total };
}
