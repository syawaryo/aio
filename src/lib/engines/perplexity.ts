import { dedupeSources, postJson, type Engine, type EngineSource } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Perplexity Agent API（/v1/responses 互換）+ web_search ツール。
 * 旧 Sonar /chat/completions は 2026-09-27 で廃止予定とされたため新APIを使う。
 * 旧形式のレスポンス（citations / search_results）もパースできるようにしてある。
 */
export const perplexityEngine: Engine = {
  id: "perplexity",
  label: "Perplexity",
  configured: () => !!process.env.PERPLEXITY_API_KEY,
  model: () => process.env.PERPLEXITY_MODEL || "perplexity/sonar",
  capabilities: { searchQueries: false, retrievedSources: true, note: "search_results を取得（検索クエリは非公開）" },
  approxCostUsd: 0.02,
  async ask(prompt, opts) {
    const model = this.model();
    const res = await postJson(
      "https://api.perplexity.ai/v1/responses",
      { authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}` },
      {
        model,
        input: prompt,
        tools: [{ type: "web_search", user_location: { country: opts.country }, max_results: 10 }],
      },
    );
    return { ...parsePerplexityResponse(res), model: res.model ?? model };
  },
};

export function parsePerplexityResponse(res: any) {
  const sources: EngineSource[] = [];
  const searchQueries: string[] = [];
  let answer = "";

  // 新 Agent API 形式
  for (const item of res.output ?? []) {
    if (item.type === "search_results") {
      for (const r of item.results ?? []) if (r?.url) sources.push({ url: r.url, title: r.title ?? "", cited: false });
      for (const q of item.queries ?? []) if (typeof q === "string") searchQueries.push(q);
    } else if (item.type === "message") {
      for (const c of item.content ?? []) {
        if (c.type === "output_text") {
          answer += c.text ?? "";
          for (const a of c.annotations ?? []) if (a?.url) sources.push({ url: a.url, title: a.title ?? "", cited: true });
        }
      }
    }
  }
  if (!answer && typeof res.output_text === "string") answer = res.output_text;

  // 旧 Sonar 形式
  if (res.choices) {
    answer = res.choices?.[0]?.message?.content ?? answer;
    for (const r of res.search_results ?? []) if (r?.url) sources.push({ url: r.url, title: r.title ?? "", cited: false });
    for (const u of res.citations ?? []) if (typeof u === "string") sources.push({ url: u, title: "", cited: true });
  }

  // 本文中の [1] 形式の参照番号から引用済みを判定
  const refs = new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
  const retrieved = sources.filter((s) => !s.cited);
  if (refs.size && retrieved.length) {
    retrieved.forEach((s, i) => {
      if (refs.has(i + 1)) s.cited = true;
    });
  } else if (!sources.some((s) => s.cited)) {
    // 引用の区別が取れない場合は「取得=引用」とみなす
    sources.forEach((s) => (s.cited = true));
  }
  return { answer, searchQueries, sources: dedupeSources(sources), raw: res };
}
