import { dedupeSources, postJson, type Engine, type EngineSource } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** OpenAI Responses API + web_search ツール。ChatGPT の検索回答に最も近い条件 */
export const openaiEngine: Engine = {
  id: "chatgpt",
  label: "ChatGPT",
  configured: () => !!process.env.OPENAI_API_KEY,
  model: () => process.env.OPENAI_MODEL || "gpt-6-sol",
  capabilities: { searchQueries: true, retrievedSources: true, note: "web_search_call のクエリ・取得ソース・url_citation を取得" },
  approxCostUsd: 0.04,
  async ask(prompt, opts) {
    const model = this.model();
    const body = {
      model,
      input: prompt,
      tools: [{ type: "web_search", user_location: { type: "approximate", country: opts.country } }],
      include: ["web_search_call.action.sources"],
    };
    const res = await postJson(
      "https://api.openai.com/v1/responses",
      { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      body,
    );
    return { ...parseOpenAIResponse(res), model: res.model ?? model };
  },
};

/** OpenAI Responses 互換（xAI も同形式）の出力をパースする */
export function parseOpenAIResponse(res: any) {
  const searchQueries: string[] = [];
  const sources: EngineSource[] = [];
  let answer = "";
  for (const item of res.output ?? []) {
    if (item.type === "web_search_call" || item.type === "x_search_call") {
      const a = item.action ?? {};
      if (typeof a.query === "string") searchQueries.push(a.query);
      for (const q of a.queries ?? []) if (typeof q === "string") searchQueries.push(q);
      for (const s of a.sources ?? []) if (s?.url) sources.push({ url: s.url, title: s.title ?? "", cited: false });
    } else if (item.type === "message") {
      for (const c of item.content ?? []) {
        if (c.type === "output_text") {
          answer += c.text ?? "";
          for (const ann of c.annotations ?? []) {
            if (ann.type === "url_citation" && ann.url) sources.push({ url: ann.url, title: ann.title ?? "", cited: true });
          }
        }
      }
    }
  }
  // xAI は top-level citations を返す場合がある
  for (const c of res.citations ?? []) {
    const url = typeof c === "string" ? c : c?.url;
    if (url) sources.push({ url, title: typeof c === "string" ? "" : (c.title ?? ""), cited: true });
  }
  if (!answer && typeof res.output_text === "string") answer = res.output_text;
  return { answer, searchQueries: [...new Set(searchQueries)], sources: dedupeSources(sources), raw: res };
}
