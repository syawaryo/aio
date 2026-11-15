import { doneRuns, ENGINE_LABELS, entitiesFor, INTENT_LABELS, listPrompts, listTopics, type EngineId } from "@/lib/models";
import { ek, entityStats, loadDataset, type EntityStat } from "@/lib/analysis/metrics";
import { Card, Empty, HeatCell, PageHeader, TabLinks } from "@/components/ui";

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

  const Row = ({ label, f }: { label: string; f: (r: { run_id: number; engine: string; prompt_id: number }) => boolean }) => {
    const cells = runs.map((run) => val((r) => r.run_id === run.id && f(r)));
    const first = cells.find((c) => c);
    const last = [...cells].reverse().find((c) => c);
    const delta = first && last ? last.v - first.v : null;
    return (
      <tr>
        <td className="whitespace-nowrap font-medium">{label}</td>
        {cells.map((c, i) => <HeatCell key={i} value={c?.v ?? null} n={c?.n} />)}
        <td className="text-right text-xs font-semibold tabular-nums" style={{ color: delta == null ? "var(--text-3)" : delta > 0 ? "var(--good)" : delta < 0 ? "var(--critical)" : "var(--text-3)" }}>
          {delta == null ? "—" : `${delta > 0 ? "▲" : delta < 0 ? "▼" : "±"}${Math.abs(delta * 100).toFixed(1)}pt`}
        </td>
      </tr>
    );
  };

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
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr><th>エンジン</th>{runs.map((r) => <th key={r.id} className="text-center">{r.started_at.slice(5, 10)}</th>)}<th className="text-right">期間の変化</th></tr>
            </thead>
            <tbody>
              <Row label="全エンジン" f={() => true} />
              {engines.map((e) => <Row key={e} label={ENGINE_LABELS[e]} f={(r) => r.engine === e} />)}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="トピック別 × 計測回">
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>トピック</th>{runs.map((r) => <th key={r.id} className="text-center">{r.started_at.slice(5, 10)}</th>)}<th className="text-right">変化</th></tr></thead>
              <tbody>
                {topics.map((t) => {
                  const ids = new Set(prompts.filter((p) => p.topic_id === t.id).map((p) => p.id));
                  return <Row key={t.id} label={t.name} f={(r) => ids.has(r.prompt_id)} />;
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title={`質問の意図別 × エンジン（${latest.label}）`}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead><tr><th>意図</th>{engines.map((e) => <th key={e} className="text-center">{ENGINE_LABELS[e]}</th>)}</tr></thead>
              <tbody>
                {Object.entries(INTENT_LABELS).map(([k, label]) => {
                  const ids = new Set(prompts.filter((p) => p.intent === k).map((p) => p.id));
                  if (!ids.size) return null;
                  return (
                    <tr key={k}>
                      <td className="font-medium">{label}</td>
                      {engines.map((e) => {
                        const c = val((r) => r.run_id === latest.id && r.engine === e && ids.has(r.prompt_id));
                        return <HeatCell key={e} value={c?.v ?? null} n={c?.n} />;
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="faint mt-2 text-xs">指名（ブランド名入り）の質問は言及率が高くなりやすいため、非指名（おすすめ・比較・やり方）での{metric.label}が実力値です。</p>
        </Card>
      </div>
    </div>
  );
}
