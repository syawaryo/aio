import { MetricValue } from "@/components/mantine-page-parts";
import { ENGINE_LABELS, latestDoneRun, SOURCE_TYPE_LABELS, type EngineId, type SourceType } from "@/lib/models";
import { domainRows, loadDataset, sourceTypeBreakdown } from "@/lib/analysis/metrics";
import { setDomainLabelAction } from "@/app/actions";
import { Card, Empty, num, PageHeader, pct, StatusBadge, TabLinks } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { Button, Paper, Badge } from "@mantine/core";

export default async function SourcesPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ engine?: string; type?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const run = latestDoneRun(pid);
  if (!run) return <Empty title="計測データがありません" />;
  const full = loadDataset(pid, [run.id]);
  const engines = [...new Set(full.responses.map((r) => r.engine))] as EngineId[];
  const ds = sp.engine ? { ...full, responses: full.responses.filter((r) => r.engine === sp.engine) } : full;
  let rows = domainRows(ds);
  if (sp.type) rows = rows.filter((r) => r.type === sp.type);
  const breakdown = sourceTypeBreakdown(ds);
  const ownPages = new Map<string, { title: string; cited: number; engines: Set<string> }>();
  for (const r of ds.responses)
    for (const c of ds.citations.get(r.id) ?? [])
      if (c.type === "own") {
        const e = ownPages.get(c.url) ?? { title: c.title, cited: 0, engines: new Set() };
        if (c.cited) e.cited++;
        e.engines.add(r.engine);
        ownPages.set(c.url, e);
      }
  const base = `/projects/${pid}/sources`;
  const qs = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) u.set(k, v);
    return `${base}?${u}`;
  };

  return (
    <div className="space-y-5">
      <PageHeader title="引用元分析" sub={`AIが回答の根拠に使っているサイト（${run.label}）。「競合だけ推薦される回答」で引用される第三者サイトが、掲載・修正依頼の最優先候補です。`} />
      <TabLinks active={sp.engine ?? "all"} items={[{ key: "all", label: "全エンジン", href: qs({ engine: undefined }) }, ...engines.map((e) => ({ key: e, label: ENGINE_LABELS[e], href: qs({ engine: e }) }))]} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        {(Object.keys(SOURCE_TYPE_LABELS) as SourceType[]).map((t) => (
          <Paper withBorder p="md" key={t} >
            <div className="mb-2 text-sm">{SOURCE_TYPE_LABELS[t]}</div><MetricValue value={pct(breakdown.total ? (breakdown.counts[t] ?? 0) / breakdown.total : 0)} />
            <p className="muted my-2">{num(breakdown.counts[t] ?? 0)} 引用</p>
            <Button variant={sp.type === t ? "filled" : "default"} fullWidth component="a" href={qs({ type: sp.type === t ? undefined : t })}>{sp.type === t ? "絞り込みを解除" : "絞り込む"}</Button>
          </Paper>
        ))}
      </div>

      <Card title="引用元ドメイン" sub="回答出現率 = そのドメインを取得した回答の割合。種別の判定が違う場合はドメイン名の下で変更（全回答を再分類します）">
        <div className="overflow-x-auto">
          <DataTable columns={[
            { key: "domain", title: "ドメイン", width: 280 }, { key: "share", title: "回答出現率" }, { key: "cited", title: "引用" },
            { key: "engines", title: "エンジン別" }, { key: "mentions", title: "自社言及あり / 競合のみ" }, { key: "urls", title: "代表URL", width: 320 },
          ]} rows={rows.slice(0, 80).map((r) => {
                const target = r.competitorOnly > r.withOwn && r.competitorOnly >= 2 && r.type !== "competitor";
                return { key: r.domain, cells: {
                    domain: <>
                      <div className="font-medium">{r.domain}</div>
                      <form action={setDomainLabelAction} className="mt-1 flex items-center gap-1">
                        <input type="hidden" name="projectId" value={pid} />
                        <input type="hidden" name="domain" value={r.domain} />
                        <select name="source_type" aria-label={`${r.domain}の分類`} defaultValue={r.type} className="input w-32">
                          {Object.entries(SOURCE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          <option value="auto">自動判定に戻す</option>
                        </select>
                        <Button variant="filled" type="submit">変更</Button>
                      </form>
                      {target && <div className="mt-1"><StatusBadge kind="warning">掲載働きかけ候補</StatusBadge></div>}
                    </>,
                    share: pct(r.share, 1), cited: r.citedResponses,
                    engines: <>{Object.entries(r.engines).map(([e, n]) => <Badge key={e}>{ENGINE_LABELS[e as EngineId]} {n}</Badge>)}</>,
                    mentions: `${r.withOwn} / ${r.competitorOnly}`,
                    urls: <>{r.sampleUrls.slice(0, 2).map((u) => <a key={u.url} href={u.url} target="_blank" rel="noreferrer" className="block break-all hover:underline">{u.url}</a>)}</>,
                } };
              })} />
        </div>
      </Card>

      <Card title="引用された自社ページ" sub="どの自社ページがAIの根拠になっているか。ここに無い重要ページは「ページ診断」へ">
        {ownPages.size ? (
          <DataTable columns={[{ key: "url", title: "URL", width: 480 }, { key: "cited", title: "引用回数" }, { key: "engines", title: "エンジン" }]}
            rows={[...ownPages.entries()].sort((a, b) => b[1].cited - a[1].cited).map(([url, v]) => ({ key: url, cells: {
              url: <a href={url} target="_blank" rel="noreferrer" className="break-all hover:underline">{url}</a>, cited: v.cited,
              engines: [...v.engines].map((e) => ENGINE_LABELS[e as EngineId]).join(", "),
            } }))} />
        ) : (
          <p className="muted text-sm">自社ページは引用されていません。</p>
        )}
      </Card>
    </div>
  );
}
