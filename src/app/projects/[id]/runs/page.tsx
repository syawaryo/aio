import { db } from "@/lib/db";
import { ENGINE_LABELS, listPrompts, listRuns } from "@/lib/models";
import { ENGINES } from "@/lib/engines";
import { llmAvailable } from "@/lib/llm";
import { cancelRunAction, runChecksAction, startRunAction } from "@/app/actions";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { RunProgress } from "./progress";

const STATUS: Record<string, { kind: "good" | "warning" | "critical" | "neutral"; label: string }> = {
  queued: { kind: "neutral", label: "待機中" }, running: { kind: "warning", label: "実行中" }, done: { kind: "good", label: "完了" },
  failed: { kind: "critical", label: "失敗" }, cancelled: { kind: "neutral", label: "中止" },
};

export default async function RunsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  const runs = listRuns(pid);
  const prompts = listPrompts(pid, true);
  const configured = ENGINES.filter((e) => e.configured());
  const errors = db()
    .prepare("SELECT r.run_id, r.engine, r.error, COUNT(*) n FROM responses r JOIN runs ru ON ru.id = r.run_id WHERE ru.project_id = ? AND r.error IS NOT NULL GROUP BY r.run_id, r.engine, r.error ORDER BY r.run_id DESC LIMIT 20")
    .all(pid) as { run_id: number; engine: string; error: string; n: number }[];
  const checked = db().prepare("SELECT COUNT(*) n FROM response_checks rc JOIN responses r ON r.id = rc.response_id JOIN runs ru ON ru.id = r.run_id WHERE ru.project_id = ?").get(pid) as { n: number };

  return (
    <div className="space-y-5">
      <PageHeader title="計測の実行・履歴" sub="各AIのAPI（Web検索あり）に同じ質問を複数回投げ、回答・検索クエリ・引用元を記録します。定期実行は CLI（npm run monitor）を cron 等に登録してください。" />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="新しい計測を実行">
          <form action={startRunAction} className="space-y-4">
            <input type="hidden" name="projectId" value={pid} />
            <div>
              <div className="label">エンジン</div>
              <div className="grid gap-2 sm:grid-cols-2">
                {ENGINES.map((e) => (
                  <label key={e.id} className="flex items-start gap-2 rounded-lg border p-2.5 text-sm" style={{ borderColor: "var(--border)", opacity: e.configured() ? 1 : 0.5 }}>
                    <input type="checkbox" name="engines" value={e.id} defaultChecked={e.configured()} disabled={!e.configured()} className="mt-1" />
                    <span>
                      <b>{e.label}</b> <span className="faint text-xs">{e.configured() ? e.model() : "APIキー未設定"}</span>
                      <span className="faint block text-xs">{e.capabilities.note}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">1質問あたりの試行回数</label>
                <input name="samples" type="number" min={1} max={10} defaultValue={3} className="input" />
              </div>
              <div className="sm:col-span-2">
                <label className="label">ラベル（任意）</label>
                <input name="label" className="input" placeholder="例: 11月第3週 定点計測" />
              </div>
            </div>
            <p className="muted text-sm">
              有効な質問 {prompts.length}件。コール数 = 質問数 × エンジン数 × 試行回数。1コールあたり概算: {ENGINES.map((e) => `${e.label} $${e.approxCostUsd}`).join(" / ")}（目安。モデル・検索回数で変動）
            </p>
            <SubmitButton disabled={!configured.length || !prompts.length} pending="開始中…">計測を開始</SubmitButton>
          </form>
        </Card>
        <Card title="誤情報・論調チェック" sub="最新計測で自社に言及した回答を、ファクトシートと照合（Claude）">
          <form action={runChecksAction} className="space-y-3">
            <input type="hidden" name="projectId" value={pid} />
            <label className="label">最大件数</label>
            <input name="limit" type="number" defaultValue={60} min={1} max={200} className="input" />
            <SubmitButton disabled={!llmAvailable()} pending="チェック中…">チェックを実行</SubmitButton>
            <p className="faint text-xs">チェック済み {checked.n}件。誤り・古い情報は「改善アクション」に誤情報の訂正として登録されます。</p>
          </form>
        </Card>
      </div>

      <Card title="計測履歴">
        <table className="tbl">
          <thead><tr><th>ラベル</th><th>開始</th><th>エンジン</th><th>試行</th><th>進捗</th><th>状態</th><th /></tr></thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td className="font-medium">{r.label}</td>
                <td className="text-xs tabular-nums">{r.started_at}</td>
                <td className="text-xs">{r.engines.map((e) => ENGINE_LABELS[e]).join(", ")}</td>
                <td className="tabular-nums">{r.samples}</td>
                <td className="min-w-[160px]">
                  {r.status === "running" || r.status === "queued" ? <RunProgress runId={r.id} /> : <span className="text-xs tabular-nums">{r.done}/{r.total}{r.failed ? `（失敗 ${r.failed}）` : ""}</span>}
                </td>
                <td><StatusBadge kind={STATUS[r.status].kind}>{STATUS[r.status].label}</StatusBadge></td>
                <td>
                  {(r.status === "running" || r.status === "queued") && (
                    <form action={cancelRunAction}>
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="runId" value={r.id} />
                      <button className="faint text-xs underline">中止</button>
                    </form>
                  )}
                  {r.status === "done" && <a href={`/api/projects/${pid}/export?run=${r.id}`} className="faint text-xs underline">CSV</a>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {errors.length > 0 && (
        <Card title="エラー" sub="APIキー・モデルID・レート制限を確認してください">
          <table className="tbl">
            <tbody>
              {errors.map((e, i) => (
                <tr key={i}><td className="text-xs">run {e.run_id}</td><td className="text-xs">{ENGINE_LABELS[e.engine as keyof typeof ENGINE_LABELS]}</td><td className="font-mono text-xs">{e.error.slice(0, 200)}</td><td className="text-xs">{e.n}件</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
