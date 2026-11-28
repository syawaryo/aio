import { db } from "./db";
import { ACTION_CATEGORIES } from "./actions";
import { ENGINE_LABELS, getProject, getRun, listPrompts, type EngineId, type SourceType } from "./models";
import { ek, loadDataset } from "./analysis/metrics";

export type EvidenceKind = "mention" | "citation" | "all";
export interface EvidenceFilters {
  runId: number;
  engine?: EngineId | "all";
  promptId?: number;
  entityKey?: string;
  kind?: EvidenceKind;
  domain?: string;
}
export interface EvidenceResponse {
  id: number;
  promptId: number;
  prompt: string;
  engine: EngineId;
  answer: string;
  mentions: { name: string; own: boolean }[];
  sources: { url: string; title: string; domain: string; type: SourceType; cited: boolean }[];
}
export interface EvidenceResult {
  responses: EvidenceResponse[];
  total: number;
  runId: number;
  engine: EngineId | "all";
}
export interface CreateEvidenceTaskInput extends EvidenceFilters {
  responseIds: number[];
  title: string;
  detail: string;
  category: string;
}
export class EvidenceError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
function positiveId(value: unknown, field: string): number {
  if ((typeof value !== "number" && typeof value !== "string") || !/^[1-9]\d*$/.test(String(value)) || !Number.isSafeInteger(Number(value)))
    throw new EvidenceError(`${field} が不正です。`);
  return Number(value);
}
export function parseEvidenceFilters(input: Record<string, unknown>): EvidenceFilters {
  const runId = positiveId(input.runId, "runId");
  const engine = input.engine ?? "all";
  if (typeof engine !== "string" || (engine !== "all" && !Object.hasOwn(ENGINE_LABELS, engine))) throw new EvidenceError("engine が不正です。");
  const kind = input.kind ?? "all";
  if (kind !== "all" && kind !== "mention" && kind !== "citation") throw new EvidenceError("kind が不正です。");
  const promptId = input.promptId == null ? undefined : positiveId(input.promptId, "promptId");
  const entityKey = input.entityKey;
  if (entityKey != null && (typeof entityKey !== "string" || !/^(own|competitor):[1-9]\d*$/.test(entityKey))) throw new EvidenceError("entityKey が不正です。");
  const domain = input.domain;
  if (domain != null && (typeof domain !== "string" || !domain.trim() || domain.length > 253 || /[\s/:?#]/.test(domain))) throw new EvidenceError("domain はドメイン名で指定してください。");
  return { runId, engine: engine as EvidenceFilters["engine"], kind, promptId, entityKey: entityKey as string | undefined, domain: typeof domain === "string" ? domain.toLowerCase() : undefined };
}

export function getEvidence(projectId: number, input: EvidenceFilters): EvidenceResult {
  positiveId(projectId, "projectId");
  if (!getProject(projectId)) throw new EvidenceError("プロジェクトが見つかりません。", 404);
  const filters = parseEvidenceFilters(input as unknown as Record<string, unknown>);
  const run = getRun(filters.runId);
  if (!run || run.project_id !== projectId || run.status !== "done") throw new EvidenceError("対象プロジェクトの完了した計測を指定してください。", 404);
  const prompts = new Map(listPrompts(projectId).map((p) => [p.id, p.text]));
  if (filters.promptId && !prompts.has(filters.promptId)) throw new EvidenceError("対象質問が見つかりません。", 404);
  const ds = loadDataset(projectId, [run.id]);
  const entity = filters.entityKey ? ds.entities.find((e) => ek(e) === filters.entityKey) : undefined;
  if (filters.entityKey && !entity) throw new EvidenceError("対象ブランドが見つかりません。", 404);
  const answers = new Map((db().prepare("SELECT id, answer FROM responses WHERE run_id = ? AND error IS NULL").all(run.id) as { id: number; answer: string }[]).map((r) => [r.id, r.answer]));
  const responses = ds.responses.filter((r) => {
    if (!prompts.has(r.prompt_id) || (filters.engine !== "all" && r.engine !== filters.engine) || (filters.promptId && r.prompt_id !== filters.promptId)) return false;
    const mentions = ds.mentions.get(r.id);
    const sources = ds.citations.get(r.id) ?? [];
    const mentioned = entity ? !!mentions?.get(ek(entity)) : ds.entities.some((e) => !!mentions?.get(ek(e)));
    const cited = sources.some((c) => c.cited && (!entity || (c.type === entity.type && (entity.type === "own" || c.entityId === entity.id))) && (!filters.domain || c.domain.toLowerCase() === filters.domain));
    if (filters.domain && !sources.some((c) => c.domain.toLowerCase() === filters.domain && (filters.kind !== "citation" || c.cited))) return false;
    if (filters.kind === "mention") return mentioned;
    if (filters.kind === "citation") return cited;
    return !entity || mentioned || cited;
  }).map((r): EvidenceResponse => ({
    id: r.id, promptId: r.prompt_id, prompt: prompts.get(r.prompt_id)!, engine: r.engine, answer: answers.get(r.id) ?? "",
    mentions: ds.entities.filter((e) => !!ds.mentions.get(r.id)?.get(ek(e))).map((e) => ({ name: e.name, own: e.type === "own" })),
    sources: (ds.citations.get(r.id) ?? []).map(({ url, title, domain, type, cited }) => ({ url, title, domain, type, cited })),
  })).sort((a, b) => a.promptId - b.promptId || a.engine.localeCompare(b.engine) || a.id - b.id);
  return { responses, total: responses.length, runId: run.id, engine: filters.engine! };
}

export function createEvidenceTask(projectId: number, input: CreateEvidenceTaskInput): number {
  if (!Array.isArray(input.responseIds) || !input.responseIds.length || input.responseIds.some((id) => typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0)) throw new EvidenceError("根拠にする回答を選択してください。");
  if (typeof input.title !== "string" || !input.title.trim() || input.title.length > 300) throw new EvidenceError("タイトルを300文字以内で入力してください。");
  if (typeof input.detail !== "string" || input.detail.length > 20000) throw new EvidenceError("詳細は20000文字以内で入力してください。");
  if (typeof input.category !== "string" || !Object.hasOwn(ACTION_CATEGORIES, input.category)) throw new EvidenceError("カテゴリが不正です。");
  const filters = parseEvidenceFilters(input as unknown as Record<string, unknown>);
  return db().transaction(() => {
    const result = getEvidence(projectId, filters);
    const allowed = new Map(result.responses.map((r) => [r.id, r]));
    const responseIds = [...new Set(input.responseIds)];
    if (responseIds.some((id) => !allowed.has(id))) throw new EvidenceError("選択した回答が指定した計測・絞り込み条件に含まれていません。");
    const selected = responseIds.map((id) => allowed.get(id)!);
    const citationUrls = [...new Set(selected.flatMap((r) => r.sources.filter((s) => s.cited).map((s) => s.url)))];
    const evidence = { ...filters, responseIds, citationUrls, conditions: filters, responses: selected.map((r) => ({ id: r.id, promptId: r.promptId, engine: r.engine, sources: r.sources })) };
    const inserted = db().prepare("INSERT INTO actions (project_id, category, title, detail, origin, evidence) VALUES (?, ?, ?, ?, 'manual', ?)").run(projectId, input.category, input.title.trim(), input.detail.trim(), JSON.stringify(evidence));
    return Number(inserted.lastInsertRowid);
  })();
}
