import { dedupeSources, postJson, type Engine, type EngineSource } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Gemini API + Google検索グラウンディング。
 * groundingChunks の URI は vertexaisearch のリダイレクトURLなので、実URLに解決する。
 */
export const geminiEngine: Engine = {
  id: "gemini",
  label: "Gemini",
  configured: () => !!process.env.GEMINI_API_KEY,
  model: () => process.env.GEMINI_MODEL || "gemini-flash-latest",
  capabilities: { searchQueries: true, retrievedSources: true, note: "webSearchQueries と groundingChunks を取得（Google検索インデックス由来）" },
  approxCostUsd: 0.04,
  async ask(prompt, _opts) {
    const model = this.model();
    const res = await postJson(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      { "x-goog-api-key": process.env.GEMINI_API_KEY! },
      {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        tools: [{ google_search: {} }],
      },
    );
    const parsed = parseGeminiResponse(res);
    parsed.sources = await resolveRedirects(parsed.sources);
    return { ...parsed, model };
  },
};

export function parseGeminiResponse(res: any) {
  const cand = res.candidates?.[0] ?? {};
  const answer = (cand.content?.parts ?? []).map((p: any) => p.text ?? "").join("");
  const gm = cand.groundingMetadata ?? {};
  const chunks: any[] = gm.groundingChunks ?? [];
  const citedIdx = new Set<number>();
  for (const s of gm.groundingSupports ?? []) for (const i of s.groundingChunkIndices ?? []) citedIdx.add(i);
  const sources: EngineSource[] = chunks
    .map((c, i) => ({
      url: c.web?.uri ?? "",
      // title はドメイン名が入ることが多い
      title: c.web?.title ?? "",
      cited: citedIdx.size === 0 ? true : citedIdx.has(i),
    }))
    .filter((s) => s.url);
  return { answer, searchQueries: (gm.webSearchQueries ?? []) as string[], sources, raw: res };
}

async function resolveRedirects(sources: EngineSource[]): Promise<EngineSource[]> {
  const out = await Promise.all(
    sources.map(async (s) => {
      if (!/grounding-api-redirect|vertexaisearch\.cloud\.google\.com/.test(s.url)) return s;
      try {
        const r = await fetch(s.url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10_000) });
        const loc = r.headers.get("location");
        if (loc) return { ...s, url: loc };
      } catch {
        /* fallthrough */
      }
      // 解決できない場合はタイトル（ドメイン）から擬似URLを作る
      return s.title && /\./.test(s.title) ? { ...s, url: `https://${s.title}/` } : s;
    }),
  );
  return dedupeSources(out);
}
