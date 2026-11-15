import { db } from "./db";
import { domainLabels, entitiesFor, getProject, getRun, listPrompts, type EngineId } from "./models";
import { getEngine } from "./engines";
import { analyzeResponse } from "./analysis/store";

const PER_ENGINE_CONCURRENCY = 3;
const MAX_RETRIES = 2;

const running = new Set<number>();

export interface RunRequest {
  projectId: number;
  engines: EngineId[];
  samples: number;
  promptIds?: number[];
  label?: string;
}

export function estimateRun(req: RunRequest) {
  const prompts = listPrompts(req.projectId, true).filter((p) => !req.promptIds || req.promptIds.includes(p.id));
  const calls = prompts.length * req.engines.length * req.samples;
  const cost = req.engines.reduce((s, e) => s + (getEngine(e)?.approxCostUsd ?? 0), 0) * prompts.length * req.samples;
  return { prompts: prompts.length, calls, costUsd: Math.round(cost * 100) / 100 };
}

export function createRun(req: RunRequest): number {
  const est = estimateRun(req);
  const label = req.label || new Date().toISOString().slice(0, 16).replace("T", " ");
  const info = db()
    .prepare("INSERT INTO runs (project_id, label, engines, samples, status, total) VALUES (?, ?, ?, ?, 'queued', ?)")
    .run(req.projectId, label, JSON.stringify(req.engines), req.samples, est.calls);
  return Number(info.lastInsertRowid);
}

function stripRaw(raw: unknown): unknown {
  return JSON.parse(
    JSON.stringify(raw, (k, v) => (k === "encrypted_content" || k === "encrypted_index" ? undefined : v)),
  );
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let i = 0; i <= MAX_RETRIES; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
  throw last;
}

/** 実行本体。Webサーバ内でも CLI (scripts/monitor.ts) からでも呼べる */
export async function executeRun(runId: number, promptIds?: number[]) {
  if (running.has(runId)) return;
  running.add(runId);
  const d = db();
  try {
    const run = getRun(runId);
    if (!run) throw new Error("run not found");
    const project = getProject(run.project_id)!;
    const prompts = listPrompts(run.project_id, true).filter((p) => !promptIds || promptIds.includes(p.id));
    const entities = entitiesFor(project.id);
    const overrides = domainLabels(project.id);
    d.prepare("UPDATE runs SET status = 'running' WHERE id = ?").run(runId);

    const insert = d.prepare(
      `INSERT INTO responses (run_id, prompt_id, engine, model, sample_idx, answer, search_queries, latency_ms, error, raw)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const bump = d.prepare("UPDATE runs SET done = done + 1, failed = failed + ? WHERE id = ?");
    const isCancelled = d.prepare("SELECT status FROM runs WHERE id = ?") as unknown as { get(id: number): { status: string } | undefined };

    await Promise.all(
      run.engines.map(async (engineId) => {
        const engine = getEngine(engineId);
        const jobs: { promptId: number; text: string; sample: number }[] = [];
        for (const p of prompts) for (let s = 0; s < run.samples; s++) jobs.push({ promptId: p.id, text: p.text, sample: s });
        let cursor = 0;
        const worker = async () => {
          while (cursor < jobs.length) {
            if (isCancelled.get(runId)?.status === "cancelled") return;
            const job = jobs[cursor++];
            const t0 = Date.now();
            try {
              if (!engine || !engine.configured()) throw new Error(`${engineId}: APIキーが未設定です`);
              const r = await withRetry(() => engine.ask(job.text, { country: project.country }));
              const info = insert.run(
                runId, job.promptId, engineId, r.model, job.sample, r.answer,
                JSON.stringify(r.searchQueries), Date.now() - t0, null,
                JSON.stringify({ sources: r.sources, response: stripRaw(r.raw) }),
              );
              analyzeResponse(Number(info.lastInsertRowid), r.answer, r.sources, entities, overrides);
              bump.run(0, runId);
            } catch (e) {
              insert.run(runId, job.promptId, engineId, engine?.model() ?? "", job.sample, "", "[]", Date.now() - t0, String((e as Error).message ?? e), null);
              bump.run(1, runId);
            }
          }
        };
        await Promise.all(Array.from({ length: PER_ENGINE_CONCURRENCY }, worker));
      }),
    );
    const after = getRun(runId)!;
    if (after.status === "cancelled") return;
    const status = after.failed === after.total && after.total > 0 ? "failed" : "done";
    d.prepare("UPDATE runs SET status = ?, finished_at = datetime('now') WHERE id = ?").run(status, runId);
  } catch (e) {
    d.prepare("UPDATE runs SET status = 'failed', error = ?, finished_at = datetime('now') WHERE id = ?").run(
      String((e as Error).message ?? e),
      runId,
    );
  } finally {
    running.delete(runId);
  }
}
