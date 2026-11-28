import { ActionEvidence } from "@/components/action-evidence";
import { Button, TextInput, Badge, Paper } from "@mantine/core";
import { Textarea } from "@mantine/core";
import { db, j } from "@/lib/db";
import { doneRuns } from "@/lib/models";
import { entityStats, loadDataset } from "@/lib/analysis/metrics";
import { ACTION_CATEGORIES, ACTION_STATUS } from "@/lib/actions";
import { addManualActionAction, regenerateActionsAction, updateActionStatusAction } from "@/app/actions";
import { Card, PageHeader, pct } from "@/components/ui";

interface ActionRow {
  id: number; category: string; title: string; detail: string; priority: number; status: string; origin: string;
  evidence: string; created_at: string; done_at: string | null;
}

const ORIGIN: Record<string, string> = { auto: "自動検出", ai: "AI診断", manual: "手動" };

export default async function ActionsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string; category?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const status = sp.status && (sp.status === "open" || sp.status === "all" || Object.hasOwn(ACTION_STATUS, sp.status)) ? sp.status : "open";
  const category = sp.category && Object.hasOwn(ACTION_CATEGORIES, sp.category) ? sp.category : "";
  const all = db().prepare("SELECT * FROM actions WHERE project_id = ? ORDER BY priority DESC, id DESC").all(pid) as ActionRow[];
  let rows = all.filter((a) => (status === "open" ? a.status === "todo" || a.status === "doing" : status === "all" ? true : a.status === status));
  if (category) rows = rows.filter((a) => a.category === category);
  const runs = doneRuns(pid);
  const base = `/projects/${pid}/actions`;

  // 実施前後の観測値: 完了前の直近計測 vs 最新計測（因果効果ではない）
  const effect = (a: ActionRow) => {
    if (a.status !== "done" || !a.done_at || runs.length < 2) return null;
    const before = [...runs].reverse().find((r) => r.started_at <= a.done_at!);
    const after = runs[runs.length - 1];
    if (!before || before.id === after.id) return null;
    const ev = j<{ promptId?: number }>(a.evidence, {});
    const ds = loadDataset(pid, [before.id, after.id]);
    const f = (runId: number) => (r: { run_id: number; prompt_id: number }) => r.run_id === runId && (!ev.promptId || r.prompt_id === ev.promptId);
    const beforeOwn = entityStats(ds, f(before.id)).find((s) => s.type === "own");
    const afterOwn = entityStats(ds, f(after.id)).find((s) => s.type === "own");
    if (!beforeOwn?.n || !afterOwn?.n) return null;
    return { b: beforeOwn.rate, af: afterOwn.rate, scope: ev.promptId ? "対象質問" : "全体" };
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="改善アクション"
        sub="根拠を確認して改善を実施し、再計測で変化を確認します。実施前後の差には、他の施策やモデル更新の影響も含まれます。"
        right={
          <form action={regenerateActionsAction}>
            <input type="hidden" name="projectId" value={pid} />
            <Button variant="filled" type="submit">最新データから再検出</Button>
          </form>
        }
      />
      <Card>
        <form action={base} method="get" className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_auto]">
          <label className="min-w-0"><span className="label">対応状況</span>
            <select name="status" defaultValue={status} className="input">
              <option value="open">未完了（未着手・対応中）</option>
              {Object.entries(ACTION_STATUS).map(([k, v]) => <option key={k} value={k}>{v}（{all.filter((a) => a.status === k).length}）</option>)}
              <option value="all">すべて（{all.length}）</option>
            </select>
          </label>
          <label className="min-w-0"><span className="label">改善カテゴリ</span>
            <select name="category" defaultValue={category} className="input">
              <option value="">全カテゴリ</option>
              {Object.entries(ACTION_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-3"><Button variant="filled" type="submit">条件を適用</Button>
            {(category || status !== "all") && <Button variant="default" component="a" href={`${base}?status=all`}>すべて表示</Button>}
          </div>
        </form>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2"><Badge>{rows.length}件</Badge><span className="faint text-sm">全 {all.length}件 · 優先度が高い順</span></div>
        <Button variant="default" component="a" href="#manual-action">アクションを追加</Button>
      </div>

      <div className="space-y-3">
        {rows.map((a) => {
          const ev = j<Record<string, unknown> & { promptId?: number; runId?: number; engine?: string }>(a.evidence, {});
          const eff = effect(a);
          return (
            <Paper withBorder p="md" key={a.id} id={`action-${a.id}`} className="scroll-mt-24">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <Badge>{ACTION_CATEGORIES[a.category] ?? a.category}</Badge>
                    <Badge color="gray">{ORIGIN[a.origin] ?? a.origin}</Badge>
                    <Badge color={a.status === "done" ? "green" : a.status === "doing" ? "yellow" : "gray"}>{ACTION_STATUS[a.status] ?? a.status}</Badge>
                    <span className="faint text-sm tabular-nums">優先度 {a.priority}</span>
                  </div>
                  <h2 className="break-words font-semibold">{a.title}</h2>
                  <div className="muted mt-2 whitespace-pre-wrap break-words text-sm">{a.detail}</div>
                  {ev.promptId && <div className="mt-3"><Button variant="default" size="xs" component="a" href={`/projects/${pid}/prompts/${ev.promptId}?${new URLSearchParams({ ...(ev.runId ? { run: String(ev.runId) } : {}), ...(ev.engine && ev.engine !== "all" ? { engine: ev.engine } : {}) })}`}>根拠の質問・回答を見る</Button></div>}
                  <ActionEvidence projectId={pid} evidence={ev} title={a.title} />
                  {eff && (
                    <div className="mt-2 text-sm">
                      実施前後の変化（{eff.scope}の自社言及率）: {pct(eff.b)} → <b>{pct(eff.af)}</b>{" "}
                      <span style={{ color: eff.af > eff.b ? "var(--good)" : eff.af < eff.b ? "var(--critical)" : "var(--text-3)" }}>{eff.af > eff.b ? "▲" : eff.af < eff.b ? "▼" : "±"}{Math.abs((eff.af - eff.b) * 100).toFixed(1)}pt</span>
                      <span className="faint">（他の要因・モデル更新の影響も含む）</span>
                    </div>
                  )}
                  {a.status === "done" && (
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {!eff && <span className="faint text-sm">実施前後を比較できる計測データがまだありません。</span>}
                      <Button variant="default" size="xs" component="a" href={`/projects/${pid}/runs`}>再計測・履歴を確認 →</Button>
                    </div>
                  )}
                </div>
                <form action={updateActionStatusAction} className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
                  <input type="hidden" name="projectId" value={pid} />
                  <input type="hidden" name="actionId" value={a.id} />
                  <label className="min-w-0 flex-1 sm:flex-none"><span className="label">対応状況を変更</span>
                  <select name="status" defaultValue={a.status} className="input sm:w-32">
                    {Object.entries(ACTION_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select></label>
                  <Button variant="filled" type="submit">更新</Button>
                </form>
              </div>
            </Paper>
          );
        })}
        {!rows.length && <Card><div className="py-7 text-center">
          <h2 className="h2">{all.length ? "条件に一致するアクションはありません" : "改善アクションを登録しましょう"}</h2>
          <p className="muted mx-auto mt-2 max-w-lg text-sm">{all.length ? "対応状況やカテゴリを変更すると、ほかのアクションを確認できます。" : "計測後に最新データから再検出するか、取り組みたい改善を手動で追加してください。"}</p>
          <div className="mt-4"><Button variant="default" component="a" href={all.length ? `${base}?status=all` : "#manual-action"}>{all.length ? "すべてのアクションを表示" : "最初のアクションを追加"}</Button></div>
        </div></Card>}
      </div>

      <div id="manual-action" className="scroll-mt-24"><Card title="アクションを手動で追加" sub="営業で繰り返し聞かれる質問のヘルプ記事化、顧客の成果の事例化、比較記事への掲載依頼など">
        <form action={addManualActionAction} className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-6">
          <input type="hidden" name="projectId" value={pid} />
          <label className="min-w-0 xl:col-span-2"><span className="label">改善カテゴリ</span><select name="category" className="input">{Object.entries(ACTION_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="min-w-0 xl:col-span-3"><span className="label">アクション名（必須）</span><TextInput name="title" required placeholder="何をするか" /></label>
          <label className="min-w-0"><span className="label">優先度</span><TextInput name="priority" type="number" defaultValue={60} /></label>
          <label className="min-w-0 sm:col-span-2 xl:col-span-6"><span className="label">実施内容・メモ</span><Textarea name="detail" rows={3} placeholder="詳細・担当・期限など" /></label>
          <div className="sm:col-span-2 xl:col-span-6"><Button variant="filled" type="submit">アクションを追加</Button></div>
        </form>
      </Card></div>
    </div>
  );
}
