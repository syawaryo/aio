import { ENGINE_LABELS, latestDoneRun, SOURCE_TYPE_LABELS, type EngineId, type SourceType } from "@/lib/models";
import { domainRows, loadDataset, sourceTypeBreakdown } from "@/lib/analysis/metrics";
import { setDomainLabelAction } from "@/app/actions";
import { Card, Empty, num, PageHeader, pct, SOURCE_TYPE_COLORS, StatusBadge, TabLinks } from "@/components/ui";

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
          <a key={t} href={qs({ type: sp.type === t ? undefined : t })} className="card !p-3" style={sp.type === t ? { boxShadow: "0 0 0 2px var(--accent)" } : {}}>
            <div className="flex items-center gap-1.5 text-xs font-semibold"><span className="inline-block h-2 w-2 rounded-full" style={{ background: SOURCE_TYPE_COLORS[t] }} />{SOURCE_TYPE_LABELS[t]}</div>
            <div className="mt-1 text-xl font-bold tabular-nums">{pct(breakdown.total ? (breakdown.counts[t] ?? 0) / breakdown.total : 0)}</div>
            <div className="faint text-xs">{num(breakdown.counts[t] ?? 0)} 引用</div>
          </a>
        ))}
      </div>

      <Card title="引用元ドメイン" sub="回答出現率 = そのドメインを取得した回答の割合。種別の判定が違う場合はドメイン名の下で変更（全回答を再分類します）">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>ドメイン</th><th>回答出現率</th><th className="text-right">引用</th>
                <th>エンジン別</th><th>自社言及あり / 競合のみ</th><th>代表URL</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 80).map((r) => {
                const target = r.competitorOnly > r.withOwn && r.competitorOnly >= 2 && r.type !== "competitor";
                return (
                  <tr key={r.domain}>
                    <td className="min-w-[220px]">
                      <div className="font-medium">{r.domain}</div>
                      <form action={setDomainLabelAction} className="mt-1 flex items-center gap-1">
                        <input type="hidden" name="projectId" value={pid} />
                        <input type="hidden" name="domain" value={r.domain} />
                        <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: SOURCE_TYPE_COLORS[r.type] }} />
                        <select name="source_type" defaultValue={r.type} className="input w-32 py-0.5 text-xs">
                          {Object.entries(SOURCE_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          <option value="auto">自動判定に戻す</option>
                        </select>
                        <button className="faint text-xs underline">変更</button>
                      </form>
                      {target && <div className="mt-1"><StatusBadge kind="warning">掲載働きかけ候補</StatusBadge></div>}
                    </td>
                    <td className="tabular-nums">{pct(r.share, 1)}</td>
                    <td className="text-right tabular-nums">{r.citedResponses}</td>
                    <td className="text-xs">
                      {Object.entries(r.engines).map(([e, n]) => <span key={e} className="mr-2 whitespace-nowrap">{ENGINE_LABELS[e as EngineId]} {n}</span>)}
                    </td>
                    <td className="tabular-nums text-xs">{r.withOwn} / {r.competitorOnly}</td>
                    <td className="max-w-[240px] text-xs">
                      {r.sampleUrls.slice(0, 2).map((u) => <a key={u.url} href={u.url} target="_blank" rel="noreferrer" className="block truncate hover:underline">{u.url}</a>)}
                    </td>

                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="引用された自社ページ" sub="どの自社ページがAIの根拠になっているか。ここに無い重要ページは「ページ診断」へ">
        {ownPages.size ? (
          <table className="tbl">
            <thead><tr><th>URL</th><th className="text-right">引用回数</th><th>エンジン</th></tr></thead>
            <tbody>
              {[...ownPages.entries()].sort((a, b) => b[1].cited - a[1].cited).map(([url, v]) => (
                <tr key={url}>
                  <td className="text-xs"><a href={url} target="_blank" rel="noreferrer" className="hover:underline">{url}</a></td>
                  <td className="text-right tabular-nums">{v.cited}</td>
                  <td className="text-xs">{[...v.engines].map((e) => ENGINE_LABELS[e as EngineId]).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted text-sm">自社ページは引用されていません。</p>
        )}
      </Card>
    </div>
  );
}
