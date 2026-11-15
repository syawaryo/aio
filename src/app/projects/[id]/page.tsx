import Link from "next/link";
import { db } from "@/lib/db";
import { doneRuns, ENGINE_LABELS, getProject, INTENT_LABELS, SOURCE_TYPE_LABELS, type EngineId } from "@/lib/models";
import { entityStats, loadDataset, promptRows, sourceTypeBreakdown, weightedVisibility, PROMPT_STATUS_LABELS } from "@/lib/analysis/metrics";
import { ACTION_CATEGORIES } from "@/lib/actions";
import { Card, Empty, ENGINE_COLORS, ENTITY_COLORS, HeatCell, num, PageHeader, pct, RateBar, SOURCE_TYPE_COLORS, Stat, StatusBadge } from "@/components/ui";
import { StackedBars, TrendChart } from "@/components/charts";

export default async function Dashboard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  const p = getProject(pid)!;
  const runs = doneRuns(pid);
  if (!runs.length)
    return (
      <Empty title="まだ計測データがありません" action={<Link href={`/projects/${pid}/runs`} className="btn">計測を実行する</Link>}>
        まず「質問別の見え方」で質問パターンを登録し、計測を実行してください。
      </Empty>
    );

  const latest = runs[runs.length - 1];
  const prev = runs.length > 1 ? runs[runs.length - 2] : null;
  const ds = loadDataset(pid, [latest.id]);
  const dsPrev = prev ? loadDataset(pid, [prev.id]) : null;
  const stats = entityStats(ds);
  const own = stats.find((s) => s.type === "own")!;
  const ownPrev = dsPrev ? entityStats(dsPrev).find((s) => s.type === "own") : null;
  const rows = promptRows(pid, ds);
  const wv = weightedVisibility(rows);
  const wvPrev = dsPrev ? weightedVisibility(promptRows(pid, dsPrev)) : null;
  const engines = [...new Set(ds.responses.map((r) => r.engine))] as EngineId[];

  // トレンド（エンジン別の自社言及率）
  const allDs = loadDataset(pid, runs.map((r) => r.id));
  const trend = runs.map((run) => {
    const row: Record<string, unknown> = { x: run.started_at.slice(5, 10) };
    row.all = entityStats(allDs, (r) => r.run_id === run.id).find((s) => s.type === "own")?.rate ?? null;
    for (const e of engines) {
      const s = entityStats(allDs, (r) => r.run_id === run.id && r.engine === e).find((x) => x.type === "own");
      row[e] = s && s.n ? s.rate : null;
    }
    return row;
  });
  const doneActions = db()
    .prepare("SELECT title, done_at FROM actions WHERE project_id = ? AND status = 'done' AND done_at IS NOT NULL ORDER BY done_at")
    .all(pid) as { title: string; done_at: string }[];
  const markers = doneActions
    .map((a) => {
      const after = runs.find((r) => r.started_at >= a.done_at);
      return after ? { x: after.started_at.slice(5, 10), label: `施策: ${a.title.slice(0, 14)}…` } : null;
    })
    .filter((m): m is { x: string; label: string } => !!m)
    .slice(-3);

  // エンジン × ブランド のヒートテーブル
  const matrix = engines.map((e) => ({ e, stats: entityStats(ds, (r) => r.engine === e) }));

  // 引用元タイプ構成（エンジン別）
  const typeKeys = Object.keys(SOURCE_TYPE_LABELS);
  const srcData = engines.map((e) => {
    const b = sourceTypeBreakdown(ds, (r) => r.engine === e);
    const row: Record<string, unknown> = { x: ENGINE_LABELS[e] };
    for (const k of typeKeys) row[k] = b.total ? (b.counts[k] ?? 0) / b.total : 0;
    return row;
  });

  const gaps = rows
    .filter((r) => r.status === "competitor_only" || r.status === "both")
    .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
    .slice(0, 6);
  const topActions = db()
    .prepare("SELECT id, category, title, priority FROM actions WHERE project_id = ? AND status IN ('todo','doing') ORDER BY priority DESC LIMIT 6")
    .all(pid) as { id: number; category: string; title: string; priority: number }[];

  const since = new Date(Date.now() - 28 * 86400_000).toISOString().slice(0, 10);
  const prevSince = new Date(Date.now() - 56 * 86400_000).toISOString().slice(0, 10);
  const ai = db()
    .prepare("SELECT SUM(CASE WHEN date >= ? THEN sessions ELSE 0 END) cur, SUM(CASE WHEN date < ? AND date >= ? THEN sessions ELSE 0 END) prev FROM traffic_daily WHERE project_id = ? AND channel = 'ai'")
    .get(since, since, prevSince, pid) as { cur: number | null; prev: number | null };
  const fetches = db()
    .prepare("SELECT SUM(hits) n FROM bot_hits WHERE project_id = ? AND purpose = 'user' AND date >= ? AND status < 400")
    .get(pid, since) as { n: number | null };

  return (
    <div className="space-y-5">
      <PageHeader
        title="ダッシュボード"
        sub={<>最新計測: {latest.label}（{engines.length}エンジン × 質問{rows.length}件 × {latest.samples}回 = {ds.responses.length}回答）{prev && <> / 比較: {prev.label}</>}</>}
        right={<Link href={`/projects/${pid}/runs`} className="btn">計測を実行</Link>}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="自社の言及率" value={pct(own.rate)} delta={ownPrev ? own.rate - ownPrev.rate : null} sub={`95%区間 ${pct(own.ci[0])}〜${pct(own.ci[1])}`} hint="全回答のうち自社名が登場した割合" />
        <Stat label="ボリューム加重 可視性" value={pct(wv.weighted)} delta={wvPrev ? wv.weighted - wvPrev.weighted : null} sub={`ボリューム設定済み ${pct(wv.coverage)}`} hint="検索ボリュームの大きい質問ほど重く数える" />
        <Stat label="1位で推薦された率" value={pct(own.n ? own.firstPlace / own.n : 0)} sub={`平均順位 ${own.avgRank?.toFixed(1) ?? "—"}位`} />
        <Stat label="自社サイトの引用率" value={pct(own.citedRate)} delta={ownPrev ? own.citedRate - ownPrev.citedRate : null} sub="回答の出典に自社URLが入った割合" />
        <Stat label="シェア・オブ・ボイス" value={pct(own.sov)} sub="自社+競合の言及総数に占める自社" />
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="自社の言及率の推移（エンジン別）" sub="破線の縦線は完了した施策。施策→可視性の変化を追う">
          <TrendChart
            data={trend}
            markers={markers}
            series={[
              { key: "all", label: "全体", color: "var(--text)", dashed: true },
              ...engines.map((e) => ({ key: e, label: ENGINE_LABELS[e], color: ENGINE_COLORS[e] })),
            ]}
          />
        </Card>
        <Card title="サイト側（直近28日）" sub="GA4/ログ取込データ" right={<Link href={`/projects/${pid}/traffic`} className="faint text-xs underline">詳細</Link>}>
          <div className="space-y-4">
            <div>
              <div className="muted text-xs font-semibold">AIアシスタント経由のセッション</div>
              <div className="text-2xl font-bold tabular-nums">{num(ai.cur ?? 0)}</div>
              {ai.prev ? (
                <div className="faint text-xs">前28日比 {(ai.cur ?? 0) >= ai.prev ? "+" : ""}{(((ai.cur ?? 0) / ai.prev - 1) * 100).toFixed(0)}%</div>
              ) : (
                <div className="faint text-xs">データ未取込</div>
              )}
            </div>
            <div>
              <div className="muted text-xs font-semibold">AIが回答のためにページを取得した回数</div>
              <div className="text-2xl font-bold tabular-nums">{num(fetches.n ?? 0)}</div>
              <div className="faint text-xs">ChatGPT-User / Perplexity-User / Claude-User 等</div>
            </div>
          </div>
        </Card>
      </div>

      <Card title="エンジン × ブランドの言及率" sub="同じ質問セットに対する各AIの推薦状況。セルにマウスでサンプル数">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead>
              <tr>
                <th>エンジン</th>
                {stats.map((s, i) => (
                  <th key={s.key} className="text-center">
                    <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: ENTITY_COLORS[i] }} />
                    {s.name}
                    {s.type === "own" && "（自社）"}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.map((m) => (
                <tr key={m.e}>
                  <td className="font-medium">{ENGINE_LABELS[m.e]}</td>
                  {m.stats.map((s) => <HeatCell key={s.key} value={s.rate} n={s.n} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="競合比較" sub="横棒の目盛り線は95%信頼区間（サンプルが少ないほど広い）">
          <table className="tbl">
            <thead>
              <tr><th>ブランド</th><th>言及率</th><th>平均順位</th><th>サイト引用率</th><th>SoV</th></tr>
            </thead>
            <tbody>
              {stats.map((s, i) => (
                <tr key={s.key}>
                  <td className="font-medium">
                    <span className="mr-1.5 inline-block h-2 w-2 rounded-full" style={{ background: ENTITY_COLORS[i] }} />
                    {s.name}
                  </td>
                  <td><RateBar value={s.rate} ci={s.ci} color={ENTITY_COLORS[i]} /></td>
                  <td className="tabular-nums">{s.avgRank ? `${s.avgRank.toFixed(1)}位` : "—"}</td>
                  <td className="tabular-nums">{pct(s.citedRate)}</td>
                  <td className="tabular-nums">{pct(s.sov)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="引用元の構成（エンジン別）" sub="回答の出典URLの種類。第三者比率が高いエンジンは外部メディア対策が効く" right={<Link href={`/projects/${pid}/sources`} className="faint text-xs underline">引用元分析へ</Link>}>
          <StackedBars horizontal percent data={srcData} height={230} series={typeKeys.map((k) => ({ key: k, label: SOURCE_TYPE_LABELS[k as keyof typeof SOURCE_TYPE_LABELS], color: SOURCE_TYPE_COLORS[k] }))} />
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="競合に負けている質問（ボリューム順）" right={<Link href={`/projects/${pid}/prompts?status=competitor_only`} className="faint text-xs underline">すべて</Link>}>
          <table className="tbl">
            <tbody>
              {gaps.map((g) => (
                <tr key={g.promptId}>
                  <td>
                    <Link href={`/projects/${pid}/prompts/${g.promptId}`} className="hover:underline">{g.text}</Link>
                    <div className="faint mt-0.5 text-xs">{INTENT_LABELS[g.intent]} ・ 月間 {num(g.volume)} 検索</div>
                  </td>
                  <td className="whitespace-nowrap text-xs">
                    <StatusBadge kind={g.status === "competitor_only" ? "critical" : "warning"}>{PROMPT_STATUS_LABELS[g.status]}</StatusBadge>
                    <div className="faint mt-1">自社 {pct(g.ownRate)} / {g.bestCompetitor?.name} {pct(g.bestCompetitor?.rate)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="優先度の高い改善アクション" right={<Link href={`/projects/${pid}/actions`} className="faint text-xs underline">すべて</Link>}>
          <ul className="space-y-2">
            {topActions.map((a) => (
              <li key={a.id} className="flex items-start gap-2 text-sm">
                <span className="chip shrink-0">{ACTION_CATEGORIES[a.category] ?? a.category}</span>
                <span>{a.title}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <p className="faint text-xs">
        計測条件: 各社APIのWeb検索機能を有効化（国={p.country}）。ChatGPT等の消費者向けアプリとは、パーソナライズ・ログイン状態・モデル設定の違いで結果が異なる場合があります。
      </p>
    </div>
  );
}
