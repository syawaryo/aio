"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db, j, tx } from "@/lib/db";
import { getProject, getPrompt, latestDoneRun, listCompetitors, listTopics, type EngineId } from "@/lib/models";
import { seedDemo } from "@/lib/demo";
import { createRun, executeRun } from "@/lib/runner";
import { reanalyzeProject } from "@/lib/analysis/store";
import { generateActions } from "@/lib/actions";
import { templatePrompts } from "@/lib/promptgen";
import { advisePage, checkResponse, diagnosePrompt, generateDraft, generatePrompts, llmAvailable } from "@/lib/llm";
import { buildEvidence, promptEngineViews } from "@/lib/diagnose";
import { auditPage, type AuditResult } from "@/lib/site/audit";
import { fetchGa4, parseTrafficCsv, saveTraffic, serviceAccountToken } from "@/lib/site/ga4";
import {
  authorizationUrl, connectionAccessToken, disconnectGoogle, getConnection, googleOAuthAvailable, isGoogleService, newPending,
  OAUTH_COOKIE, redirectIsHttps, refreshProperties, selectProperty, setConnectionResult, type GoogleService,
} from "@/lib/site/google-oauth";
import { fetchGsc, saveGsc } from "@/lib/site/gsc";
import { pushDraftToWordPress } from "@/lib/wordpress";

const list = (s: FormDataEntryValue | null) =>
  String(s ?? "")
    .split(/[,、\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
const str = (s: FormDataEntryValue | null) => String(s ?? "").trim();
const id = (s: FormDataEntryValue | null) => Number(s);

// ---------- プロジェクト ----------

export async function createProjectAction(fd: FormData) {
  const info = db()
    .prepare(
      "INSERT INTO projects (name, brand_name, brand_aliases, own_domains, category, description, country) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
    .run(
      str(fd.get("name")) || str(fd.get("brand_name")),
      str(fd.get("brand_name")),
      JSON.stringify(list(fd.get("brand_aliases"))),
      JSON.stringify(list(fd.get("own_domains"))),
      str(fd.get("category")),
      str(fd.get("description")),
      str(fd.get("country")) || "JP",
    );
  const pid = Number(info.lastInsertRowid);
  for (const line of String(fd.get("competitors") ?? "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    const [name, domains] = line.split(/\s*[|｜]\s*/);
    db().prepare("INSERT INTO competitors (project_id, name, aliases, domains) VALUES (?, ?, '[]', ?)").run(pid, name, JSON.stringify(list(domains ?? "")));
  }
  for (const t of list(fd.get("topics"))) db().prepare("INSERT INTO topics (project_id, name) VALUES (?, ?)").run(pid, t);
  redirect(`/projects/${pid}/settings?created=1`);
}

export async function createDemoAction() {
  const pid = seedDemo();
  redirect(`/projects/${pid}`);
}

export async function deleteProjectAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  await disconnectGoogle(pid, "gsc");
  await disconnectGoogle(pid, "ga4");
  db().prepare("DELETE FROM projects WHERE id = ?").run(pid);
  redirect("/");
}

export async function updateProjectAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db()
    .prepare(
      "UPDATE projects SET name = ?, brand_name = ?, brand_aliases = ?, own_domains = ?, category = ?, description = ?, facts = ?, country = ?, ga4_property_id = ? WHERE id = ?",
    )
    .run(
      str(fd.get("name")), str(fd.get("brand_name")), JSON.stringify(list(fd.get("brand_aliases"))),
      JSON.stringify(list(fd.get("own_domains"))), str(fd.get("category")), str(fd.get("description")),
      str(fd.get("facts")), str(fd.get("country")) || "JP", str(fd.get("ga4_property_id")), pid,
    );
  reanalyzeProject(pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function addCompetitorAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db()
    .prepare("INSERT INTO competitors (project_id, name, aliases, domains) VALUES (?, ?, ?, ?)")
    .run(pid, str(fd.get("name")), JSON.stringify(list(fd.get("aliases"))), JSON.stringify(list(fd.get("domains"))));
  reanalyzeProject(pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function deleteCompetitorAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db().prepare("DELETE FROM competitors WHERE id = ? AND project_id = ?").run(id(fd.get("competitorId")), pid);
  reanalyzeProject(pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function addTopicAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  for (const t of list(fd.get("name"))) db().prepare("INSERT INTO topics (project_id, name) VALUES (?, ?)").run(pid, t);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function setDomainLabelAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const domain = str(fd.get("domain")).replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "");
  const type = str(fd.get("source_type"));
  if (type === "auto") db().prepare("DELETE FROM domain_labels WHERE project_id = ? AND domain = ?").run(pid, domain);
  else
    db()
      .prepare("INSERT INTO domain_labels (project_id, domain, source_type) VALUES (?, ?, ?) ON CONFLICT(project_id, domain) DO UPDATE SET source_type = excluded.source_type")
      .run(pid, domain, type);
  reanalyzeProject(pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

// ---------- 質問（プロンプト） ----------

function topicIdByName(pid: number, name: string): number | null {
  if (!name) return null;
  const t = listTopics(pid).find((x) => x.name === name);
  if (t) return t.id;
  return Number(db().prepare("INSERT INTO topics (project_id, name) VALUES (?, ?)").run(pid, name).lastInsertRowid);
}

export async function addPromptsAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const topicId = fd.get("topicId") ? id(fd.get("topicId")) || null : null;
  const intent = str(fd.get("intent")) || "other";
  const ins = db().prepare("INSERT INTO prompts (project_id, topic_id, text, intent) VALUES (?, ?, ?, ?)");
  tx(() => {
    for (const line of String(fd.get("texts") ?? "").split("\n").map((l) => l.trim()).filter(Boolean)) ins.run(pid, topicId, line, intent);
  });
  revalidatePath(`/projects/${pid}/prompts`);
}

/** CSV: text,keyword,volume,intent,topic（GoogleキーワードプランナーやDataForSEOで調べたボリュームを入れる想定） */
export async function importPromptsCsvAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const csv = String(fd.get("csv") ?? "");
  const source = str(fd.get("volume_source")) || "CSV取込";
  const ins = db().prepare("INSERT INTO prompts (project_id, topic_id, text, keyword, volume, volume_source, intent) VALUES (?, ?, ?, ?, ?, ?, ?)");
  tx(() => {
    for (const line of csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
      const [text, keyword = "", volume = "", intent = "other", topic = ""] = line.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
      if (!text || text === "text") continue;
      ins.run(pid, topicIdByName(pid, topic), text, keyword, volume ? Number(volume) || null : null, volume ? source : "", intent || "other");
    }
  });
  revalidatePath(`/projects/${pid}/prompts`);
}

export async function generatePromptsAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const p = getProject(pid)!;
  const mode = str(fd.get("mode"));
  const comps = listCompetitors(pid).map((c) => c.name);
  const topics = listTopics(pid).map((t) => t.name);
  const items =
    mode === "ai" && llmAvailable()
      ? (await generatePrompts({ brand: p.brand_name, category: p.category, description: p.description, competitors: comps, topics, count: Number(fd.get("count") ?? 30) })).prompts
      : templatePrompts({ brand: p.brand_name, category: p.category, competitors: comps, topics });
  const existing = new Set((db().prepare("SELECT text FROM prompts WHERE project_id = ?").all(pid) as { text: string }[]).map((r) => r.text));
  const ins = db().prepare("INSERT INTO prompts (project_id, topic_id, text, intent, keyword) VALUES (?, ?, ?, ?, ?)");
  tx(() => {
    for (const it of items) if (!existing.has(it.text)) ins.run(pid, topicIdByName(pid, it.topic), it.text, it.intent, it.keyword);
  });
  revalidatePath(`/projects/${pid}/prompts`);
}

export async function updatePromptAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const vol = str(fd.get("volume"));
  db()
    .prepare("UPDATE prompts SET keyword = ?, volume = ?, volume_source = ?, intent = ?, active = ? WHERE id = ? AND project_id = ?")
    .run(str(fd.get("keyword")), vol ? Number(vol) : null, vol ? str(fd.get("volume_source")) || "手入力" : "", str(fd.get("intent")) || "other",
      fd.get("active") ? 1 : 0, id(fd.get("promptId")), pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function deletePromptAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db().prepare("DELETE FROM prompts WHERE id = ? AND project_id = ?").run(id(fd.get("promptId")), pid);
  revalidatePath(`/projects/${pid}/prompts`);
}

// ---------- 計測 ----------

export async function startRunAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const engines = fd.getAll("engines").map(String) as EngineId[];
  const samples = Math.max(1, Math.min(10, Number(fd.get("samples") ?? 3)));
  if (!engines.length) throw new Error("エンジンを1つ以上選択してください");
  const runId = createRun({ projectId: pid, engines, samples, label: str(fd.get("label")) || undefined });
  // バックグラウンド実行（Node サーバー上で継続。本番はジョブキュー推奨）
  void executeRun(runId).then(() => generateActions(pid));
  redirect(`/projects/${pid}/runs?started=${runId}`);
}

export async function cancelRunAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db().prepare("UPDATE runs SET status = 'cancelled', finished_at = datetime('now') WHERE id = ? AND status IN ('queued','running')").run(id(fd.get("runId")));
  revalidatePath(`/projects/${pid}/runs`);
}

/** 最新計測の自社言及回答について、誤情報・論調をチェック（Claude） */
export async function runChecksAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const p = getProject(pid)!;
  const run = latestDoneRun(pid);
  if (!run) return;
  const limit = Math.min(200, Number(fd.get("limit") ?? 60));
  const rows = db()
    .prepare(
      `SELECT r.id, r.answer, pr.text FROM responses r JOIN prompts pr ON pr.id = r.prompt_id
       WHERE r.run_id = ? AND r.error IS NULL AND r.id NOT IN (SELECT response_id FROM response_checks)
       AND EXISTS (SELECT 1 FROM mentions m WHERE m.response_id = r.id AND m.entity_type = 'own') LIMIT ?`,
    )
    .all(run.id, limit) as { id: number; answer: string; text: string }[];
  const ins = db().prepare("INSERT OR REPLACE INTO response_checks (response_id, result) VALUES (?, ?)");
  const upd = db().prepare("UPDATE mentions SET sentiment = ? WHERE response_id = ? AND entity_type = 'own'");
  let cursor = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (cursor < rows.length) {
        const r = rows[cursor++];
        try {
          const res = await checkResponse({ brand: p.brand_name, facts: p.facts, question: r.text, answer: r.answer });
          ins.run(r.id, JSON.stringify(res));
          upd.run(res.sentiment, r.id);
        } catch (e) {
          console.error("check failed", r.id, e);
        }
      }
    }),
  );
  generateActions(pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function diagnoseAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const promptId = id(fd.get("promptId"));
  const run = latestDoneRun(pid);
  if (!run || !getPrompt(promptId)) return;
  const { views } = promptEngineViews(pid, promptId, [run.id]);
  const result = await diagnosePrompt(buildEvidence(pid, promptId, views));
  db().prepare("INSERT INTO diagnoses (project_id, prompt_id, run_id, result) VALUES (?, ?, ?, ?)").run(pid, promptId, run.id, JSON.stringify(result));
  const ins = db().prepare(
    "INSERT OR IGNORE INTO actions (project_id, category, title, detail, priority, origin, rule_key, evidence) VALUES (?, ?, ?, ?, ?, 'ai', ?, ?)",
  );
  for (const a of result.actions)
    ins.run(pid, a.category === "pr" ? "pr" : a.category, a.title, a.detail, a.priority, `ai:${promptId}:${a.title.slice(0, 60)}`, JSON.stringify({ promptId }));
  revalidatePath(`/projects/${pid}/prompts/${promptId}`);
}

// ---------- サイト側 ----------

export async function importTrafficCsvAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const file = fd.get("file");
  const csv = file instanceof File ? await file.text() : String(fd.get("csv") ?? "");
  saveTraffic(pid, parseTrafficCsv(csv), "csv");
  revalidatePath(`/projects/${pid}/traffic`);
}

export async function syncGa4Action(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const days = Number(fd.get("days") ?? 90);
  const conn = getConnection(pid, "ga4");
  if (conn) {
    // Google連携を優先。失敗は画面に残す
    try {
      if (!conn.property) throw new Error("GA4プロパティを選択してください");
      saveTraffic(pid, await fetchGa4(await connectionAccessToken(pid, "ga4"), conn.property, days), "ga4");
      setConnectionResult(pid, "ga4", "");
    } catch (e) {
      setConnectionResult(pid, "ga4", (e as Error).message);
    }
  } else {
    const p = getProject(pid)!;
    if (!p.ga4_property_id) throw new Error("GA4プロパティIDが未設定です（設定画面）");
    saveTraffic(pid, await fetchGa4(await serviceAccountToken(), p.ga4_property_id, days), "ga4");
  }
  revalidatePath(`/projects/${pid}/traffic`);
}

export async function syncGscAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  try {
    const conn = getConnection(pid, "gsc");
    if (!conn?.property) throw new Error("Search Consoleのプロパティを選択してください");
    saveGsc(pid, await fetchGsc(await connectionAccessToken(pid, "gsc"), conn.property, Number(fd.get("days") ?? 90)));
    setConnectionResult(pid, "gsc", "");
  } catch (e) {
    setConnectionResult(pid, "gsc", (e as Error).message);
  }
  revalidatePath(`/projects/${pid}/traffic`);
}

// ---------- Google連携（OAuth） ----------

function googleTarget(fd: FormData): { pid: number; service: GoogleService } {
  const pid = id(fd.get("projectId"));
  const service = fd.get("service");
  if (!isGoogleService(service) || !getProject(pid)) throw new Error("不正なリクエストです");
  return { pid, service };
}

export async function connectGoogleAction(fd: FormData) {
  const { pid, service } = googleTarget(fd);
  if (!googleOAuthAvailable(service)) throw new Error("このGoogle連携は現在利用できません");
  const pending = newPending(pid, service);
  (await cookies()).set(OAUTH_COOKIE, JSON.stringify(pending), {
    httpOnly: true, sameSite: "lax", secure: redirectIsHttps(), path: "/api/google", maxAge: 600,
  });
  redirect(authorizationUrl(pending));
}

export async function selectGooglePropertyAction(fd: FormData) {
  const { pid, service } = googleTarget(fd);
  const before = getConnection(pid, service)?.property;
  const property = str(fd.get("property"));
  if (!selectProperty(pid, service, property)) throw new Error("選択できないプロパティです");
  // 別サイトの数値が残らないよう、GSCはプロパティを変えたら消して再取得してもらう
  if (service === "gsc" && property !== before) saveGsc(pid, []);
  revalidatePath(`/projects/${pid}/traffic`);
}

export async function refreshGooglePropertiesAction(fd: FormData) {
  const { pid, service } = googleTarget(fd);
  await refreshProperties(pid, service);
  revalidatePath(`/projects/${pid}/traffic`);
}

export async function disconnectGoogleAction(fd: FormData) {
  const { pid, service } = googleTarget(fd);
  await disconnectGoogle(pid, service);
  revalidatePath(`/projects/${pid}/traffic`);
}

export async function clearTrafficAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const what = str(fd.get("what"));
  if (what === "bots") db().prepare("DELETE FROM bot_hits WHERE project_id = ?").run(pid);
  else if (what === "gsc") saveGsc(pid, []);
  else db().prepare("DELETE FROM traffic_daily WHERE project_id = ?").run(pid);
  revalidatePath(`/projects/${pid}/traffic`);
}

export async function runAuditAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const urls = list(fd.get("urls")).filter((u) => /^https?:\/\//.test(u)).slice(0, 10);
  for (const url of urls) {
    try {
      const r = await auditPage(url, { render: fd.get("render") === "on" });
      db().prepare("INSERT INTO audits (project_id, url, score, result) VALUES (?, ?, ?, ?)").run(pid, url, r.score, JSON.stringify(r));
    } catch (e) {
      const r = { url, error: String((e as Error).message), issues: [], score: 0 };
      db().prepare("INSERT INTO audits (project_id, url, score, result) VALUES (?, ?, 0, ?)").run(pid, url, JSON.stringify(r));
    }
  }
  generateActions(pid);
  revalidatePath(`/projects/${pid}/audit`);
}

export async function adviseAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const auditId = id(fd.get("auditId"));
  const row = db().prepare("SELECT result FROM audits WHERE id = ? AND project_id = ?").get(auditId, pid) as { result: string } | undefined;
  if (!row) return;
  const r = j<AuditResult & { advice?: unknown }>(row.result, {} as AuditResult);
  const targets = list(fd.get("questions"));
  const advice = await advisePage({
    url: r.url,
    pageText: r.rawText ?? "",
    auditSummary: r.issues.map((i) => `${i.severity}: ${i.title}`).join(" / "),
    targetQuestions: targets,
  });
  db().prepare("UPDATE audits SET result = ? WHERE id = ?").run(JSON.stringify({ ...r, advice }), auditId);
  revalidatePath(`/projects/${pid}/audit`);
}

// ---------- 改善アクション ----------

export async function regenerateActionsAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  generateActions(pid);
  revalidatePath(`/projects/${pid}/actions`);
}

export async function updateActionStatusAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const status = str(fd.get("status"));
  db()
    .prepare("UPDATE actions SET status = ?, done_at = CASE WHEN ? = 'done' THEN datetime('now') ELSE NULL END WHERE id = ? AND project_id = ?")
    .run(status, status, id(fd.get("actionId")), pid);
  revalidatePath(`/projects/${pid}`, "layout");
}

export async function addManualActionAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db()
    .prepare("INSERT INTO actions (project_id, category, title, detail, priority, origin) VALUES (?, ?, ?, ?, ?, 'manual')")
    .run(pid, str(fd.get("category")) || "other", str(fd.get("title")), str(fd.get("detail")), Number(fd.get("priority") ?? 60));
  revalidatePath(`/projects/${pid}/actions`);
}

// ---------- コンテンツ ----------

export async function generateDraftAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const p = getProject(pid)!;
  const kind = (str(fd.get("kind")) || "faq") as "faq" | "article" | "rewrite";
  const promptIds = fd.getAll("promptIds").map(Number).filter(Boolean);
  const run = latestDoneRun(pid);
  const parts: string[] = [
    `# 自社\n${p.brand_name}（${p.category}）\n${p.description}`,
    `# ファクトシート（これ以外の事実は書かない）\n${p.facts || "（未登録）"}`,
    `# 競合\n${listCompetitors(pid).map((c) => c.name).join("、")}`,
  ];
  if (run && promptIds.length) {
    for (const promptId of promptIds.slice(0, 8)) {
      const { views } = promptEngineViews(pid, promptId, [run.id]);
      parts.push(buildEvidence(pid, promptId, views).slice(0, 4000));
    }
  }
  const extra = str(fd.get("notes"));
  if (extra) parts.push(`# 追加の指示・材料（営業でよく聞かれる質問、顧客の声など）\n${extra}`);
  const target = str(fd.get("target"));
  if (target) parts.push(`# 対象ページ / 狙う質問\n${target}`);
  const content = await generateDraft(kind, parts.join("\n\n"));
  const title = str(fd.get("title")) || `${kind === "faq" ? "FAQ" : kind === "article" ? "記事" : "改善案"}: ${target || (promptIds[0] ? getPrompt(promptIds[0])?.text : "") || p.category}`;
  db().prepare("INSERT INTO drafts (project_id, kind, title, target, content) VALUES (?, ?, ?, ?, ?)").run(pid, kind, title, target, content);
  revalidatePath(`/projects/${pid}/content`);
}

export async function updateDraftAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db().prepare("UPDATE drafts SET title = ?, content = ?, status = ? WHERE id = ? AND project_id = ?")
    .run(str(fd.get("title")), String(fd.get("content") ?? ""), str(fd.get("status")) || "draft", id(fd.get("draftId")), pid);
  revalidatePath(`/projects/${pid}/content`);
}

export async function pushDraftAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  const draftId = id(fd.get("draftId"));
  const d = db().prepare("SELECT * FROM drafts WHERE id = ? AND project_id = ?").get(draftId, pid) as { title: string; content: string } | undefined;
  if (!d) return;
  const url = await pushDraftToWordPress(d.title, d.content);
  db().prepare("UPDATE drafts SET status = 'pushed', external_url = ? WHERE id = ?").run(url, draftId);
  revalidatePath(`/projects/${pid}/content`);
}

export async function deleteDraftAction(fd: FormData) {
  const pid = id(fd.get("projectId"));
  db().prepare("DELETE FROM drafts WHERE id = ? AND project_id = ?").run(id(fd.get("draftId")), pid);
  revalidatePath(`/projects/${pid}/content`);
}
