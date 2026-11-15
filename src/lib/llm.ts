import { z } from "zod/v4";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { anthropic } from "./engines/claude";

/**
 * 分析用の Claude 呼び出し（質問生成・原因診断・誤情報チェック・下書き生成）。
 * 計測対象としての Claude（engines/claude.ts）とは別用途。
 */
export function analysisModel() {
  return process.env.CLAUDE_ANALYSIS_MODEL || "claude-opus-5-5";
}

export function llmAvailable() {
  return !!process.env.ANTHROPIC_API_KEY;
}

type Effort = "low" | "medium" | "high";

async function structured<T extends z.ZodType>(schema: T, system: string, user: string, effort: Effort): Promise<z.infer<T>> {
  const res = await anthropic().beta.messages.parse({
    model: analysisModel(),
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort, format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: "user", content: user }],
  });
  if (res.stop_reason === "refusal") throw new Error("分析モデルが応答を拒否しました");
  if (!res.parsed_output) throw new Error("分析結果のパースに失敗しました");
  return res.parsed_output as z.infer<T>;
}

async function text(system: string, user: string, effort: Effort): Promise<string> {
  const stream = anthropic().beta.messages.stream({
    model: analysisModel(),
    max_tokens: 32000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort },
    system,
    messages: [{ role: "user", content: user }],
  });
  const res = await stream.finalMessage();
  if (res.stop_reason === "refusal") throw new Error("分析モデルが応答を拒否しました");
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

const SYSTEM_BASE =
  "あなたはAI検索最適化（AIO/GEO/LLMO）の専門アナリストです。日本市場のBtoB/BtoCマーケティングとSEOに精通しています。" +
  "推測と事実を区別し、与えられたデータにない数字や事実を作らないでください。出力は日本語。";

// ---------- 1. 質問（プロンプト）パターン生成 ----------

export const GeneratedPrompts = z.object({
  prompts: z.array(
    z.object({
      text: z.string().describe("ユーザーがAIに実際に打ち込みそうな自然な日本語の質問文"),
      intent: z.enum(["recommend", "compare", "price", "review", "howto", "brand", "alternative", "other"]),
      topic: z.string().describe("どのトピックに属するか"),
      keyword: z.string().describe("この質問に対応する従来の検索キーワード（ボリューム調査用）"),
    }),
  ),
});

export async function generatePrompts(input: {
  brand: string;
  category: string;
  description: string;
  competitors: string[];
  topics: string[];
  count: number;
}) {
  return structured(
    GeneratedPrompts,
    SYSTEM_BASE,
    `次のブランドについて、見込み顧客がChatGPT・Gemini・Claude・Perplexity等に投げそうな質問を${input.count}個作ってください。

ブランド: ${input.brand}
カテゴリ: ${input.category}
概要: ${input.description || "（未入力）"}
競合: ${input.competitors.join("、") || "（未入力）"}
トピック: ${input.topics.join("、") || "（カテゴリ全般）"}

要件:
- 意図（intent）をバランスよく混ぜる: おすすめ・比較・料金・評判・やり方・代替・指名。
- 大半はブランド名を含まない「非指名」の質問にする（AIが自社を想起するかを測るため）。指名・競合名入りは2割まで。
- 検索キーワードではなく、会話調・条件付きの自然文にする（例:「従業員30人の会社で使える〇〇のおすすめは？」）。
- 各質問に、対応する従来の検索キーワード（2〜4語）を付ける。`,
    "medium",
  );
}

// ---------- 2. 「出ない理由」診断 ----------

export const Diagnosis = z.object({
  summary: z.string().describe("3文以内の要約"),
  reasons: z.array(
    z.object({
      title: z.string(),
      detail: z.string(),
      evidence: z.string().describe("根拠にしたデータ（回答の抜粋・引用元ドメイン・検索クエリなど）"),
      confidence: z.enum(["high", "medium", "low"]),
    }),
  ),
  actions: z.array(
    z.object({
      category: z.enum(["technical", "own_content", "third_party", "misinformation", "new_page", "pr", "other"]),
      title: z.string(),
      detail: z.string(),
      priority: z.number().int().min(1).max(100),
    }),
  ),
});

export async function diagnosePrompt(evidence: string) {
  return structured(
    Diagnosis,
    SYSTEM_BASE +
      "AI検索の回答は (1)学習データ由来の知識 と (2)検索（クエリファンアウト→検索インデックス→ページ抽出→要約・引用）で作られる。" +
      "Google系はGoogleインデックス、ChatGPT/CopilotはBing系インデックス、Grokは X の投稿も参照する。" +
      "この前提で、自社が出ない/弱い理由を、AIが投げた検索クエリ・取得された/引用されたURL・競合の出方から推定する。",
    `以下は1つの質問に対する各AIの回答データです。自社が言及されない・順位が低い理由と、具体的な打ち手を出してください。
打ち手は「技術修正」「自社ページ改善」「新規ページ作成」「第三者メディアへの掲載・修正依頼」「誤情報の訂正」に分類し、
誰が何をすればよいか分かる粒度で書くこと。

${evidence}`,
    "high",
  );
}

// ---------- 3. 誤情報・論調チェック ----------

export const ResponseCheck = z.object({
  sentiment: z.number().min(-1).max(1).describe("自社への論調 -1(否定)〜1(肯定)。言及なしは0"),
  sentiment_reason: z.string(),
  claims: z.array(
    z.object({
      claim: z.string().describe("回答中の自社に関する主張"),
      verdict: z.enum(["correct", "incorrect", "outdated", "unverifiable"]),
      correction: z.string().describe("正しい情報（ファクトシートに基づく）。該当しなければ空文字"),
    }),
  ),
});

export async function checkResponse(input: { brand: string; facts: string; question: string; answer: string }) {
  return structured(
    ResponseCheck,
    SYSTEM_BASE,
    `AIの回答に含まれる「${input.brand}」に関する記述を、ファクトシートと照合してください。
ファクトシートに記載がない主張は unverifiable にすること（推測で正誤を決めない）。

# ファクトシート
${input.facts || "（未登録）"}

# 質問
${input.question}

# AIの回答
${input.answer.slice(0, 12000)}`,
    "low",
  );
}

// ---------- 4. コンテンツ下書き生成 ----------

export async function generateDraft(kind: "faq" | "article" | "rewrite", context: string) {
  const instructions: Record<typeof kind, string> = {
    faq: `FAQページの下書きを Markdown で作成してください。
- 質問はAIに実際に投げられている質問文に寄せる。回答は冒頭1〜2文で結論を言い切る（AIが抜き出しやすい形）。
- 数値・条件・対象者など事実を具体的に。ファクトシートにない事実は【要確認: 〇〇】と書いて空けておく。
- 最後に FAQPage 構造化データ（JSON-LD）を付ける。`,
    article: `比較・解説記事の下書きを Markdown で作成してください。
- H2/H3 で論点を区切り、各セクション冒頭に結論文を置く。比較表を入れる。
- 競合を貶める表現は避け、選び方の基準と自社が向くケース・向かないケースを公平に書く。
- ファクトシートにない事実は【要確認: 〇〇】とし、作らない。
- 想定する検索クエリ（AIが裏で投げているクエリ）を自然に含める。`,
    rewrite: `既存ページの改善案を Markdown で作成してください。
- 「現状の問題」→「改善後の見出し構成案」→「追加すべき段落の文案」→「追加すべき構造化データ」の順。
- AIに引用されやすい構造（結論先出し、1段落1論点、数値と固有名詞、FAQブロック、表、更新日の明記）を意識する。
- ファクトシートにない事実は【要確認: 〇〇】とする。`,
  };
  return text(SYSTEM_BASE, `${instructions[kind]}\n\n# 材料\n${context}`, "medium");
}

// ---------- 5. ページ単位のAI引用されやすさ改善提案 ----------

export const PageAdvice = z.object({
  summary: z.string(),
  items: z.array(
    z.object({
      area: z.enum(["structure", "faq", "facts", "freshness", "schema", "rendering", "entity", "other"]),
      problem: z.string(),
      suggestion: z.string(),
      example: z.string().describe("書き換え例や追加する文の例。なければ空文字"),
    }),
  ),
});

export async function advisePage(input: { url: string; pageText: string; auditSummary: string; targetQuestions: string[] }) {
  return structured(
    PageAdvice,
    SYSTEM_BASE,
    `このページをAI検索で引用されやすくするための改善提案をしてください。
対象URL: ${input.url}
狙いたい質問: ${input.targetQuestions.join(" / ") || "（未指定）"}
技術チェック結果: ${input.auditSummary}

# ページ本文（AIクローラーが取得できるHTMLから抽出したテキスト）
${input.pageText.slice(0, 15000)}`,
    "medium",
  );
}
