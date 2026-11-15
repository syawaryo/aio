import Link from "next/link";
import { db, j } from "@/lib/db";
import { doneRuns } from "@/lib/models";
import { entityStats, loadDataset } from "@/lib/analysis/metrics";
import { ACTION_CATEGORIES, ACTION_STATUS } from "@/lib/actions";
import { addManualActionAction, regenerateActionsAction, updateActionStatusAction } from "@/app/actions";
import { Card, PageHeader, pct, TabLinks } from "@/components/ui";

interface ActionRow {
  id: number; category: string; title: string; detail: string; priority: number; status: string; origin: string;
  evidence: string; created_at: string; done_at: string | null;
}

const ORIGIN: Record<string, string> = { auto: "自動検出", ai: "AI診断", manual: "手動" };

export default async function ActionsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ status?: string; category?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const status = sp.status ?? "open";
  const all = db().prepare("SELECT * FROM actions WHERE project_id = ? ORDER BY priority DESC, id DESC").all(pid) as ActionRow[];
  let rows = all.filter((a) => (status === "open" ? a.status === "todo" || a.status === "doing" : status === "all" ? true : a.status === status));
  if (sp.category) rows = rows.filter((a) => a.category === sp.category);
  const runs = doneRuns(pid);
  const base = `/projects/${pid}/actions`;
  const qs = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) u.set(k, v);
    return `${base}?${u}`;
  };

  // 完了施策の効果: 完了前の直近計測 vs 最新計測
  const effect = (a: ActionRow) => {
    if (a.status !== "done" || !a.done_at || runs.length < 2) return null;
    const before = [...runs].reverse().find((r) => r.started_at <= a.done_at!);
    const after = runs[runs.length - 1];
    if (!before || before.id === after.id) return null;
    const ev = j<{ promptId?: number }>(a.evidence, {});
    const ds = loadDataset(pid, [before.id, after.id]);
    const f = (runId: number) => (r: { run_id: number; prompt_id: number }) => r.run_id === runId && (!ev.promptId || r.prompt_id === ev.promptId);
    const b = entityStats(ds, f(before.id)).find((s) => s.type === "own")?.rate ?? 0;
    const af = entityStats(ds, f(after.id)).find((s) => s.type === "own")?.rate ?? 0;
    return { b, af, scope: ev.promptId ? "対象質問" : "全体" };
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="改善アクション"
        sub="計測・診断・ログから自動で打ち手を洗い出します。ステータスを管理し、完了後の可視性の変化で効果を確認します。"
        right={
          <form action={regenerateActionsAction}>
            <input type="hidden" name="projectId" value={pid} />
            <button className="btn-ghost">最新データから再検出</button>
          </form>
        }
      />
      <div className="flex flex-wrap gap-4">
        <TabLinks active={status} items={[{ key: "open", label: "対応待ち", href: qs({ status: "open" }) }, { key: "done", label: "完了", href: qs({ status: "done" }) }, { key: "dismissed", label: "対象外", href: qs({ status: "dismissed" }) }, { key: "all", label: "すべて", href: qs({ status: "all" }) }]} />
        <TabLinks active={sp.category ?? ""} items={[{ key: "", label: "全カテゴリ", href: qs({ category: undefined }) }, ...Object.entries(ACTION_CATEGORIES).map(([k, v]) => ({ key: k, label: `${v} ${all.filter((a) => a.category === k && (a.status === "todo" || a.status === "doing")).length}`, href: qs({ category: k }) }))]} />
      </div>

      <div className="space-y-3">
        {rows.map((a) => {
          const ev = j<{ promptId?: number }>(a.evidence, {});
          const eff = effect(a);
          return (
            <div key={a.id} className="card !p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span className="chip">{ACTION_CATEGORIES[a.category] ?? a.category}</span>
                    <span className="chip">{ORIGIN[a.origin] ?? a.origin}</span>
                    <span className="faint text-xs tabular-nums">優先度 {a.priority}</span>
                  </div>
                  <div className="font-semibold">{a.title}</div>
                  <div className="muted mt-1 text-sm">{a.detail}</div>
                  {ev.promptId && <Link href={`/projects/${pid}/prompts/${ev.promptId}`} className="faint mt-1 inline-block text-xs underline">根拠の質問を見る</Link>}
                  {eff && (
                    <div className="mt-2 text-xs">
                      効果（{eff.scope}の自社言及率）: {pct(eff.b)} → <b>{pct(eff.af)}</b>{" "}
                      <span style={{ color: eff.af - eff.b > 0 ? "var(--good)" : "var(--critical)" }}>{eff.af - eff.b > 0 ? "▲" : "▼"}{Math.abs((eff.af - eff.b) * 100).toFixed(1)}pt</span>
                      <span className="faint">（他の要因・モデル更新の影響も含む）</span>
                    </div>
                  )}
                </div>
                <form action={updateActionStatusAction} className="flex items-center gap-1">
                  <input type="hidden" name="projectId" value={pid} />
                  <input type="hidden" name="actionId" value={a.id} />
                  <select name="status" defaultValue={a.status} className="input w-28 py-1 text-xs">
                    {Object.entries(ACTION_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <button className="btn-ghost py-1 text-xs">更新</button>
                </form>
              </div>
            </div>
          );
        })}
        {!rows.length && <p className="muted py-8 text-center text-sm">該当するアクションはありません。</p>}
      </div>

      <Card title="アクションを手動で追加" sub="営業で繰り返し聞かれる質問のヘルプ記事化、顧客の成果の事例化、比較記事への掲載依頼など">
        <form action={addManualActionAction} className="grid gap-3 md:grid-cols-6">
          <input type="hidden" name="projectId" value={pid} />
          <select name="category" className="input md:col-span-1">{Object.entries(ACTION_CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input name="title" required className="input md:col-span-3" placeholder="何をするか" />
          <input name="priority" type="number" defaultValue={60} className="input md:col-span-1" />
          <button className="btn md:col-span-1 justify-center">追加</button>
          <textarea name="detail" rows={2} className="input md:col-span-6" placeholder="詳細・担当・期限など" />
        </form>
      </Card>
    </div>
  );
}
