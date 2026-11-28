import { PageCheckbox } from "@/components/mantine-page-parts";
import { db } from "@/lib/db";
import { ENGINE_LABELS, listPrompts, listRuns } from "@/lib/models";
import { ENGINES } from "@/lib/engines";
import { llmAvailable } from "@/lib/llm";
import { cancelRunAction, runChecksAction, startRunAction } from "@/app/actions";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import { RunProgress } from "./progress";
import { DataTable } from "@/components/data-table";
import { Button, TextInput } from "@mantine/core";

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
                  <PageCheckbox key={e.id} name="engines" value={e.id} defaultChecked={e.configured()} disabled={!e.configured()}>
                    <span>
                      <b>{e.label}</b> <span className="faint text-sm">{e.configured() ? e.model() : "APIキー未設定"}</span>
                      <span className="faint fullWidth text-sm">{e.capabilities.note}</span>
                    </span>
                  </PageCheckbox>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">1質問あたりの試行回数</label>
                <TextInput name="samples" aria-label="1質問あたりの試行回数" type="number" min={1} max={10} defaultValue={3} />
              </div>
              <div className="sm:col-span-2">
                <label className="label">ラベル（任意）</label>
                <TextInput name="label" aria-label="ラベル（任意）" placeholder="例: 11月第3週 定点計測" />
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
            <TextInput name="limit" aria-label="最大件数" type="number" defaultValue={60} min={1} max={200} />
            <SubmitButton disabled={!llmAvailable()} pending="チェック中…">チェックを実行</SubmitButton>
            <p className="faint text-sm">チェック済み {checked.n}件。誤り・古い情報は「改善アクション」に誤情報の訂正として登録されます。</p>
          </form>
        </Card>
      </div>

      <Card title="計測履歴">
        <DataTable columns={[
          { key: "label", title: "ラベル" }, { key: "start", title: "開始" }, { key: "engines", title: "エンジン" },
          { key: "samples", title: "試行" }, { key: "progress", title: "進捗", width: 180 }, { key: "status", title: "状態" }, { key: "actions", title: "操作" },
        ]} rows={runs.map((r) => ({ key: r.id, cells: {
          label: r.label, start: r.started_at, engines: r.engines.map((e) => ENGINE_LABELS[e]).join(", "), samples: r.samples,
          progress: r.status === "running" || r.status === "queued" ? <RunProgress runId={r.id} /> : `${r.done}/${r.total}${r.failed ? `（失敗 ${r.failed}）` : ""}`,
          status: <StatusBadge kind={STATUS[r.status].kind}>{STATUS[r.status].label}</StatusBadge>,
          actions: <>
                  {(r.status === "running" || r.status === "queued") && (
                    <form action={cancelRunAction}>
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="runId" value={r.id} />
                      <Button variant="light" type="submit" color="red">中止</Button>
                    </form>
                  )}
                  {r.status === "done" && <Button variant="default" component="a" href={`/api/projects/${pid}/export?run=${r.id}`}>CSV</Button>}
          </>,
        } }))} />
      </Card>

      {errors.length > 0 && (
        <Card title="エラー" sub="APIキー・モデルID・レート制限を確認してください">
          <DataTable columns={[{ key: "run", title: "計測ID" }, { key: "engine", title: "エンジン" }, { key: "red", title: "エラー", width: 480 }, { key: "count", title: "件数" }]}
            rows={errors.map((e, i) => ({ key: i, cells: { run: e.run_id, engine: ENGINE_LABELS[e.engine as keyof typeof ENGINE_LABELS], error: <code className="break-all">{e.error.slice(0, 200)}</code>, count: e.n } }))} />
        </Card>
      )}
    </div>
  );
}
