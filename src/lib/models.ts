import { db, j } from "./db";

export type EngineId = "chatgpt" | "claude" | "gemini" | "perplexity" | "grok" | "aio";

export const ENGINE_LABELS: Record<EngineId, string> = {
  chatgpt: "ChatGPT",
  claude: "Claude",
  gemini: "Gemini",
  perplexity: "Perplexity",
  grok: "Grok",
  aio: "Google AI Overviews",
};

export type SourceType =
  | "own"
  | "competitor"
  | "review"
  | "ugc"
  | "media"
  | "wikipedia"
  | "gov"
  | "other";

export const SOURCE_TYPE_LABELS: Record<SourceType, string> = {
  own: "自社",
  competitor: "競合",
  review: "比較・レビュー",
  ugc: "UGC・SNS",
  media: "ニュース・メディア",
  wikipedia: "Wikipedia",
  gov: "公的機関",
  other: "その他第三者",
};

export const INTENT_LABELS: Record<string, string> = {
  recommend: "おすすめ",
  compare: "比較",
  price: "料金",
  review: "評判",
  howto: "やり方",
  brand: "指名",
  alternative: "代替",
  other: "その他",
};

export interface Project {
  id: number;
  name: string;
  brand_name: string;
  brand_aliases: string[];
  own_domains: string[];
  category: string;
  description: string;
  facts: string;
  country: string;
  ga4_property_id: string;
  is_demo: boolean;
  created_at: string;
}

export interface Competitor {
  id: number;
  project_id: number;
  name: string;
  aliases: string[];
  domains: string[];
}

export interface Topic {
  id: number;
  project_id: number;
  name: string;
}

export interface Prompt {
  id: number;
  project_id: number;
  topic_id: number | null;
  text: string;
  intent: string;
  keyword: string;
  volume: number | null;
  volume_source: string;
  active: boolean;
}

export interface Run {
  id: number;
  project_id: number;
  label: string;
  engines: EngineId[];
  samples: number;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  total: number;
  done: number;
  failed: number;
  started_at: string;
  finished_at: string | null;
  error: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

function toProject(r: Row): Project {
  return {
    ...r,
    brand_aliases: j(r.brand_aliases, []),
    own_domains: j(r.own_domains, []),
    is_demo: !!r.is_demo,
  };
}

export function listProjects(): Project[] {
  return db().prepare("SELECT * FROM projects ORDER BY id DESC").all().map(toProject);
}

export function getProject(id: number): Project | null {
  const r = db().prepare("SELECT * FROM projects WHERE id = ?").get(id);
  return r ? toProject(r) : null;
}

export function listCompetitors(projectId: number): Competitor[] {
  return db()
    .prepare("SELECT * FROM competitors WHERE project_id = ? ORDER BY id")
    .all(projectId)
    .map((r: Row) => ({ ...r, aliases: j(r.aliases, []), domains: j(r.domains, []) }));
}

export function listTopics(projectId: number): Topic[] {
  return db().prepare("SELECT * FROM topics WHERE project_id = ? ORDER BY id").all(projectId) as Topic[];
}

export function listPrompts(projectId: number, onlyActive = false): Prompt[] {
  return db()
    .prepare(
      `SELECT * FROM prompts WHERE project_id = ? ${onlyActive ? "AND active = 1" : ""} ORDER BY topic_id, id`,
    )
    .all(projectId)
    .map((r: Row) => ({ ...r, active: !!r.active }));
}

export function getPrompt(id: number): Prompt | null {
  const r: Row = db().prepare("SELECT * FROM prompts WHERE id = ?").get(id);
  return r ? { ...r, active: !!r.active } : null;
}

function toRun(r: Row): Run {
  return { ...r, engines: j(r.engines, []) };
}

export function listRuns(projectId: number): Run[] {
  return db().prepare("SELECT * FROM runs WHERE project_id = ? ORDER BY id DESC").all(projectId).map(toRun);
}

export function getRun(id: number): Run | null {
  const r = db().prepare("SELECT * FROM runs WHERE id = ?").get(id);
  return r ? toRun(r) : null;
}

export function latestDoneRun(projectId: number): Run | null {
  const r = db()
    .prepare("SELECT * FROM runs WHERE project_id = ? AND status = 'done' ORDER BY started_at DESC, id DESC LIMIT 1")
    .get(projectId);
  return r ? toRun(r) : null;
}

export function doneRuns(projectId: number): Run[] {
  return db()
    .prepare("SELECT * FROM runs WHERE project_id = ? AND status = 'done' ORDER BY started_at ASC, id ASC")
    .all(projectId)
    .map(toRun);
}

/** Entities the analyzer looks for in answers: own brand + competitors. */
export interface Entity {
  type: "own" | "competitor";
  id: number;
  name: string;
  aliases: string[];
  domains: string[];
}

export function entitiesFor(projectId: number): Entity[] {
  const p = getProject(projectId);
  if (!p) return [];
  const own: Entity = {
    type: "own",
    id: p.id,
    name: p.brand_name,
    aliases: [p.brand_name, ...p.brand_aliases],
    domains: p.own_domains,
  };
  return [
    own,
    ...listCompetitors(projectId).map((c) => ({
      type: "competitor" as const,
      id: c.id,
      name: c.name,
      aliases: [c.name, ...c.aliases],
      domains: c.domains,
    })),
  ];
}

export function domainLabels(projectId: number): Map<string, string> {
  const rows = db().prepare("SELECT domain, source_type FROM domain_labels WHERE project_id = ?").all(projectId) as {
    domain: string;
    source_type: string;
  }[];
  return new Map(rows.map((r) => [r.domain, r.source_type]));
}
