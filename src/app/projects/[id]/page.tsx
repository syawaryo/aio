import { Button } from "@mantine/core";
import { db } from "@/lib/db";
import { doneRuns, ENGINE_LABELS, getProject, INTENT_LABELS, SOURCE_TYPE_LABELS, type EngineId } from "@/lib/models";
import { entityStats, loadDataset, promptRows, domainRows, sourceTypeBreakdown, weightedVisibility, PROMPT_STATUS_LABELS, type Dataset } from "@/lib/analysis/metrics";
import { ACTION_CATEGORIES } from "@/lib/actions";
import { Empty, SOURCE_TYPE_COLORS } from "@/components/ui";
import { AnalyticsDashboard, type DashboardData } from "@/components/analytics-dashboard";

export default async function Dashboard({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ run?: string; engine?: string; view?: string }>;
}) {
  const { id } = await params; const sp = await searchParams; const pid = Number(id);
  const p = getProject(pid)!; const runs = doneRuns(pid); const base = `/projects/${pid}`;
  if (!runs.length) return <Empty title="最初の計測を始めましょう" action={<Button component="a" href={`${base}/prompts?tab=manage`}>質問を登録する</Button>}>質問を登録して検索モデルを接続すると、競合との違いを確認できます。<Button variant="subtle" component="a" href={`${base}/runs`}>登録済みの質問を計測</Button></Empty>;
  const selected = runs.find(r => String(r.id) === sp.run) ?? runs[runs.length - 1];
  const index = runs.findIndex(r => r.id === selected.id); const previous = index > 0 ? runs[index - 1] : null;
  const allRaw = loadDataset(pid, runs.map(r => r.id));
  const available = [...new Set(allRaw.responses.map(r => r.engine))] as EngineId[];
  const engine = available.includes(sp.engine as EngineId) ? sp.engine! : "all";
  const scope = (d: Dataset): Dataset => ({ ...d, responses: d.responses.filter(r => engine === "all" || r.engine === engine) });
  const scoped = scope(allRaw); const ds = { ...scoped, responses: scoped.responses.filter(r => r.run_id === selected.id) };
  const stats = entityStats(ds); const old = previous ? entityStats(scoped, r => r.run_id === previous.id).find(s => s.type === "own") ?? null : null;
  const rows = promptRows(pid, ds); const wv = weightedVisibility(rows);
  const gaps = rows.filter(r => r.status === "competitor_only" || r.status === "both").sort((a, b) => (b.bestCompetitor!.rate - b.ownRate) - (a.bestCompetitor!.rate - a.ownRate));
  const snapshots = runs.slice(Math.max(0, index - 7), index + 1).map(run => ({ x: run.started_at.slice(5, 10), stats: entityStats(scoped, r => r.run_id === run.id) }));
  const points = (metric: "rate" | "citedRate" | "sov") => snapshots.map(s => ({ x: s.x, ...Object.fromEntries(s.stats.map(v => [v.key, v.n ? v[metric] : null])) }));
  const trend: DashboardData["trend"] = { rate: points("rate"), citedRate: points("citedRate"), sov: points("sov") };
  const topActions = db().prepare("SELECT id, category, title, priority FROM actions WHERE project_id = ? AND status IN ('todo','doing') ORDER BY priority DESC LIMIT 4").all(pid) as { id: number; category: string; title: string; priority: number }[];
  const actionCount = (db().prepare("SELECT COUNT(*) n FROM actions WHERE project_id = ? AND status IN ('todo','doing')").get(pid) as { n: number }).n;
  const modelIds = [...new Set(ds.responses.map(r => r.engine))]; const typeKeys = Object.keys(SOURCE_TYPE_LABELS);
  const data: DashboardData = {
    pid, country: p.country, runs: runs.map(r => ({ id: r.id, label: r.label })), run: selected.id, runLabel: selected.label,
    previousLabel: previous?.label ?? null, engine, engines: available.map(e => ({ id: e, label: ENGINE_LABELS[e] })), stats, previousOwn: old, trend,
    questions: gaps.map(r => ({ ...r, intentLabel: INTENT_LABELS[r.intent], statusLabel: PROMPT_STATUS_LABELS[r.status] })), questionCount: rows.length, responseCount: ds.responses.length,
    domains: domainRows(ds).filter(d => d.citedResponses > 0).sort((a, b) => b.citedResponses - a.citedResponses).map(d => ({ domain: d.domain, typeLabel: SOURCE_TYPE_LABELS[d.type], citedResponses: d.citedResponses, competitorOnly: d.competitorOnly })),
    sourceData: modelIds.map(e => { const b = sourceTypeBreakdown(ds, r => r.engine === e); return { x: ENGINE_LABELS[e], ...Object.fromEntries(typeKeys.map(k => [k, b.total ? (b.counts[k] ?? 0) / b.total : 0])) }; }),
    sourceSeries: typeKeys.map(k => ({ key: k, label: SOURCE_TYPE_LABELS[k as keyof typeof SOURCE_TYPE_LABELS], color: SOURCE_TYPE_COLORS[k] })),
    actions: topActions.map(a => ({ ...a, categoryLabel: ACTION_CATEGORIES[a.category] ?? a.category })), actionCount,
    matrix: modelIds.map(e => ({ engine: ENGINE_LABELS[e], engineId: e, values: Object.fromEntries(entityStats(ds, r => r.engine === e).map(s => [s.key, s.n ? s.rate : null])) })),
    weighted: rows.length ? wv.weighted : null, coverage: wv.coverage,
  };
  return <AnalyticsDashboard key={`${data.run}-${data.engine}`} data={data} />;
}
