import { doneRuns, ENGINE_LABELS, entitiesFor, INTENT_LABELS, listPrompts, listTopics, type EngineId } from "@/lib/models";
import { ek, entityStats, loadDataset, type EntityStat } from "@/lib/analysis/metrics";
import { Card, Empty, pct, PageHeader, TabLinks } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { Badge } from "@mantine/core";

const METRICS: Record<string, { label: string; get: (s: EntityStat) => number }> = {
  rate: { label: "言及率", get: (s) => s.rate },
  cited: { label: "サイト引用率", get: (s) => s.citedRate },
  first: { label: "1位推薦率", get: (s) => (s.n ? s.firstPlace / s.n : 0) },
  sov: { label: "シェア・オブ・ボイス", get: (s) => s.sov },
};

export default async function ComparePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ metric?: string; entity?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const runs = doneRuns(pid).slice(-8);
  if (!runs.length) return <Empty title="計測データがありません" />;
  const metric = METRICS[sp.metric ?? "rate"] ?? METRICS.rate;
  const entities = entitiesFor(pid);
  const entity = entities.find((e) => ek(e) === sp.entity) ?? entities[0];
  const ds = loadDataset(pid, runs.map((r) => r.id));
  const engines = [...new Set(ds.responses.map((r) => r.engine))] as EngineId[];
  const val = (f: (r: { run_id: number; engine: string; prompt_id: number }) => boolean) => {
    const s = entityStats(ds, f).find((x) => x.key === ek(entity));
    return s && s.n ? { v: metric.get(s), n: s.n } : null;
  };
  const latest = runs[runs.length - 1];
  const prompts = listPrompts(pid);
  const topics = listTopics(pid);
  const base = `/projects/${pid}/compare`;
  const link = (o: Record<string, string>) => `${base}?${new URLSearchParams({ metric: sp.metric ?? "rate", entity: ek(entity), ...o })}`;

  const row = (key: string, label: string, f: (r: { run_id: number; engine: string; prompt_id: number }) => boolean) => {
    const cells = runs.map((run) => val((r) => r.run_id === run.id && f(r)));
    const first = cells.find((c) => c);
    const last = [...cells].reverse().find((c) => c);
    const delta = first && last ? last.v - first.v : null;
    return { key, cells: {
      label,
      ...Object.fromEntries(cells.map((c, i) => [String(runs[i].id), <span key={runs[i].id} title={c ? `n=${c.n}` : "計測データなし"}>{pct(c?.v)}</span>])),
      delta: delta == null ? "—" : <Badge color={delta > 0 ? "green" : delta < 0 ? "red" : "gray"}>{delta > 0 ? "▲" : delta < 0 ? "▼" : "±"}{Math.abs(delta * 100).toFixed(1)}pt</Badge>,
    } };
  };
  const periodColumns = [{ key: "label", title: "対象" }, ...runs.map((r) => ({ key: String(r.id), title: r.started_at.slice(5, 10) })), { key: "delta", title: "期間の変化" }];

  return (
    <div className="space-y-5">
      <PageHeader title="モデル × 期間比較" sub="同じ質問セットを定点観測し、エンジンごと・期間ごとの変化を比べます。モデル更新による変動と施策の効果を切り分ける材料にしてください。" />
      <div className="flex flex-wrap gap-6">
        <div>
          <div className="label">指標</div>
          <TabLinks active={sp.metric ?? "rate"} items={Object.entries(METRICS).map(([k, m]) => ({ key: k, label: m.label, href: link({ metric: k }) }))} />
        </div>
        <div>
          <div className="label">ブランド</div>
          <TabLinks active={ek(entity)} items={entities.map((e) => ({ key: ek(e), label: e.type === "own" ? `${e.name}（自社）` : e.name, href: link({ entity: ek(e) }) }))} />
        </div>
      </div>

      <Card title={`エンジン別 × 計測回 ： ${entity.name} の${metric.label}`}>
        <DataTable columns={periodColumns} rows={[row("all", "全エンジン", () => true), ...engines.map((e) => row(e, ENGINE_LABELS[e], (r) => r.engine === e))]} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="トピック別 × 計測回">
          <DataTable columns={periodColumns} rows={topics.map((t) => {
                  const ids = new Set(prompts.filter((p) => p.topic_id === t.id).map((p) => p.id));
                  return row(String(t.id), t.name, (r) => ids.has(r.prompt_id));
                })} />
        </Card>
        <Card title={`質問の意図別 × エンジン（${latest.label}）`}>
          <DataTable columns={[{ key: "label", title: "意図" }, ...engines.map((e) => ({ key: e, title: ENGINE_LABELS[e] }))]} rows={Object.entries(INTENT_LABELS).flatMap(([k, label]) => {
                  const ids = new Set(prompts.filter((p) => p.intent === k).map((p) => p.id));
                  if (!ids.size) return [];
                  return [{ key: k, cells: { label, ...Object.fromEntries(engines.map((e) => {
                        const c = val((r) => r.run_id === latest.id && r.engine === e && ids.has(r.prompt_id));
                        return [e, <span key={e} title={c ? `n=${c.n}` : "計測データなし"}>{pct(c?.v)}</span>];
                      })) } }];
                })} />
          <p className="faint mt-2 text-sm">指名（ブランド名入り）の質問は言及率が高くなりやすいため、非指名（おすすめ・比較・やり方）での{metric.label}が実力値です。</p>
        </Card>
      </div>
    </div>
  );
}
