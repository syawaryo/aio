import type { EngineId } from "../models";

export type BotPurpose = "training" | "search" | "user" | "other";

export const PURPOSE_LABELS: Record<BotPurpose, string> = {
  training: "学習用クロール",
  search: "AI検索インデックス",
  user: "ユーザー質問時の取得",
  other: "その他",
};

export interface BotDef {
  token: string;
  operator: string;
  purpose: BotPurpose;
  engine?: EngineId;
  /** robots.txt で制御できるか（公式に robots.txt を無視しうるものは false） */
  respectsRobots: boolean;
}

// 2026年11月時点の公開情報ベース。順序は長い/具体的なトークンを先に。
export const BOTS: BotDef[] = [
  { token: "OAI-SearchBot", operator: "OpenAI", purpose: "search", engine: "chatgpt", respectsRobots: true },
  { token: "ChatGPT-User", operator: "OpenAI", purpose: "user", engine: "chatgpt", respectsRobots: false },
  { token: "OAI-AdsBot", operator: "OpenAI", purpose: "other", engine: "chatgpt", respectsRobots: true },
  { token: "GPTBot", operator: "OpenAI", purpose: "training", engine: "chatgpt", respectsRobots: true },
  { token: "Claude-SearchBot", operator: "Anthropic", purpose: "search", engine: "claude", respectsRobots: true },
  { token: "Claude-User", operator: "Anthropic", purpose: "user", engine: "claude", respectsRobots: true },
  { token: "ClaudeBot", operator: "Anthropic", purpose: "training", engine: "claude", respectsRobots: true },
  { token: "anthropic-ai", operator: "Anthropic", purpose: "training", engine: "claude", respectsRobots: true },
  { token: "Perplexity-User", operator: "Perplexity", purpose: "user", engine: "perplexity", respectsRobots: false },
  { token: "PerplexityBot", operator: "Perplexity", purpose: "search", engine: "perplexity", respectsRobots: true },
  { token: "Google-Agent", operator: "Google", purpose: "user", engine: "gemini", respectsRobots: false },
  { token: "Google-Extended", operator: "Google", purpose: "training", engine: "gemini", respectsRobots: true },
  { token: "Googlebot", operator: "Google", purpose: "search", engine: "aio", respectsRobots: true },
  { token: "bingbot", operator: "Microsoft", purpose: "search", engine: "chatgpt", respectsRobots: true },
  { token: "DuckAssistBot", operator: "DuckDuckGo", purpose: "user", respectsRobots: true },
  { token: "MistralAI-User", operator: "Mistral", purpose: "user", respectsRobots: true },
  { token: "Amzn-SearchBot", operator: "Amazon", purpose: "search", respectsRobots: true },
  { token: "Amzn-User", operator: "Amazon", purpose: "user", respectsRobots: true },
  { token: "Amazonbot", operator: "Amazon", purpose: "training", respectsRobots: true },
  { token: "Applebot-Extended", operator: "Apple", purpose: "training", respectsRobots: true },
  { token: "Applebot", operator: "Apple", purpose: "search", respectsRobots: true },
  { token: "meta-externalfetcher", operator: "Meta", purpose: "user", respectsRobots: false },
  { token: "meta-externalagent", operator: "Meta", purpose: "training", respectsRobots: true },
  { token: "Bytespider", operator: "ByteDance", purpose: "training", respectsRobots: true },
  { token: "CCBot", operator: "Common Crawl", purpose: "training", respectsRobots: true },
  { token: "xAI-Grok", operator: "xAI", purpose: "user", engine: "grok", respectsRobots: true },
  { token: "GrokBot", operator: "xAI", purpose: "search", engine: "grok", respectsRobots: true },
];

/** robots.txt チェック対象（実在するUA名でクロールされるもの） */
export const ROBOTS_CHECK_TOKENS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User", "Google-Extended", "Googlebot", "bingbot", "Applebot-Extended", "CCBot",
];

export function detectBot(ua: string): BotDef | null {
  const l = ua.toLowerCase();
  for (const b of BOTS) if (l.includes(b.token.toLowerCase())) return b;
  return null;
}

/** AIアシスタントからの人間の流入を判定するリファラー/utm_source */
const AI_REFERRERS: [RegExp, EngineId | "other_ai"][] = [
  [/(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$|^openai$/, "chatgpt"],
  [/(^|\.)perplexity\.ai$/, "perplexity"],
  [/^gemini\.google\.com$|^bard\.google\.com$/, "gemini"],
  [/(^|\.)claude\.ai$/, "claude"],
  [/(^|\.)grok\.com$/, "grok"],
  [/^copilot\.microsoft\.com$|^edgeservices\.bing\.com$/, "other_ai"],
  [/chat\.deepseek\.com|chat\.mistral\.ai|(^|\.)meta\.ai$|(^|\.)you\.com$|duckduckgo\.com\/\?.*ia=chat/, "other_ai"],
];

export function aiEngineFromSource(source: string): EngineId | "other_ai" | null {
  let host = source.trim().toLowerCase();
  try {
    if (/^https?:\/\//.test(host)) host = new URL(host).hostname;
  } catch {
    /* keep */
  }
  host = host.replace(/^www\./, "");
  for (const [re, e] of AI_REFERRERS) if (re.test(host)) return e;
  return null;
}

/** GA4 の source/medium を ai / organic / other に分類 */
export function classifyChannel(source: string, medium: string): { channel: "ai" | "organic" | "other"; engine: string | null } {
  const ai = aiEngineFromSource(source);
  if (ai || medium.toLowerCase() === "ai-assistant") return { channel: "ai", engine: ai ?? "other_ai" };
  if (medium.toLowerCase() === "organic") return { channel: "organic", engine: null };
  return { channel: "other", engine: null };
}
