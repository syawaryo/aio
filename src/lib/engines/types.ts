import type { EngineId } from "../models";

export interface EngineSource {
  url: string;
  title: string;
  /** true = 回答本文で引用された / false = 検索で取得されたが引用されなかった */
  cited: boolean;
}

export interface EngineResult {
  answer: string;
  model: string;
  /** AIが裏で投げた検索クエリ（クエリファンアウト）。取得できないエンジンは空 */
  searchQueries: string[];
  sources: EngineSource[];
  raw: unknown;
}

export interface EngineOptions {
  country: string; // ISO-2, e.g. "JP"
}

export interface Engine {
  id: EngineId;
  label: string;
  /** 設定済み（APIキーあり）か */
  configured(): boolean;
  model(): string;
  /** どこまでの情報が取れるか（UIで説明に使う） */
  capabilities: { searchQueries: boolean; retrievedSources: boolean; note: string };
  /** 1回あたりの概算コスト(USD)。見積り表示用の目安 */
  approxCostUsd: number;
  ask(prompt: string, opts: EngineOptions): Promise<EngineResult>;
}

export function dedupeSources(sources: EngineSource[]): EngineSource[] {
  const map = new Map<string, EngineSource>();
  for (const s of sources) {
    if (!s.url) continue;
    const key = cleanUrl(s.url);
    const prev = map.get(key);
    if (!prev) map.set(key, { ...s, url: key });
    else map.set(key, { ...prev, cited: prev.cited || s.cited, title: prev.title || s.title });
  }
  return [...map.values()];
}

/** utm_* と # を除去して正規化（OpenAIは引用URLに utm_source=openai を付ける） */
export function cleanUrl(raw: string): string {
  try {
    const u = new URL(raw);
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (k.toLowerCase().startsWith("utm_")) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return raw;
  }
}

export async function postJson(url: string, headers: Record<string, string>, body: unknown, timeoutMs = 180_000) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 500)}`);
  return JSON.parse(text);
}
