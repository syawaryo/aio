import { db, j } from "./db";
import { ENGINE_LABELS, latestDoneRun, type EngineId } from "./models";
import { domainRows, entityStats, loadDataset, promptRows, PROMPT_STATUS_LABELS } from "./analysis/metrics";
import type { AuditResult } from "./site/audit";

export const ACTION_CATEGORIES: Record<string, string> = {
  technical: "技術修正",
  own_content: "自社ページ改善",
  new_page: "新規ページ作成",
  third_party: "第三者メディア掲載・修正依頼",
  misinformation: "誤情報の訂正",
  pr: "事例・PR・発信",
  other: "その他",
};

export const ACTION_STATUS: Record<string, string> = { todo: "未着手", doing: "対応中", done: "完了", dismissed: "対象外" };

interface NewAction {
  category: string;
  title: string;
  detail: string;
  priority: number;
  rule_key: string;
  evidence: Record<string, unknown>;
}

function upsert(projectId: number, a: NewAction) {
  const d = db();
  const existing = d.prepare("SELECT id, status FROM actions WHERE project_id = ? AND rule_key = ?").get(projectId, a.rule_key) as
    | { id: number; status: string }
    | undefined;
  if (!existing) {
    d.prepare(
      "INSERT INTO actions (project_id, category, title, detail, priority, origin, rule_key, evidence) VALUES (?, ?, ?, ?, ?, 'auto', ?, ?)",
    ).run(projectId, a.category, a.title, a.detail, a.priority, a.rule_key, JSON.stringify(a.evidence));
    return 1;
  }
  if (existing.status === "todo") {
    d.prepare("UPDATE actions SET title = ?, detail = ?, priority = ?, evidence = ? WHERE id = ?").run(
      a.title, a.detail, a.priority, JSON.stringify(a.evidence), existing.id,
    );
  }
  return 0;
}

const ENGINE_TIPS: Partial<Record<EngineId, string>> = {
  chatgpt: "ChatGPTの検索はBing系インデックスを利用。Bing Webmaster Tools への登録・サイトマップ送信・IndexNow 対応、Bingでの順位確認を行う。OAI-SearchBot を robots.txt で許可。",
  gemini: "GeminiはGoogle検索インデックスを利用。Google検索での該当クエリの順位、Search Console でのインデックス状況、構造化データを確認。",
  aio: "AI OverviewsはGoogle検索の上位ページから引用されやすい。該当クエリでの順位とスニペット制御（nosnippet等）を確認。",
  claude: "Claudeは独自のWeb検索を利用。Claude-SearchBot / Claude-User を許可し、第三者サイトでの言及を増やす。",
  perplexity: "Perplexityは独自インデックス＋複数ソース。PerplexityBot を許可し、比較・レビューサイトや UGC（Reddit/note 等）での言及を増やす。",
  grok: "GrokはX(旧Twitter)の投稿を強く参照する。公式アカウント・社員・ユーザーによるXでの言及や比較投稿を増やす。",
};

/** 計測データ・監査結果から打ち手を自動生成する（既存アクションのステータスは保持） */
export function generateActions(projectId: number): number {
  let created = 0;
  const run = latestDoneRun(projectId);
  const d = db();

  // 1) 技術: 最新の監査結果
  const audits = d
    .prepare(
      `SELECT a.* FROM audits a JOIN (SELECT url, MAX(id) mid FROM audits WHERE project_id = ? GROUP BY url) l ON l.mid = a.id`,
    )
    .all(projectId) as { url: string; result: string }[];
  // サイト全体に効く問題（robots.txt / WAF）はURLごとではなく1件にまとめる
  const SITE_WIDE = new Set(["waf_blocked", "robots_search_blocked", "robots_training_blocked"]);
  const siteWide = new Map<string, { issue: AuditResult["issues"][number]; paths: string[] }>();
  for (const a of audits) {
    const r = j<AuditResult | null>(a.result, null);
    if (!r?.issues) continue;
    for (const issue of r.issues.filter((i) => i.severity === "critical" || i.severity === "warning")) {
      const path = new URL(a.url).pathname;
      if (SITE_WIDE.has(issue.key)) {
        const e = siteWide.get(issue.key) ?? { issue, paths: [] };
        e.paths.push(path);
        siteWide.set(issue.key, e);
        continue;
      }
      created += upsert(projectId, {
        category: issue.category === "access" || issue.category === "rendering" ? "technical" : "own_content",
        title: `${issue.title}（${path}）`,
        detail: issue.detail,
        priority: issue.severity === "critical" ? 90 : 55,
        rule_key: `audit:${a.url}:${issue.key}`,
        evidence: { url: a.url, issue: issue.key },
      });
    }
  }
  for (const [key, { issue, paths }] of siteWide) {
    created += upsert(projectId, {
      category: "technical",
      title: `${issue.title}（サイト全体）`,
      detail: `${issue.detail} 該当ページ: ${paths.join(", ")}`,
      priority: issue.severity === "critical" ? 95 : 55,
      rule_key: `audit:site:${key}`,
      evidence: { issue: key, paths },
    });
  }

  if (run) {
    const ds = loadDataset(projectId, [run.id]);
    const rows = promptRows(projectId, ds);

    // 2) 競合のみ表示 / 誰も出ない質問 → 新規ページ or 既存改善
    for (const r of rows) {
      if (r.status !== "competitor_only" && r.status !== "none" && r.status !== "both") continue;
      const vol = r.volume ?? 0;
      const base = r.status === "competitor_only" ? 70 : r.status === "both" ? 50 : 45;
      const priority = Math.min(95, base + Math.round(Math.log10(vol + 1) * 5));
      created += upsert(projectId, {
        category: r.status === "both" ? "own_content" : "new_page",
        title:
          r.status === "competitor_only"
            ? `「${r.text}」で競合（${r.bestCompetitor?.name}）だけが推薦されている`
            : r.status === "both"
              ? `「${r.text}」で競合（${r.bestCompetitor?.name}）に負けている`
              : `「${r.text}」はどの企業も推薦されていない（先行者になれる）`,
        detail:
          r.status === "competitor_only"
            ? "この質問に直接答えるページ（比較・選び方・FAQ）を作るか、既存ページに該当セクションを追加。質問詳細画面でAIが投げた検索クエリと引用元を確認し、そのクエリで上位に出るページを用意する。"
            : r.status === "both"
              ? `自社の言及率 ${Math.round(r.ownRate * 100)}% / 競合 ${Math.round((r.bestCompetitor?.rate ?? 0) * 100)}%。引用元を確認し、競合が引用されているページ・媒体に自社情報を載せる。`
              : "一般論で回答されている質問。具体的な基準・数値・事例を含むページを作れば最初に引用される余地がある。",
        priority,
        rule_key: `prompt:${r.promptId}:${r.status === "both" ? "behind" : "gap"}`,
        evidence: { promptId: r.promptId, status: PROMPT_STATUS_LABELS[r.status], ownRate: r.ownRate, volume: r.volume },
      });
    }

    // 3) 第三者メディア: 競合のみ言及される回答で引用されている媒体
    for (const dom of domainRows(ds).filter((x) => ["review", "media", "other", "ugc", "wikipedia"].includes(x.type))) {
      if (dom.competitorOnly < 2 || dom.competitorOnly <= dom.withOwn) continue;
      created += upsert(projectId, {
        category: "third_party",
        title: `${dom.domain} に自社情報を掲載・更新してもらう`,
        detail: `この媒体は「競合だけが推薦される回答」で ${dom.competitorOnly} 回引用されています（自社言及ありの回答では ${dom.withOwn} 回）。比較記事への掲載依頼、レビュー投稿の促進、掲載情報の更新依頼を検討。代表URL: ${dom.sampleUrls.map((u) => u.url).slice(0, 2).join(" , ")}`,
        priority: Math.min(90, 50 + dom.competitorOnly * 4),
        rule_key: `domain:${dom.domain}`,
        evidence: { domain: dom.domain, competitorOnly: dom.competitorOnly, withOwn: dom.withOwn },
      });
    }

    // 4) エンジン別の弱点
    const own = (e: string) => entityStats(ds, (r) => r.engine === e).find((s) => s.type === "own");
    const engines = [...new Set(ds.responses.map((r) => r.engine))];
    const rates = engines.map((e) => ({ e, rate: own(e)?.rate ?? 0, n: own(e)?.n ?? 0 })).filter((x) => x.n >= 10);
    const avg = rates.reduce((s, x) => s + x.rate, 0) / (rates.length || 1);
    for (const x of rates) {
      if (avg > 0.05 && x.rate < avg * 0.5 && ENGINE_TIPS[x.e as EngineId]) {
        created += upsert(projectId, {
          category: "technical",
          title: `${ENGINE_LABELS[x.e as EngineId]} での言及率が他より低い（${Math.round(x.rate * 100)}% / 平均 ${Math.round(avg * 100)}%）`,
          detail: ENGINE_TIPS[x.e as EngineId]!,
          priority: 65,
          rule_key: `engine:${x.e}`,
          evidence: { engine: x.e, rate: x.rate, avg },
        });
      }
    }

    // 5) 誤情報
    const checks = d
      .prepare(
        `SELECT rc.response_id, rc.result, r.engine, p.text FROM response_checks rc JOIN responses r ON r.id = rc.response_id
         JOIN prompts p ON p.id = r.prompt_id WHERE r.run_id = ?`,
      )
      .all(run.id) as { response_id: number; result: string; engine: string; text: string }[];
    for (const c of checks) {
      const res = j<{ claims: { claim: string; verdict: string; correction: string }[] }>(c.result, { claims: [] });
      for (const cl of res.claims.filter((x) => x.verdict === "incorrect" || x.verdict === "outdated")) {
        const sources = d
          .prepare("SELECT DISTINCT domain FROM citations WHERE response_id = ? AND cited = 1")
          .all(c.response_id) as { domain: string }[];
        created += upsert(projectId, {
          category: "misinformation",
          title: `${ENGINE_LABELS[c.engine as EngineId] ?? c.engine} が誤った情報を回答: ${cl.claim.slice(0, 60)}`,
          detail: `正しくは: ${cl.correction || "（ファクトシート参照）"}。この回答の引用元（${sources.map((s) => s.domain).join(", ") || "なし＝学習データ由来の可能性"}）の情報を修正依頼し、自社サイトの該当情報を最新・明確に記載する。`,
          priority: cl.verdict === "incorrect" ? 85 : 70,
          rule_key: `misinfo:${cl.claim.slice(0, 80)}`,
          evidence: { responseId: c.response_id, question: c.text, verdict: cl.verdict },
        });
      }
    }
  }

  // 6) ボットが来ていない
  const botCount = d.prepare("SELECT COUNT(*) n FROM bot_hits WHERE project_id = ?").get(projectId) as { n: number };
  if (botCount.n > 0) {
    const ops = d
      .prepare("SELECT operator, SUM(hits) hits FROM bot_hits WHERE project_id = ? AND purpose IN ('search','user') GROUP BY operator")
      .all(projectId) as { operator: string; hits: number }[];
    for (const op of ["OpenAI", "Anthropic", "Perplexity"]) {
      if (!ops.find((o) => o.operator === op && o.hits > 0)) {
        created += upsert(projectId, {
          category: "technical",
          title: `${op} の検索/取得クローラーのアクセスがログに見当たらない`,
          detail: "robots.txt・WAF・CDN のボット設定でブロックしていないか確認。正常なら、そのAIの回答で自社ページが参照されていない状態です。",
          priority: 60,
          rule_key: `bots:${op}`,
          evidence: { operator: op },
        });
      }
    }
  }
  return created;
}
