import { createRequire } from "node:module";
import path from "node:path";
import { parse, type HTMLElement } from "node-html-parser";
import { ROBOTS_CHECK_TOKENS } from "./bots";

export type Severity = "critical" | "warning" | "info" | "ok";

export interface AuditIssue {
  key: string;
  severity: Severity;
  category: "access" | "rendering" | "structure" | "schema" | "freshness" | "facts";
  title: string;
  detail: string;
}

export interface AuditResult {
  url: string;
  fetchedAt: string;
  score: number;
  status: number;
  robots: { found: boolean; rules: { bot: string; allowed: boolean; rule: string }[]; sitemaps: string[] };
  uaChecks: { bot: string; status: number | null; blocked: boolean; note: string }[];
  meta: { title: string; description: string; canonical: string; robotsMeta: string; xRobotsTag: string; lang: string };
  rendering: { rawTextLength: number; renderedTextLength: number | null; ratio: number | null };
  structure: { h1: number; h2: number; h3: number; lists: number; tables: number; faqBlocks: number; paragraphs: number; avgParagraphChars: number };
  schema: { types: string[] };
  freshness: { modified: string | null };
  facts: { numbersPer1000: number };
  llmsTxt: boolean;
  issues: AuditIssue[];
  rawText: string;
}

const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const AI_UAS: Record<string, string> = {
  GPTBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.3; +https://openai.com/gptbot)",
  "OAI-SearchBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.3; +https://openai.com/searchbot",
  "ChatGPT-User": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
  ClaudeBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
  "Claude-User": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-User/1.0; +Claude-User@anthropic.com)",
  PerplexityBot: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
};

async function get(url: string, ua: string, timeout = 20_000) {
  const res = await fetch(url, { headers: { "user-agent": ua, accept: "text/html,*/*" }, redirect: "follow", signal: AbortSignal.timeout(timeout) });
  const body = await res.text();
  return { status: res.status, headers: res.headers, body };
}

// ---------- robots.txt ----------

interface RobotsGroup {
  agents: string[];
  rules: { allow: boolean; path: string }[];
}

export function parseRobots(txt: string): { groups: RobotsGroup[]; sitemaps: string[] } {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let cur: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], rules: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (key === "sitemap") sitemaps.push(val);
      else if (cur && (key === "allow" || key === "disallow")) cur.rules.push({ allow: key === "allow", path: val });
    }
  }
  return { groups, sitemaps };
}

function ruleMatches(rulePath: string, path: string): boolean {
  if (!rulePath) return false;
  const anchored = rulePath.endsWith("$");
  const pattern = rulePath
    .replace(/\$$/, "")
    .split("*")
    .map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
}

/** RFC 9309: UAに一致する最も具体的なグループを選び、最長一致ルールで判定（同長なら Allow 優先） */
export function robotsAllows(robots: { groups: RobotsGroup[] }, token: string, path: string): { allowed: boolean; rule: string } {
  const t = token.toLowerCase();
  // 最も長く一致するUA名のグループを優先
  let group: RobotsGroup | undefined;
  let bestLen = 0;
  for (const g of robots.groups)
    for (const a of g.agents)
      if (a !== "*" && t.includes(a) && a.length > bestLen) {
        group = g;
        bestLen = a.length;
      }
  group ??= robots.groups.find((g) => g.agents.includes("*"));
  if (!group) return { allowed: true, rule: "（該当ルールなし）" };
  let best: { allow: boolean; path: string } | null = null;
  for (const r of group.rules) {
    if (r.path === "" && !r.allow) continue; // "Disallow:" (空) は全許可
    if (!ruleMatches(r.path, path)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  if (!best) return { allowed: true, rule: `User-agent: ${group.agents.join(", ")}（該当パスなし）` };
  return { allowed: best.allow, rule: `User-agent: ${group.agents.join(", ")} / ${best.allow ? "Allow" : "Disallow"}: ${best.path}` };
}

// ---------- HTML 解析 ----------

function visibleText(root: HTMLElement): string {
  const clone = parse(root.toString());
  clone.querySelectorAll("script,style,noscript,template,svg,iframe").forEach((n) => n.remove());
  return (clone.querySelector("body") ?? clone).textContent.replace(/\s+/g, " ").trim();
}

function schemaTypes(root: HTMLElement): string[] {
  const types = new Set<string>();
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === "object") {
      const t = (o as Record<string, unknown>)["@type"];
      if (typeof t === "string") types.add(t);
      if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && types.add(x));
      Object.values(o).forEach(walk);
    }
  };
  for (const s of root.querySelectorAll('script[type="application/ld+json"]')) {
    try {
      walk(JSON.parse(s.textContent));
    } catch {
      /* ignore broken JSON-LD */
    }
  }
  for (const el of root.querySelectorAll("[itemtype]")) {
    const t = el.getAttribute("itemtype")?.split("/").pop();
    if (t) types.add(t);
  }
  return [...types];
}

interface PwPage {
  goto(url: string, o: object): Promise<unknown>;
  evaluate<T>(fn: () => T): Promise<T>;
}

async function renderedTextLength(url: string): Promise<number | null> {
  try {
    // バンドラに解決させないよう実行時に require する（未インストール環境では null を返す）
    const req = createRequire(path.join(process.cwd(), "package.json"));
    const pw = req("playwright") as {
      chromium: { launch(): Promise<{ newPage(o: object): Promise<PwPage>; close(): Promise<void> }> };
    };
    const browser = await pw.chromium.launch();
    try {
      const page = await browser.newPage({ userAgent: BROWSER_UA });
      await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
      const t: string = await page.evaluate(() => document.body?.innerText ?? "");
      return t.replace(/\s+/g, " ").trim().length;
    } finally {
      await browser.close();
    }
  } catch {
    return null;
  }
}

function isChallenge(body: string) {
  return /cf-chl|Just a moment\.\.\.|captcha|Access Denied|Attention Required/i.test(body.slice(0, 5000));
}

export async function auditPage(url: string, opts: { render?: boolean } = {}): Promise<AuditResult> {
  const u = new URL(url);
  const origin = u.origin;
  const issues: AuditIssue[] = [];

  // robots.txt
  let robotsTxt = "";
  let robotsFound = false;
  try {
    const r = await get(`${origin}/robots.txt`, BROWSER_UA, 10_000);
    if (r.status === 200) {
      robotsTxt = r.body;
      robotsFound = true;
    }
  } catch {
    /* none */
  }
  const robots = parseRobots(robotsTxt);
  const rules = ROBOTS_CHECK_TOKENS.map((bot) => ({ bot, ...robotsAllows(robots, bot, u.pathname + u.search) }));
  const blocked = rules.filter((r) => !r.allowed);
  const searchBlocked = blocked.filter((r) => /SearchBot|User|PerplexityBot|Googlebot|bingbot/.test(r.bot));
  if (searchBlocked.length)
    issues.push({
      key: "robots_search_blocked", severity: "critical", category: "access",
      title: `AI検索系クローラーが robots.txt でブロックされています（${searchBlocked.map((r) => r.bot).join(", ")}）`,
      detail: "検索・回答時の取得がブロックされると、そのAIの回答に引用されません。学習用（GPTBot/ClaudeBot等）とは分けて許可を検討してください。",
    });
  const trainBlocked = blocked.filter((r) => !searchBlocked.includes(r));
  if (trainBlocked.length)
    issues.push({
      key: "robots_training_blocked", severity: "info", category: "access",
      title: `学習用クローラーをブロック中（${trainBlocked.map((r) => r.bot).join(", ")}）`,
      detail: "学習用のブロックは方針次第。ただしモデルの事前知識（検索なし回答）に自社が載りにくくなる点は把握しておくべきです。",
    });

  // 本体取得（ブラウザUA）
  const main = await get(url, BROWSER_UA);
  const root = parse(main.body);
  const rawText = visibleText(root);

  // AIのUAで取得できるか（WAF/CDNのボット対策で弾かれていないか）
  const uaChecks = await Promise.all(
    Object.entries(AI_UAS).map(async ([bot, ua]) => {
      try {
        const r = await get(url, ua, 15_000);
        const challenge = isChallenge(r.body);
        const blockedUa = r.status >= 400 || challenge || (main.status === 200 && r.status !== 200);
        return { bot, status: r.status, blocked: blockedUa, note: challenge ? "チャレンジページ/ブロック画面" : "" };
      } catch (e) {
        return { bot, status: null, blocked: true, note: String((e as Error).message).slice(0, 80) };
      }
    }),
  );
  const uaBlocked = uaChecks.filter((c) => c.blocked);
  if (uaBlocked.length)
    issues.push({
      key: "waf_blocked", severity: "critical", category: "access",
      title: `AIクローラーのUAでアクセスすると弾かれます（${uaBlocked.map((c) => c.bot).join(", ")}）`,
      detail: "WAF/CDNのボット対策でブロックされている可能性。Cloudflare等の『AIボット』設定や Bot Fight Mode を確認してください（実際のクローラーはIPでも検証されるため、本チェックはUA偽装での簡易判定）。",
    });

  // meta
  const robotsMeta = (root.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "").toLowerCase();
  const xRobotsTag = (main.headers.get("x-robots-tag") ?? "").toLowerCase();
  const meta = {
    title: root.querySelector("title")?.textContent.trim() ?? "",
    description: root.querySelector('meta[name="description"]')?.getAttribute("content") ?? "",
    canonical: root.querySelector('link[rel="canonical"]')?.getAttribute("href") ?? "",
    robotsMeta, xRobotsTag,
    lang: root.querySelector("html")?.getAttribute("lang") ?? "",
  };
  const directives = `${robotsMeta},${xRobotsTag}`;
  if (/noindex/.test(directives))
    issues.push({ key: "noindex", severity: "critical", category: "access", title: "noindex が指定されています", detail: "検索インデックスに載らないため、AI検索でもほぼ引用されません。" });
  if (/nosnippet|max-snippet:\s*0/.test(directives))
    issues.push({ key: "nosnippet", severity: "critical", category: "access", title: "nosnippet / max-snippet:0 が指定されています", detail: "GoogleのAI Overviews/AI Modeではスニペット制御が引用可否に直結します。" });
  if (main.status >= 400)
    issues.push({ key: "status", severity: "critical", category: "access", title: `HTTPステータス ${main.status}`, detail: "ページが正常に返っていません。" });

  // レンダリング依存
  const renderedLen = opts.render === false ? null : await renderedTextLength(url);
  const ratio = renderedLen ? rawText.length / renderedLen : null;
  if (ratio !== null && ratio < 0.5)
    issues.push({
      key: "js_rendering", severity: "critical", category: "rendering",
      title: `本文の${Math.round((1 - ratio) * 100)}%がJavaScript実行後にしか表示されません`,
      detail: "多くのAIクローラーはJSを実行しません。料金表・比較表・FAQなど重要情報はサーバー側で静的HTMLとして出力してください（SSR/SSG）。",
    });
  else if (rawText.length < 500)
    issues.push({ key: "thin", severity: "warning", category: "rendering", title: "HTMLから取得できる本文が非常に少ない", detail: `静的HTMLのテキストが ${rawText.length} 文字しかありません。` });

  // 構造
  const paragraphs = root.querySelectorAll("p").map((p) => p.textContent.trim()).filter((t) => t.length > 20);
  const types = schemaTypes(root);
  const faqBlocks =
    (types.includes("FAQPage") ? 1 : 0) +
    root.querySelectorAll("details").length +
    root.querySelectorAll("h2,h3,dt").filter((h) => /[?？]$/.test(h.textContent.trim())).length;
  const structure = {
    h1: root.querySelectorAll("h1").length,
    h2: root.querySelectorAll("h2").length,
    h3: root.querySelectorAll("h3").length,
    lists: root.querySelectorAll("ul,ol").length,
    tables: root.querySelectorAll("table").length,
    faqBlocks,
    paragraphs: paragraphs.length,
    avgParagraphChars: paragraphs.length ? Math.round(paragraphs.reduce((s, p) => s + p.length, 0) / paragraphs.length) : 0,
  };
  if (structure.h1 !== 1)
    issues.push({ key: "h1", severity: "warning", category: "structure", title: `h1 が ${structure.h1} 個`, detail: "ページの主題を1つの h1 で明示してください。" });
  if (structure.h2 < 2)
    issues.push({ key: "headings", severity: "warning", category: "structure", title: "見出し（h2）が少ない", detail: "AIは見出し単位で内容を切り出します。論点ごとに h2/h3 で区切ってください。" });
  if (faqBlocks === 0)
    issues.push({ key: "no_faq", severity: "info", category: "structure", title: "FAQ（質問形式の見出し）がない", detail: "AIに実際に投げられる質問文を見出しにし、直後に1〜2文で結論を書くと引用されやすくなります。" });
  if (structure.avgParagraphChars > 300)
    issues.push({ key: "long_paragraphs", severity: "info", category: "structure", title: "段落が長い", detail: `平均 ${structure.avgParagraphChars} 文字。1段落1論点・結論先出しにすると抽出されやすくなります。` });

  // 構造化データ
  if (!types.length)
    issues.push({ key: "no_schema", severity: "warning", category: "schema", title: "構造化データ（JSON-LD）がない", detail: "Organization / Product / FAQPage / Article 等で、企業・製品・料金などの事実を機械可読にしてください。" });
  else if (!types.some((t) => ["Organization", "Corporation", "Product", "SoftwareApplication", "Service", "LocalBusiness"].includes(t)))
    issues.push({ key: "no_entity_schema", severity: "info", category: "schema", title: "企業・製品のエンティティ情報がない", detail: "Organization や Product/SoftwareApplication を追加し、sameAs で公式SNS・Wikipedia等と紐づけると、AIがブランドを正しく同定しやすくなります。" });

  // 鮮度
  const modified =
    root.querySelector('meta[property="article:modified_time"]')?.getAttribute("content") ??
    /"dateModified"\s*:\s*"([^"]+)"/.exec(main.body)?.[1] ??
    root.querySelector("time[datetime]")?.getAttribute("datetime") ??
    main.headers.get("last-modified");
  if (!modified)
    issues.push({ key: "no_date", severity: "info", category: "freshness", title: "更新日が機械的に読み取れない", detail: "dateModified（JSON-LD）や <time datetime> で最終更新日を明示してください。AIは鮮度を重視する傾向があります。" });
  else if (Date.now() - new Date(modified).getTime() > 365 * 86400_000)
    issues.push({ key: "stale", severity: "warning", category: "freshness", title: "1年以上更新されていません", detail: `最終更新: ${modified}` });

  // 事実密度（数値の出現頻度）
  const nums = (rawText.match(/\d[\d,.]*\s*(%|円|万|件|社|人|年|ヶ月|か月|日|時間|分|GB|MB)?/g) ?? []).length;
  const numbersPer1000 = rawText.length ? Math.round((nums / rawText.length) * 1000 * 10) / 10 : 0;
  if (rawText.length > 1000 && numbersPer1000 < 2)
    issues.push({ key: "low_fact_density", severity: "info", category: "facts", title: "数値・具体的事実が少ない", detail: "料金・導入社数・対応範囲・時間など、引用可能な具体的事実を増やすとAIに使われやすくなります。" });

  // llms.txt
  let llmsTxt = false;
  try {
    const r = await get(`${origin}/llms.txt`, BROWSER_UA, 8000);
    llmsTxt = r.status === 200 && !/<html/i.test(r.body.slice(0, 200));
  } catch {
    /* none */
  }

  const weights: Record<Severity, number> = { critical: 25, warning: 8, info: 3, ok: 0 };
  const score = Math.max(0, 100 - issues.reduce((s, i) => s + weights[i.severity], 0));

  return {
    url, fetchedAt: new Date().toISOString(), score, status: main.status,
    robots: { found: robotsFound, rules: rules.map((r) => ({ bot: r.bot, allowed: r.allowed, rule: r.rule })), sitemaps: robots.sitemaps },
    uaChecks, meta,
    rendering: { rawTextLength: rawText.length, renderedTextLength: renderedLen, ratio },
    structure, schema: { types }, freshness: { modified }, facts: { numbersPer1000 }, llmsTxt,
    issues, rawText: rawText.slice(0, 20000),
  };
}
