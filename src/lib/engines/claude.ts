import Anthropic from "@anthropic-ai/sdk";
import { dedupeSources, type Engine, type EngineSource } from "./types";

let _client: Anthropic | null = null;
export function anthropic(): Anthropic {
  if (!_client) _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  return _client;
}

const MAX_CONTINUATIONS = 4;

/** Claude.ai に近い状態（Web検索あり）で質問し、検索クエリ・取得URL・引用URLを回収する */
export const claudeEngine: Engine = {
  id: "claude",
  label: "Claude",
  configured: () => !!process.env.ANTHROPIC_API_KEY,
  model: () => process.env.CLAUDE_MONITOR_MODEL || "claude-opus-5-5",
  capabilities: { searchQueries: true, retrievedSources: true, note: "Web検索ツールのクエリ・取得結果・引用をすべて取得" },
  approxCostUsd: 0.06,
  async ask(prompt, opts) {
    const model = this.model();
    const messages: Anthropic.Beta.Messages.BetaMessageParam[] = [{ role: "user", content: prompt }];
    const searchQueries: string[] = [];
    const sources: EngineSource[] = [];
    let answer = "";
    const raws: unknown[] = [];

    for (let i = 0; i <= MAX_CONTINUATIONS; i++) {
      const res = await anthropic().beta.messages.create({
        model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        tools: [
          {
            type: "web_search_20260209",
            name: "web_search",
            max_uses: 8,
            user_location: { type: "approximate", country: opts.country },
          },
        ],
        messages,
      });
      raws.push(res);
      if (res.stop_reason === "refusal") throw new Error("Claude declined to answer (refusal)");

      for (const block of res.content) {
        if (block.type === "server_tool_use" && block.name === "web_search") {
          const q = (block.input as { query?: unknown }).query;
          if (typeof q === "string") searchQueries.push(q);
        } else if (block.type === "web_search_tool_result") {
          if (Array.isArray(block.content)) {
            for (const r of block.content) sources.push({ url: r.url, title: r.title, cited: false });
          }
        } else if (block.type === "text") {
          answer += block.text;
          for (const c of block.citations ?? []) {
            if (c.type === "web_search_result_location") sources.push({ url: c.url, title: c.title ?? "", cited: true });
          }
        }
      }
      if (res.stop_reason !== "pause_turn") break;
      messages.push({ role: "assistant", content: res.content });
    }

    return { answer, model, searchQueries, sources: dedupeSources(sources), raw: raws };
  },
};
