import { db, tx } from "./db";
import type { EngineId } from "./models";
import { analyzeResponse } from "./analysis/store";
import { domainLabels, entitiesFor } from "./models";
import { generateActions } from "./actions";
import type { AuditResult } from "./site/audit";

/**
 * 営業デモ用の架空データ。ブランド・競合・メディアはすべて架空（.example ドメイン）。
 * 実在企業・実在サイトの記録ではないことを UI 上でも明示する。
 */

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OWN = { name: "ハレ勤怠", aliases: ["Hare Kintai", "ハレキンタイ"], domain: "hare-kintai.example" };
const COMPETITORS = [
  { name: "ソラタイム", aliases: ["SoraTime"], domain: "soratime.example", strength: 0.75 },
  { name: "クロノワークス", aliases: ["ChronoWorks"], domain: "chronoworks.example", strength: 0.6 },
  { name: "ツバメ勤怠", aliases: ["Tsubame"], domain: "tsubame-kintai.example", strength: 0.4 },
];
const THIRD: { domain: string; type: string; title: string; paths: string[] }[] = [
  { domain: "saas-navi.example", type: "review", title: "SaaSナビ｜勤怠管理システム比較", paths: ["/kintai/ranking", "/kintai/compare", "/kintai/price"] },
  { domain: "biz-review.example", type: "review", title: "ビズレビュー", paths: ["/category/attendance", "/products/soratime"] },
  { domain: "hr-times.example", type: "media", title: "HRタイムズ", paths: ["/articles/kintai-2026", "/articles/shift-dx"] },
  { domain: "qa-square.example", type: "ugc", title: "Q&Aスクエア", paths: ["/q/1029384", "/q/2203911"] },
  { domain: "sns-post.example", type: "ugc", title: "SNS投稿", paths: ["/posts/88123", "/posts/90211"] },
  { domain: "roumu-guide.example", type: "other", title: "労務ガイド", paths: ["/attendance/law", "/paid-leave"] },
  { domain: "mhlw-demo.example", type: "gov", title: "（架空）労働行政ポータル", paths: ["/kintai/guideline"] },
];

const TOPICS = ["勤怠管理システム", "シフト管理", "有給休暇管理"];

const PROMPTS: { text: string; intent: string; topic: number; keyword: string; volume: number; own: number; comp: number }[] = [
  { text: "従業員50人くらいの会社におすすめの勤怠管理システムは？", intent: "recommend", topic: 0, keyword: "勤怠管理システム おすすめ", volume: 14800, own: 0.55, comp: 1 },
  { text: "勤怠管理システムを比較して。料金と機能の違いを知りたい", intent: "compare", topic: 0, keyword: "勤怠管理システム 比較", volume: 9900, own: 0.5, comp: 1 },
  { text: "勤怠管理システムの料金相場はどれくらい？", intent: "price", topic: 0, keyword: "勤怠管理システム 料金", volume: 3600, own: 0.25, comp: 0.8 },
  { text: "無料で使える勤怠管理アプリはある？", intent: "recommend", topic: 0, keyword: "勤怠管理 無料", volume: 8100, own: 0, comp: 0.9 },
  { text: "飲食店のシフト管理に使えるツールを教えて", intent: "recommend", topic: 1, keyword: "シフト管理 飲食店", volume: 2400, own: 0, comp: 0.8 },
  { text: "シフト作成を自動化できるサービスは？", intent: "recommend", topic: 1, keyword: "シフト 自動作成", volume: 4400, own: 0.35, comp: 0.9 },
  { text: "アルバイトのシフト希望を集める一番楽な方法は？", intent: "howto", topic: 1, keyword: "シフト希望 集め方", volume: 1300, own: 0.1, comp: 0.3 },
  { text: "有給休暇の管理を自動化したい。何を使えばいい？", intent: "recommend", topic: 2, keyword: "有給管理 システム", volume: 2900, own: 0.6, comp: 0.7 },
  { text: "有給休暇の年5日取得義務を管理する方法は？", intent: "howto", topic: 2, keyword: "有給 5日 管理", volume: 6600, own: 0.05, comp: 0.15 },
  { text: "勤怠管理システムを導入するときの注意点は？", intent: "howto", topic: 0, keyword: "勤怠管理 導入 注意点", volume: 880, own: 0.2, comp: 0.4 },
  { text: "テレワーク社員の勤怠をきちんと管理できるツールは？", intent: "recommend", topic: 0, keyword: "テレワーク 勤怠管理", volume: 2900, own: 0.45, comp: 0.8 },
  { text: "ハレ勤怠の評判はどう？", intent: "review", topic: 0, keyword: "ハレ勤怠 評判", volume: 590, own: 0.98, comp: 0.4 },
  { text: "ハレ勤怠の料金プランを教えて", intent: "brand", topic: 0, keyword: "ハレ勤怠 料金", volume: 320, own: 0.99, comp: 0.2 },
  { text: "ソラタイムとハレ勤怠の違いは？", intent: "compare", topic: 0, keyword: "ソラタイム ハレ勤怠 比較", volume: 170, own: 0.97, comp: 1 },
  { text: "ソラタイムの代わりになる勤怠管理システムは？", intent: "alternative", topic: 0, keyword: "ソラタイム 代替", volume: 260, own: 0.4, comp: 1 },
  { text: "打刻漏れを減らせる勤怠管理システムはどれ？", intent: "recommend", topic: 0, keyword: "打刻漏れ 対策 システム", volume: 720, own: 0.3, comp: 0.7 },
  { text: "給与計算と連携できる勤怠管理システムのおすすめは？", intent: "recommend", topic: 0, keyword: "勤怠管理 給与計算 連携", volume: 1900, own: 0.15, comp: 0.9 },
  { text: "医療・介護施設向けの勤怠管理は何がいい？", intent: "recommend", topic: 0, keyword: "介護 勤怠管理", volume: 1600, own: 0, comp: 0.6 },
];

const ENGINES: { id: EngineId; model: string; mult: number; queries: boolean; thirdBias: string[] }[] = [
  { id: "chatgpt", model: "gpt-6-sol", mult: 0.85, queries: true, thirdBias: ["saas-navi.example", "biz-review.example"] },
  { id: "gemini", model: "gemini-flash-latest", mult: 1.1, queries: true, thirdBias: ["saas-navi.example", "hr-times.example"] },
  { id: "claude", model: "claude-opus-5-5", mult: 0.6, queries: true, thirdBias: ["roumu-guide.example", "hr-times.example"] },
  { id: "perplexity", model: "perplexity/sonar", mult: 1.0, queries: false, thirdBias: ["qa-square.example", "biz-review.example"] },
  { id: "grok", model: "grok-4.7", mult: 0.45, queries: true, thirdBias: ["sns-post.example"] },
];

const BLURBS: Record<string, string[]> = {
  ハレ勤怠: ["スマホ打刻とシフト作成が一体化しており、50〜300名規模の企業での導入が多い。", "有給の自動付与・取得義務アラートに強い。"],
  ソラタイム: ["知名度が高く、給与計算ソフトとの連携先が豊富。", "大企業向けの細かい権限設定が可能。"],
  クロノワークス: ["シフト自動作成のアルゴリズムに定評があり、飲食・小売で人気。", "初期費用無料のプランがある。"],
  ツバメ勤怠: ["低価格で小規模事業者向け。", "無料プラン（10名まで）がある。"],
};

function answerFor(prompt: string, listed: string[], r: () => number): string {
  if (!listed.length)
    return `「${prompt}」については、次の観点で整理すると判断しやすくなります。\n\n- 法令（労働基準法・働き方改革関連法）への対応状況\n- 打刻方法（スマホ・ICカード・PC）\n- 既存の給与計算との連携\n- 料金体系（1ユーザーあたり月額 or 定額）\n\n特定の製品よりも、自社の就業規則に合うかを無料トライアルで確認するのがおすすめです。`;
  const items = listed.map((n, i) => `${i + 1}. **${n}** — ${BLURBS[n][Math.floor(r() * BLURBS[n].length)]}`);
  return `ご質問の条件に合う代表的な選択肢は次のとおりです。\n\n${items.join("\n")}\n\n選ぶ際は、従業員数・雇用形態・既存の給与ソフトとの連携を基準に、複数社の無料トライアルで比較するとよいでしょう。`;
}

export function seedDemo(): number {
  const d = db();
  const r = rng(20261115);
  return tx(() => {
    const pid = Number(
      d
        .prepare(
          `INSERT INTO projects (name, brand_name, brand_aliases, own_domains, category, description, facts, country, is_demo)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'JP', 1)`,
        )
        .run(
          "【デモ】ハレ勤怠（架空）",
          OWN.name,
          JSON.stringify(OWN.aliases),
          JSON.stringify([OWN.domain]),
          "クラウド勤怠管理システム",
          "中堅企業向けのクラウド勤怠管理。スマホ打刻・シフト作成・有給管理が一体。※架空の企業",
          "- 料金: 1ユーザー月額300円（税抜）、最低利用料 月額3,000円、初期費用0円\n- 無料トライアル: 30日間\n- 主な機能: スマホ/ICカード打刻、シフト自動作成、有給自動付与・5日取得義務アラート、36協定アラート\n- 連携: 主要な給与計算ソフト5種とCSV/API連携\n- 導入社数: 2,400社（2026年10月時点）\n- 対応業種: 全業種（医療・介護向けテンプレートあり）",
        ).lastInsertRowid,
    );
    for (const c of COMPETITORS)
      d.prepare("INSERT INTO competitors (project_id, name, aliases, domains) VALUES (?, ?, ?, ?)").run(
        pid, c.name, JSON.stringify(c.aliases), JSON.stringify([c.domain]),
      );
    for (const t of THIRD)
      d.prepare("INSERT INTO domain_labels (project_id, domain, source_type) VALUES (?, ?, ?)").run(pid, t.domain, t.type);
    const topicIds = TOPICS.map((t) => Number(d.prepare("INSERT INTO topics (project_id, name) VALUES (?, ?)").run(pid, t).lastInsertRowid));
    const promptIds = PROMPTS.map((p) =>
      Number(
        d
          .prepare("INSERT INTO prompts (project_id, topic_id, text, intent, keyword, volume, volume_source) VALUES (?, ?, ?, ?, ?, ?, 'デモ（架空）')")
          .run(pid, topicIds[p.topic], p.text, p.intent, p.keyword, p.volume).lastInsertRowid,
      ),
    );

    const entities = entitiesFor(pid);
    const overrides = domainLabels(pid);
    const RUNS = 6;
    const SAMPLES = 3;
    const today = new Date();
    for (let w = 0; w < RUNS; w++) {
      const date = new Date(today.getTime() - (RUNS - 1 - w) * 7 * 86400_000);
      const started = date.toISOString().replace("T", " ").slice(0, 19);
      const total = PROMPTS.length * ENGINES.length * SAMPLES;
      const runId = Number(
        d
          .prepare(
            "INSERT INTO runs (project_id, label, engines, samples, status, total, done, failed, started_at, finished_at) VALUES (?, ?, ?, ?, 'done', ?, ?, 0, ?, ?)",
          )
          .run(pid, `週次計測 ${started.slice(0, 10)}`, JSON.stringify(ENGINES.map((e) => e.id)), SAMPLES, total, total, started, started)
          .lastInsertRowid,
      );
      // 施策の効果で週を追うごとに自社の出現率が上がる（4週目にFAQ公開を想定）
      const lift = w >= 3 ? 0.12 + (w - 3) * 0.04 : w * 0.01;
      PROMPTS.forEach((p, pi) => {
        for (const e of ENGINES) {
          for (let s = 0; s < SAMPLES; s++) {
            const ownP = p.own === 0 ? 0 : Math.min(0.99, p.own * e.mult + (p.own < 0.9 ? lift : 0));
            const listed: { name: string; score: number }[] = [];
            if (r() < ownP) listed.push({ name: OWN.name, score: r() * (0.6 + lift) + (p.own > 0.9 ? 0.5 : 0) });
            for (const c of COMPETITORS) {
              const cp = p.comp * c.strength * (e.id === "grok" ? 1.1 : 1);
              if (r() < cp) listed.push({ name: c.name, score: r() * c.strength + (p.text.includes(c.name) ? 0.6 : 0) });
            }
            listed.sort((a, b) => b.score - a.score);
            const names = listed.map((x) => x.name);
            const answer = answerFor(p.text, names, r);

            const queries = e.queries
              ? [p.keyword, `${p.keyword} 2026`, ...(r() < 0.5 ? [`${TOPICS[p.topic]} ランキング`] : [])]
              : [];
            const sources: { url: string; title: string; cited: boolean }[] = [];
            const pick = (dom: string, cited: boolean) => {
              const t = THIRD.find((x) => x.domain === dom)!;
              sources.push({ url: `https://${dom}${t.paths[Math.floor(r() * t.paths.length)]}`, title: t.title, cited });
            };
            for (const dom of e.thirdBias) pick(dom, r() < 0.8);
            for (const t of THIRD) if (!e.thirdBias.includes(t.domain) && r() < 0.18) pick(t.domain, r() < 0.5);
            for (const c of COMPETITORS)
              if (names.includes(c.name) && r() < 0.45)
                sources.push({ url: `https://${c.domain}/features`, title: `${c.name} 公式`, cited: r() < 0.7 });
            if (names.includes(OWN.name) && r() < 0.35 + lift)
              sources.push({ url: `https://${OWN.domain}/${r() < 0.5 ? "features" : "faq"}`, title: `${OWN.name} 公式`, cited: r() < 0.6 });
            else if (r() < 0.12)
              sources.push({ url: `https://${OWN.domain}/pricing`, title: `${OWN.name} 料金`, cited: false });
            if (e.id === "grok") sources.forEach((x) => x.url.includes("sns-post") && (x.cited = true));

            const info = d
              .prepare(
                `INSERT INTO responses (run_id, prompt_id, engine, model, sample_idx, answer, search_queries, latency_ms, raw, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              )
              .run(runId, promptIds[pi], e.id, e.model, s, answer, JSON.stringify(e.queries ? queries : []), 4000 + Math.floor(r() * 9000),
                JSON.stringify({ sources, demo: true }), started);
            const rid = Number(info.lastInsertRowid);
            analyzeResponse(rid, answer, sources, entities, overrides);

            // 誤情報の例（最新週の一部）
            if (w === RUNS - 1 && names.includes(OWN.name) && p.intent === "brand" && s === 0 && (e.id === "chatgpt" || e.id === "perplexity")) {
              d.prepare("INSERT INTO response_checks (response_id, result) VALUES (?, ?)").run(
                rid,
                JSON.stringify({
                  sentiment: 0.3,
                  sentiment_reason: "機能は肯定的だが料金について誤った記述がある",
                  claims: [
                    { claim: "ハレ勤怠は1ユーザーあたり月額500円", verdict: "outdated", correction: "現在は1ユーザー月額300円（税抜）。2025年の改定前の価格が残っている可能性" },
                    { claim: "無料トライアルは14日間", verdict: "incorrect", correction: "無料トライアルは30日間" },
                    { claim: "スマホ打刻に対応", verdict: "correct", correction: "" },
                  ],
                }),
              );
            }
          }
        }
      });
    }

    // サイト側データ（90日）
    const it = d.prepare(
      "INSERT INTO traffic_daily (project_id, date, source, medium, channel, ai_engine, landing_page, sessions, conversions, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'demo')",
    );
    const ib = d.prepare(
      "INSERT INTO bot_hits (project_id, date, bot, operator, purpose, path, status, hits, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'demo')",
    );
    const pages = ["/", "/features", "/pricing", "/faq", "/case-studies", "/blog/kintai-hikaku"];
    const aiSrc: [string, string, number][] = [
      ["chatgpt.com", "chatgpt", 0.55], ["perplexity.ai", "perplexity", 0.15], ["gemini.google.com", "gemini", 0.15],
      ["claude.ai", "claude", 0.08], ["grok.com", "grok", 0.03], ["copilot.microsoft.com", "other_ai", 0.04],
    ];
    const bots: [string, string, string, number, number][] = [
      ["Googlebot", "Google", "search", 120, 200], ["bingbot", "Microsoft", "search", 60, 200],
      ["GPTBot", "OpenAI", "training", 40, 200], ["OAI-SearchBot", "OpenAI", "search", 25, 200], ["ChatGPT-User", "OpenAI", "user", 18, 200],
      ["ClaudeBot", "Anthropic", "training", 30, 200], ["Claude-SearchBot", "Anthropic", "search", 6, 403], ["Claude-User", "Anthropic", "user", 4, 403],
      ["PerplexityBot", "Perplexity", "search", 12, 200], ["Perplexity-User", "Perplexity", "user", 9, 200], ["Google-Agent", "Google", "user", 3, 200],
    ];
    for (let i = 89; i >= 0; i--) {
      const date = new Date(today.getTime() - i * 86400_000).toISOString().slice(0, 10);
      const growth = 1 + (89 - i) / 60;
      const weekday = new Date(date).getDay() % 6 === 0 ? 0.55 : 1;
      for (const lp of pages) {
        const w = lp === "/" ? 1 : lp === "/blog/kintai-hikaku" ? 0.8 : lp === "/faq" ? (i < 21 ? 0.5 : 0.2) : 0.4;
        const org = Math.round((140 + r() * 40) * w * weekday);
        it.run(pid, date, "google", "organic", "organic", null, lp, org, Math.round(org * 0.012 * 10) / 10);
        it.run(pid, date, "yahoo", "organic", "organic", null, lp, Math.round(org * 0.12), 0);
        for (const [src, eng, share] of aiSrc) {
          const faqBoost = lp === "/faq" && i < 21 ? 2.5 : 1;
          const s = Math.round(9 * growth * share * w * weekday * faqBoost * (0.7 + r() * 0.6));
          if (s > 0) it.run(pid, date, src, "referral", "ai", eng, lp, s, Math.round(s * 0.035 * 10) / 10);
        }
      }
      for (const [bot, op, purpose, base, status] of bots) {
        const userGrowth = purpose === "user" ? growth : 1;
        for (const lp of pages) {
          const n = Math.round((base / pages.length) * userGrowth * (0.6 + r() * 0.8) * (lp === "/faq" && i < 21 && purpose === "user" ? 2.2 : 1));
          if (n > 0) ib.run(pid, date, bot, op, purpose, lp, status, n);
        }
      }
    }

    // ページ監査（デモ）
    const mkAudit = (path: string, score: number, issues: AuditResult["issues"], extra: Partial<AuditResult>): AuditResult => ({
      url: `https://${OWN.domain}${path}`, fetchedAt: new Date().toISOString(), score, status: 200,
      robots: {
        found: true,
        rules: ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Google-Extended", "Googlebot", "bingbot", "Applebot-Extended", "CCBot"].map(
          (bot) => ({ bot, allowed: bot !== "CCBot", rule: bot === "CCBot" ? "User-agent: ccbot / Disallow: /" : "User-agent: *（該当パスなし）" }),
        ),
        sitemaps: [`https://${OWN.domain}/sitemap.xml`],
      },
      uaChecks: ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "PerplexityBot"].map((bot) => ({
        bot, status: bot.startsWith("Claude") ? 403 : 200, blocked: bot.startsWith("Claude"), note: bot.startsWith("Claude") ? "チャレンジページ/ブロック画面" : "",
      })),
      meta: { title: `${OWN.name} ${path}`, description: "", canonical: `https://${OWN.domain}${path}`, robotsMeta: "", xRobotsTag: "", lang: "ja" },
      rendering: { rawTextLength: 3200, renderedTextLength: 3600, ratio: 0.89 },
      structure: { h1: 1, h2: 6, h3: 8, lists: 5, tables: 1, faqBlocks: 0, paragraphs: 18, avgParagraphChars: 140 },
      schema: { types: ["Organization", "WebSite"] }, freshness: { modified: "2026-10-02" }, facts: { numbersPer1000: 4.2 }, llmsTxt: false,
      issues, rawText: "", ...extra,
    });
    const wafIssue: AuditResult["issues"][number] = {
      key: "waf_blocked", severity: "critical", category: "access",
      title: "AIクローラーのUAでアクセスすると弾かれます（ClaudeBot, Claude-User）",
      detail: "WAF/CDNのボット対策でブロックされている可能性。Cloudflare等の『AIボット』設定や Bot Fight Mode を確認してください。",
    };
    const audits: AuditResult[] = [
      mkAudit("/pricing", 42, [
        wafIssue,
        { key: "js_rendering", severity: "critical", category: "rendering", title: "本文の78%がJavaScript実行後にしか表示されません", detail: "多くのAIクローラーはJSを実行しません。料金表・比較表・FAQなど重要情報はサーバー側で静的HTMLとして出力してください（SSR/SSG）。" },
        { key: "no_faq", severity: "info", category: "structure", title: "FAQ（質問形式の見出し）がない", detail: "AIに実際に投げられる質問文を見出しにし、直後に1〜2文で結論を書くと引用されやすくなります。" },
      ], { rendering: { rawTextLength: 610, renderedTextLength: 2800, ratio: 0.22 }, structure: { h1: 1, h2: 2, h3: 0, lists: 1, tables: 0, faqBlocks: 0, paragraphs: 3, avgParagraphChars: 90 } }),
      mkAudit("/features", 64, [
        wafIssue,
        { key: "no_entity_schema", severity: "info", category: "schema", title: "製品のエンティティ情報がない", detail: "SoftwareApplication を追加し、料金・対応OS・評価を機械可読に。" },
        { key: "long_paragraphs", severity: "info", category: "structure", title: "段落が長い", detail: "平均 340 文字。1段落1論点・結論先出しに。" },
      ], {}),
      mkAudit("/faq", 72, [wafIssue], { structure: { h1: 1, h2: 12, h3: 0, lists: 2, tables: 0, faqBlocks: 13, paragraphs: 24, avgParagraphChars: 95 }, schema: { types: ["FAQPage", "Organization"] } }),
    ];
    const ia = d.prepare("INSERT INTO audits (project_id, url, score, result) VALUES (?, ?, ?, ?)");
    for (const a of audits) ia.run(pid, a.url, a.score, JSON.stringify(a));

    // 手動アクションの例
    const im = d.prepare("INSERT INTO actions (project_id, category, title, detail, priority, status, origin, created_at, done_at) VALUES (?, ?, ?, ?, ?, ?, 'manual', ?, ?)");
    const at = (days: number) => new Date(today.getTime() - days * 86400_000).toISOString().replace("T", " ").slice(0, 19);
    im.run(pid, "own_content", "営業で繰り返し聞かれる質問（給与ソフト連携・36協定）をFAQページ化", "商談記録から頻出質問20件を抽出してFAQに追加。", 80, "done", at(30), at(21));
    im.run(pid, "pr", "導入事例の公開（介護施設A社・飲食チェーンB社）", "医療・介護の質問で競合しか出ないため、業種別事例を公開する。", 75, "doing", at(14), null);
    im.run(pid, "third_party", "SaaSナビの比較記事に掲載依頼", "料金・機能情報を提供し、比較表への掲載を依頼。", 70, "todo", at(7), null);

    d.prepare("INSERT INTO drafts (project_id, kind, title, target, content) VALUES (?, 'faq', ?, ?, ?)").run(
      pid,
      "FAQ: 勤怠管理システムの料金と無料トライアル",
      "勤怠管理システムの料金相場はどれくらい？",
      "## 勤怠管理システムの料金相場はどれくらい？\n\nクラウド型の勤怠管理システムは、**1ユーザーあたり月額200〜500円**が中心価格帯です。ハレ勤怠は1ユーザー月額300円（税抜）、最低利用料は月額3,000円、初期費用は0円です。\n\n## 無料トライアルはありますか？\n\nはい。**30日間**すべての機能を無料で試せます。\n\n## 給与計算ソフトと連携できますか？\n\n主要な給与計算ソフト5種と CSV/API で連携できます。【要確認: 連携先の正式名称】\n\n```json\n{\"@context\":\"https://schema.org\",\"@type\":\"FAQPage\",\"mainEntity\":[...]}\n```",
    );

    generateActions(pid);
    return pid;
  });
}
