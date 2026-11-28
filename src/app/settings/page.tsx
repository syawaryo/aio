import { DataTable } from "@/components/data-table";
import { ENGINES } from "@/lib/engines";
import { analysisModel, llmAvailable } from "@/lib/llm";
import { ga4Configured, ga4ServiceEmail } from "@/lib/site/ga4";
import { wpConfigured } from "@/lib/wordpress";
import { BOTS, PURPOSE_LABELS } from "@/lib/site/bots";
import { Card, PageHeader, StatusBadge } from "@/components/ui";

export const dynamic = "force-dynamic";

export default function GlobalSettings() {
  return (
    <div className="space-y-5">
      <PageHeader title="接続設定" sub="APIキーはサーバーの環境変数（.env）で設定します。画面には保存しません。" />
      <Card title="AI検索エンジン（計測対象）">
        <DataTable columns={[{ key: "engine", title: "エンジン" }, { key: "status", title: "状態" }, { key: "model", title: "モデル" }, { key: "info", title: "取得できる情報" }, { key: "env", title: "環境変数" }]} rows={ENGINES.map((e) => ({ key: e.id, cells: {
          engine: e.label,
          status: e.configured() ? <StatusBadge kind="good">接続済み</StatusBadge> : <StatusBadge kind="neutral">未設定</StatusBadge>,
          model: <code>{e.model()}</code>, info: e.capabilities.note,
          env: <code>{{ chatgpt: "OPENAI_API_KEY / OPENAI_MODEL", claude: "ANTHROPIC_API_KEY / CLAUDE_MONITOR_MODEL", gemini: "GEMINI_API_KEY / GEMINI_MODEL", perplexity: "PERPLEXITY_API_KEY / PERPLEXITY_MODEL", grok: "XAI_API_KEY / XAI_MODEL", aio: "" }[e.id]}</code>,
        } }))} />
        <p className="faint mt-3 text-xs">Google AI Overviews / AI Mode は公式APIがないため未対応です（SERP API事業者経由での取得を検討中）。</p>
      </Card>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="分析用AI（Claude）">
          {llmAvailable() ? <StatusBadge kind="good">利用可能</StatusBadge> : <StatusBadge kind="neutral">未設定</StatusBadge>}
          <p className="muted mt-2 text-sm">質問生成・原因診断・誤情報チェック・下書き生成に使用。モデル: <code>{analysisModel()}</code></p>
        </Card>
        <Card title="GA4">
          {ga4Configured() ? <StatusBadge kind="good">設定済み</StatusBadge> : <StatusBadge kind="neutral">未設定</StatusBadge>}
          <p className="muted mt-2 text-sm">{ga4ServiceEmail() ?? "GA4_SERVICE_ACCOUNT_JSON にサービスアカウントJSONを設定"}</p>
        </Card>
        <Card title="WordPress">
          {wpConfigured() ? <StatusBadge kind="good">設定済み</StatusBadge> : <StatusBadge kind="neutral">未設定</StatusBadge>}
          <p className="muted mt-2 text-sm">WP_BASE_URL / WP_USER / WP_APP_PASSWORD（アプリケーションパスワード）</p>
        </Card>
      </div>
      <Card title="判定対象のAIクローラー" sub="アクセスログ解析で使うUA一覧（2026年11月時点の公開情報ベース）">
        <DataTable columns={[{ key: "ua", title: "UA" }, { key: "operator", title: "運営" }, { key: "purpose", title: "目的" }, { key: "robots", title: "robots.txt" }]} rows={BOTS.map((b) => ({ key: b.token, cells: {
          ua: <code>{b.token}</code>, operator: b.operator, purpose: PURPOSE_LABELS[b.purpose], robots: b.respectsRobots ? "従う" : "従わない場合あり",
        } }))} />
      </Card>
    </div>
  );
}
