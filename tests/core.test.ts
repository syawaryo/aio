import { test } from "node:test";
import assert from "node:assert/strict";
import { detectMentions, classifyDomain, domainOf } from "../src/lib/analysis/extract";
import { wilson } from "../src/lib/analysis/metrics";
import { parseOpenAIResponse } from "../src/lib/engines/openai";
import { parseGeminiResponse } from "../src/lib/engines/gemini";
import { parsePerplexityResponse } from "../src/lib/engines/perplexity";
import { cleanUrl, dedupeSources } from "../src/lib/engines/types";
import { parseRobots, robotsAllows } from "../src/lib/site/audit";
import { parseLine } from "../src/lib/site/logs";
import { aiEngineFromSource, classifyChannel, detectBot } from "../src/lib/site/bots";
import { parseTrafficCsv } from "../src/lib/site/ga4";
import type { Entity } from "../src/lib/models";

const entities: Entity[] = [
  { type: "own", id: 1, name: "ハレ勤怠", aliases: ["ハレ勤怠", "Hare"], domains: ["hare.example"] },
  { type: "competitor", id: 2, name: "Box", aliases: ["Box"], domains: ["box.example"] },
  { type: "competitor", id: 3, name: "ソラタイム", aliases: ["ソラタイム", "SoraTime"], domains: ["sora.example"] },
];

test("言及検出: 順位・全角半角・英字の単語境界", () => {
  const m = detectMentions("おすすめは ＳｏｒａＴｉｍｅ、次に ハレ勤怠 です。Dropbox は対象外。", entities);
  assert.deepEqual(m.map((x) => [x.entity.name, x.rank]), [["ソラタイム", 1], ["ハレ勤怠", 2]]);
});

test("ドメイン分類: 自社/競合/既知メディア/公的機関/上書き", () => {
  assert.equal(classifyDomain("blog.hare.example", entities, new Map()).type, "own");
  assert.equal(classifyDomain("sora.example", entities, new Map()).entityId, 3);
  assert.equal(classifyDomain("itreview.jp", entities, new Map()).type, "review");
  assert.equal(classifyDomain("www.mhlw.go.jp", entities, new Map()).type, "gov");
  assert.equal(classifyDomain("ja.wikipedia.org", entities, new Map()).type, "wikipedia");
  assert.equal(classifyDomain("foo.example", entities, new Map([["foo.example", "media"]])).type, "media");
  assert.equal(domainOf("https://www.Example.com/a"), "example.com");
});

test("Wilson区間", () => {
  const [lo, hi] = wilson(5, 10);
  assert.ok(lo > 0.2 && lo < 0.3 && hi > 0.7 && hi < 0.8);
  assert.deepEqual(wilson(0, 0), [0, 0]);
});

test("URL正規化: utm_* 除去・重複統合で cited を保持", () => {
  assert.equal(cleanUrl("https://a.com/x?utm_source=openai&b=1#h"), "https://a.com/x?b=1");
  const d = dedupeSources([
    { url: "https://a.com/x?utm_source=openai", title: "", cited: false },
    { url: "https://a.com/x", title: "A", cited: true },
  ]);
  assert.equal(d.length, 1);
  assert.equal(d[0].cited, true);
  assert.equal(d[0].title, "A");
});

test("OpenAI Responses パース", () => {
  const r = parseOpenAIResponse({
    output: [
      { type: "web_search_call", action: { type: "search", query: "q1", queries: ["q1", "q2"], sources: [{ type: "url", url: "https://s.com/1" }] } },
      { type: "message", content: [{ type: "output_text", text: "答え", annotations: [{ type: "url_citation", url: "https://c.com/2?utm_source=openai", title: "C" }] }] },
    ],
  });
  assert.equal(r.answer, "答え");
  assert.deepEqual(r.searchQueries, ["q1", "q2"]);
  assert.deepEqual(r.sources.map((s) => [s.url, s.cited]), [["https://s.com/1", false], ["https://c.com/2", true]]);
});

test("Gemini grounding パース（supports に含まれないチャンクは取得のみ）", () => {
  const r = parseGeminiResponse({
    candidates: [{
      content: { parts: [{ text: "回答" }] },
      groundingMetadata: {
        webSearchQueries: ["勤怠 おすすめ"],
        groundingChunks: [{ web: { uri: "https://x/1", title: "a.com" } }, { web: { uri: "https://x/2", title: "b.com" } }],
        groundingSupports: [{ groundingChunkIndices: [1] }],
      },
    }],
  });
  assert.equal(r.answer, "回答");
  assert.deepEqual(r.sources.map((s) => s.cited), [false, true]);
});

test("Perplexity パース（新Agent API / 旧Sonar）", () => {
  const n = parsePerplexityResponse({
    output: [
      { type: "search_results", results: [{ url: "https://a.com", title: "A" }, { url: "https://b.com", title: "B" }] },
      { type: "message", content: [{ type: "output_text", text: "Aがよい[1]" }] },
    ],
  });
  assert.deepEqual(n.sources.map((s) => [s.url, s.cited]), [["https://a.com/", true], ["https://b.com/", false]]);
  const o = parsePerplexityResponse({ choices: [{ message: { content: "x" } }], citations: ["https://c.com/"], search_results: [{ url: "https://c.com/", title: "C" }] });
  assert.equal(o.answer, "x");
  assert.equal(o.sources[0].cited, true);
});

test("robots.txt: 最も具体的なグループと最長一致", () => {
  const r = parseRobots(`User-agent: *\nDisallow: /private\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\nAllow: /blog/\n\nUser-agent: OAI-SearchBot\nAllow: /\n`);
  assert.equal(robotsAllows(r, "GPTBot", "/pricing").allowed, false);
  assert.equal(robotsAllows(r, "GPTBot", "/blog/a").allowed, true);
  assert.equal(robotsAllows(r, "OAI-SearchBot", "/pricing").allowed, true);
  assert.equal(robotsAllows(r, "PerplexityBot", "/private/x").allowed, false);
  assert.equal(robotsAllows(r, "PerplexityBot", "/pricing").allowed, true);
  // "Claude-SearchBot" は "ClaudeBot" グループに該当しない
  assert.equal(robotsAllows(r, "Claude-SearchBot", "/pricing").allowed, true);
});

test("アクセスログ: combined / JSON Lines", () => {
  const a = parseLine(`1.2.3.4 - - [10/Nov/2026:13:55:36 +0900] "GET /pricing?x=1 HTTP/1.1" 200 512 "https://chatgpt.com/" "Mozilla/5.0"`);
  assert.deepEqual(a, { date: "2026-11-10", path: "/pricing?x=1", status: 200, referrer: "https://chatgpt.com/", ua: "Mozilla/5.0" });
  const b = parseLine(JSON.stringify({ EdgeStartTimestamp: 1794000000000, ClientRequestURI: "/faq", EdgeResponseStatus: 403, ClientRequestUserAgent: "Mozilla/5.0; ClaudeBot/1.0" }));
  assert.equal(b?.status, 403);
  assert.equal(detectBot(b!.ua)?.token, "ClaudeBot");
  assert.equal(detectBot("Mozilla/5.0 (compatible; OAI-SearchBot/1.3)")?.purpose, "search");
  assert.equal(detectBot("Mozilla/5.0 ChatGPT-User/1.0")?.purpose, "user");
});

test("流入元の分類", () => {
  assert.equal(aiEngineFromSource("https://www.perplexity.ai/search"), "perplexity");
  assert.equal(aiEngineFromSource("chatgpt.com"), "chatgpt");
  assert.equal(aiEngineFromSource("google"), null);
  assert.deepEqual(classifyChannel("google", "organic"), { channel: "organic", engine: null });
  assert.deepEqual(classifyChannel("(direct)", "ai-assistant"), { channel: "ai", engine: "other_ai" });
});

test("流入CSV（GA4探索の日本語ヘッダー）", () => {
  const rows = parseTrafficCsv(`日付,セッションの参照元,セッションのメディア,ランディング ページ,セッション,キーイベント\n20261101,chatgpt.com,referral,/pricing,12,1`);
  assert.deepEqual(rows[0], { date: "2026-11-01", source: "chatgpt.com", medium: "referral", landing_page: "/pricing", sessions: 12, conversions: 1 });
});
