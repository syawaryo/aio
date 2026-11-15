import Link from "next/link";
import { notFound } from "next/navigation";
import { db, j } from "@/lib/db";
import { ENGINE_LABELS, entitiesFor, getPrompt, getRun, INTENT_LABELS, latestDoneRun, SOURCE_TYPE_LABELS, type EngineId, type SourceType } from "@/lib/models";
import { promptEngineViews, ruleReasons } from "@/lib/diagnose";
import { llmAvailable, type Diagnosis } from "@/lib/llm";
import { ACTION_CATEGORIES } from "@/lib/actions";
import { diagnoseAction } from "@/app/actions";
import { Card, ENTITY_COLORS, num, PageHeader, pct, RateBar, SOURCE_TYPE_COLORS, StatusBadge, TabLinks } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import type { z } from "zod/v4";

function Highlight({ text, names }: { text: string; names: { alias: string; color: string; own: boolean }[] }) {
  const sorted = [...names].sort((a, b) => b.alias.length - a.alias.length);
  if (!sorted.length) return <>{text}</>;
  const re = new RegExp(`(${sorted.map((n) => n.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return (
    <>
      {text.split(re).map((part, i) => {
        const hit = sorted.find((n) => n.alias.toLowerCase() === part.toLowerCase());
        return hit ? (
          <mark key={i} className="rounded px-0.5 font-semibold" style={{ background: "transparent", boxShadow: `inset 0 -0.45em 0 color-mix(in srgb, ${hit.color} 35%, transparent)`, color: "var(--text)" }}>
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        );
      })}
    </>
  );
}

export default async function PromptDetail({ params, searchParams }: {
  params: Promise<{ id: string; pid: string }>;
  searchParams: Promise<{ run?: string; engine?: string }>;
}) {
  const { id, pid: promptIdStr } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const prompt = getPrompt(Number(promptIdStr));
  if (!prompt || prompt.project_id !== pid) notFound();
  const run = sp.run ? getRun(Number(sp.run)) : latestDoneRun(pid);
  if (!run) return <p className="muted">計測データがありません。</p>;
  const { views } = promptEngineViews(pid, prompt.id, [run.id]);
  const reasons = ruleReasons(views);
  const engine = sp.engine && views.find((v) => v.engine === sp.engine) ? sp.engine : views[0]?.engine;
  const view = views.find((v) => v.engine === engine);
  const entities = entitiesFor(pid);
  const names = entities.flatMap((e, i) => e.aliases.map((alias) => ({ alias, color: ENTITY_COLORS[i], own: e.type === "own" })));
  const diag = db()
    .prepare("SELECT result, created_at FROM diagnoses WHERE prompt_id = ? ORDER BY id DESC LIMIT 1")
    .get(prompt.id) as { result: string; created_at: string } | undefined;
  const diagnosis = diag ? j<z.infer<typeof Diagnosis> | null>(diag.result, null) : null;
  const base = `/projects/${pid}/prompts/${prompt.id}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={prompt.text}
        sub={<>{INTENT_LABELS[prompt.intent]} ・ 対応キーワード「{prompt.keyword || "—"}」 月間 {num(prompt.volume)} 検索（{prompt.volume_source || "未設定"}） ・ 計測: {run.label}</>}
        right={<Link href={`/projects/${pid}/prompts`} className="btn-ghost">← 一覧</Link>}
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {views.map((v) => (
          <Link key={v.engine} href={`${base}?run=${run.id}&engine=${v.engine}`} className="card !p-4" style={v.engine === engine ? { boxShadow: "0 0 0 2px var(--accent)" } : {}}>
            <div className="text-sm font-bold">{ENGINE_LABELS[v.engine as EngineId]}</div>
            <div className="mt-2 text-xs">自社</div>
            <RateBar value={v.ownRate} color="var(--s1)" />
            <div className="mt-1 text-xs">{v.competitorRates[0]?.name ?? "競合"}</div>
            <RateBar value={v.competitorRates[0]?.rate ?? 0} color="var(--s2)" />
          </Link>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="出ない理由（データからの自動判定）" sub="検索クエリ・取得URL・引用URL・競合の出方から機械的に推定">
          {reasons.length ? (
            <ul className="space-y-2 text-sm">
              {reasons.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <StatusBadge kind={r.level === "high" ? "critical" : r.level === "medium" ? "warning" : "neutral"}>{r.level === "high" ? "重要" : r.level === "medium" ? "注意" : "参考"}</StatusBadge>
                  <span>{r.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted text-sm">この質問では自社が十分に推薦されています。</p>
          )}
        </Card>
        <Card
          title="AI診断（Claude）"
          sub={diag ? `最終診断: ${diag.created_at}` : "全エンジンの回答・検索クエリ・引用元を読ませて、原因と打ち手を出します"}
          right={
            <form action={diagnoseAction}>
              <input type="hidden" name="projectId" value={pid} />
              <input type="hidden" name="promptId" value={prompt.id} />
              <SubmitButton disabled={!llmAvailable()} pending="診断中…">{diag ? "再診断" : "診断する"}</SubmitButton>
            </form>
          }
        >
          {!llmAvailable() && <p className="faint mb-2 text-xs">ANTHROPIC_API_KEY を設定すると利用できます。</p>}
          {diagnosis ? (
            <div className="space-y-3 text-sm">
              <p>{diagnosis.summary}</p>
              <ul className="space-y-2">
                {diagnosis.reasons.map((r, i) => (
                  <li key={i}>
                    <div className="font-semibold">{r.title} <span className="chip ml-1">確度 {r.confidence}</span></div>
                    <div className="muted">{r.detail}</div>
                    <div className="faint text-xs">根拠: {r.evidence}</div>
                  </li>
                ))}
              </ul>
              <div className="faint text-xs">打ち手 {diagnosis.actions.length}件は「改善アクション」に追加済み</div>
              <ul className="space-y-1">
                {diagnosis.actions.map((a, i) => (
                  <li key={i} className="flex gap-2"><span className="chip shrink-0">{ACTION_CATEGORIES[a.category] ?? a.category}</span>{a.title}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted text-sm">未診断</p>
          )}
        </Card>
      </div>

      {view && (
        <>
          <TabLinks active={engine!} items={views.map((v) => ({ key: v.engine, label: ENGINE_LABELS[v.engine as EngineId], href: `${base}?run=${run.id}&engine=${v.engine}` }))} />
          <div className="grid gap-5 xl:grid-cols-3">
            <Card title="AIが裏で投げた検索クエリ" sub="クエリファンアウト。このクエリで自社ページが上位にあるかが勝負">
              {view.searchQueries.length ? (
                <ul className="space-y-1.5 text-sm">
                  {view.searchQueries.map((q) => (
                    <li key={q.q} className="flex justify-between gap-2">
                      <span>{q.q}</span>
                      <span className="faint text-xs tabular-nums">{q.count}/{view.n}回</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted text-sm">このエンジンは検索クエリを公開していません（または検索せずに回答）。</p>
              )}
            </Card>
            <Card className="xl:col-span-2" title="取得・引用されたURL" sub="引用=回答の出典に使われた / 取得のみ=検索で読んだが使われなかった">
              <div className="max-h-[360px] overflow-y-auto">
                <table className="tbl">
                  <thead><tr><th>URL</th><th>種別</th><th className="text-right">引用</th><th className="text-right">取得</th></tr></thead>
                  <tbody>
                    {view.sources.map((s) => (
                      <tr key={s.url}>
                        <td className="max-w-[420px] truncate text-xs"><a href={s.url} target="_blank" rel="noreferrer" className="hover:underline">{s.url}</a><div className="faint">{s.title}</div></td>
                        <td><span className="chip"><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: SOURCE_TYPE_COLORS[s.type] }} />{SOURCE_TYPE_LABELS[s.type as SourceType]}</span></td>
                        <td className="text-right tabular-nums text-xs">{s.cited}</td>
                        <td className="text-right tabular-nums text-xs">{s.retrieved}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
          <Card title={`回答サンプル（${view.n}回分）`} sub="ハイライト = 自社・競合の言及。同じ質問でも回答は毎回変わるため複数回計測しています">
            <div className="grid gap-4 lg:grid-cols-3">
              {view.samples.map((s, i) => (
                <div key={s.responseId} className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
                  <div className="mb-2 flex flex-wrap gap-1">
                    <span className="faint text-xs">試行{i + 1}:</span>
                    {s.mentions.length ? s.mentions.map((m) => <span key={m.name} className="chip">{m.rank}位 {m.name}</span>) : <span className="chip">言及なし</span>}
                  </div>
                  <div className="prose-answer max-h-80 overflow-y-auto"><Highlight text={s.answer.replace(/\*\*(.+?)\*\*/g, "$1")} names={names} /></div>
                </div>
              ))}
            </div>
          </Card>
          <Card title="競合の出方（このエンジン）">
            <table className="tbl">
              <thead><tr><th>ブランド</th><th>言及率</th><th>平均順位</th></tr></thead>
              <tbody>
                <tr><td className="font-medium">自社</td><td><RateBar value={view.ownRate} /></td><td /></tr>
                {view.competitorRates.map((c) => (
                  <tr key={c.name}><td>{c.name}</td><td><RateBar value={c.rate} color="var(--s2)" /></td><td className="tabular-nums text-xs">{c.avgRank ? `${c.avgRank.toFixed(1)}位` : "—"}</td></tr>
                ))}
              </tbody>
            </table>
            <p className="faint mt-2 text-xs">言及率 {pct(view.ownRate)} は {view.n} 回の試行に基づく推定値です。</p>
          </Card>
        </>
      )}
    </div>
  );
}
