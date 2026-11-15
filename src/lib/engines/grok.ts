import { postJson, type Engine } from "./types";
import { parseOpenAIResponse } from "./openai";

/** xAI Grok（Responses互換API + web_search / x_search ツール）。X(旧Twitter)の投稿も情報源になる */
export const grokEngine: Engine = {
  id: "grok",
  label: "Grok",
  configured: () => !!process.env.XAI_API_KEY,
  model: () => process.env.XAI_MODEL || "grok-4.7",
  capabilities: { searchQueries: true, retrievedSources: true, note: "web_search / x_search の呼び出しと citations を取得" },
  approxCostUsd: 0.05,
  async ask(prompt, _opts) {
    const model = this.model();
    const res = await postJson(
      "https://api.x.ai/v1/responses",
      { authorization: `Bearer ${process.env.XAI_API_KEY}` },
      { model, input: [{ role: "user", content: prompt }], tools: [{ type: "web_search" }, { type: "x_search" }] },
    );
    return { ...parseOpenAIResponse(res), model: res.model ?? model };
  },
};
