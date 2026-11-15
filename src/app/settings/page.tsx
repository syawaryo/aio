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
        <table className="tbl">
          <thead><tr><th>エンジン</th><th>状態</th><th>モデル</th><th>取得できる情報</th><th>環境変数</th></tr></thead>
          <tbody>
            {ENGINES.map((e) => (
              <tr key={e.id}>
                <td className="font-medium">{e.label}</td>
                <td>{e.configured() ? <StatusBadge kind="good">接続済み</StatusBadge> : <StatusBadge kind="neutral">未設定</StatusBadge>}</td>
                <td className="font-mono text-xs">{e.model()}</td>
                <td className="text-xs">{e.capabilities.note}</td>
                <td className="font-mono text-xs">{{ chatgpt: "OPENAI_API_KEY / OPENAI_MODEL", claude: "ANTHROPIC_API_KEY / CLAUDE_MONITOR_MODEL", gemini: "GEMINI_API_KEY / GEMINI_MODEL", perplexity: "PERPLEXITY_API_KEY / PERPLEXITY_MODEL", grok: "XAI_API_KEY / XAI_MODEL", aio: "" }[e.id]}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
        <table className="tbl">
          <thead><tr><th>UA</th><th>運営</th><th>目的</th><th>robots.txt</th></tr></thead>
          <tbody>
            {BOTS.map((b) => (
              <tr key={b.token}><td className="font-mono text-xs">{b.token}</td><td className="text-xs">{b.operator}</td><td className="text-xs">{PURPOSE_LABELS[b.purpose]}</td><td className="text-xs">{b.respectsRobots ? "従う" : "従わない場合あり"}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
