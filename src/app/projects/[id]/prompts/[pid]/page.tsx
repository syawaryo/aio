import { PageAccordion } from "@/components/mantine-page-parts";
import { Button, Badge } from "@mantine/core";
import { DataTable } from "@/components/data-table";
import { notFound } from "next/navigation";
import { db, j } from "@/lib/db";
import { ENGINE_LABELS, entitiesFor, getPrompt, doneRuns, INTENT_LABELS, SOURCE_TYPE_LABELS, type EngineId, type SourceType } from "@/lib/models";
import { promptEngineViews } from "@/lib/diagnose";
import { llmAvailable, type Diagnosis } from "@/lib/llm";
import { ACTION_CATEGORIES } from "@/lib/actions";
import { diagnoseAction } from "@/app/actions";
import { Card, ENTITY_COLORS, num, PageHeader, pct, RateBar, StatusBadge, TabLinks } from "@/components/ui";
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
  const runs = doneRuns(pid);
  const latestRun = runs.at(-1);
  const run = sp.run ? runs.find((r) => r.id === Number(sp.run)) : latestRun;
  if (sp.run && !run) notFound();
  if (!run) return (
    <div className="space-y-5">
      <PageHeader title={prompt.text} sub="まだ完了した計測がありません。" />
      <Card title="回答の計測から始めましょう" sub="未計測のため、言及・引用・原因候補はまだ評価できません。">
        <Button variant="default" component="a" href={`/projects/${pid}/runs`}>計測を確認する</Button>
      </Card>
    </div>
  );
  const { views } = promptEngineViews(pid, prompt.id, [run.id]);
  const engine = sp.engine && views.find((v) => v.engine === sp.engine) ? sp.engine : views[0]?.engine;
  const view = views.find((v) => v.engine === engine);
  const reasons: { title: string; detail: string }[] = [];
  if (view?.n) {
    if (!view.sources.length) reasons.push({ title: "参照元の情報がありません", detail: "保存された回答にソース情報がありません。検索の有無や、学習データだけで回答したかは、この記録からは判定できません。" });
    else if (!view.sources.some((s) => s.type === "own")) reasons.push({ title: "返却ソースに自社URLがありません", detail: "質問に対応する自社ページがあるか、競合の明示引用と比較してください。検索順位やクローラー遮断が原因かは、サイト監査・ログで追加確認が必要です。" });
    else if (view.sources.filter((s) => s.type === "own").every((s) => !s.cited)) reasons.push({ title: "自社URLの明示引用が確認できません", detail: "自社URLは返却ソースに含まれています。回答の論点とページ内容を照合してください。読まれた範囲や、引用されない理由までは分かりません。" });
    if (view.competitorRates.some((c) => c.rate > view.ownRate)) reasons.push({ title: "自社より言及率の高い競合があります", detail: "同じ質問への回答で競合が挙げられる条件・機能・根拠を比較し、自社ページの情報不足や第三者情報の更新候補を探してください。" });
  }
  const entities = entitiesFor(pid);
  const names = entities.flatMap((e, i) => e.aliases.map((alias) => ({ alias, color: ENTITY_COLORS[i], own: e.type === "own" })));
  const diag = db()
    .prepare("SELECT result, created_at FROM diagnoses WHERE project_id = ? AND prompt_id = ? AND run_id = ? ORDER BY id DESC LIMIT 1")
    .get(pid, prompt.id, run.id) as { result: string; created_at: string } | undefined;
  const diagnosis = diag ? j<z.infer<typeof Diagnosis> | null>(diag.result, null) : null;
  const base = `/projects/${pid}/prompts/${prompt.id}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title={prompt.text}
        sub={<>{INTENT_LABELS[prompt.intent]} ・ キーワード「{prompt.keyword || "—"}」 月間検索量 {num(prompt.volume)}（出典: {prompt.volume_source || "未設定"}）。AIで質問された実数ではありません。</>}
        right={<Button variant="default" component="a" href={`/projects/${pid}/prompts?run=${run.id}${engine ? `&engine=${encodeURIComponent(engine)}` : ""}`}>← 質問一覧</Button>}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="muted text-sm">回答・引用を確認し、原因候補を検討して、改善につなげます。</p>
        <form action={base} className="flex flex-wrap items-center gap-2">
          <label htmlFor="prompt-run" className="text-sm font-medium">計測</label>
          <select id="prompt-run" name="run" defaultValue={run.id} className="input max-w-64" aria-label="表示する計測">
            {[...runs].reverse().map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
          {engine && <input type="hidden" name="engine" value={engine} />}
          <Button variant="filled" type="submit" size="xs">切り替え</Button>
        </form>
      </div>

      {!views.length && (
        <Card title="この質問の回答データがありません" sub="この計測では成功した回答が保存されていません。未計測・失敗を、言及なしや引用なしとして評価しません。">
          <Button variant="default" component="a" href={`/projects/${pid}/runs`}>計測履歴を確認</Button>
        </Card>
      )}
      {!!views.length && <p className="faint text-sm">成功した回答のみを集計しています。未計測・失敗した回答は含まれません。</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        {views.map((v) => (
          <Card key={v.engine} title={ENGINE_LABELS[v.engine as EngineId]} sub={`${v.n}件の回答に基づく言及率`}>
            <div className="mt-2 text-sm">自社</div>
            <RateBar value={v.ownRate} color="var(--s1)" />
            <div className="mt-1 text-sm">{v.competitorRates[0]?.name ?? "競合"}</div>
            <RateBar value={v.competitorRates[0]?.rate ?? 0} color="var(--s2)" />
          </Card>
        ))}
      </div>

      {view && (
        <>
          <TabLinks active={engine!} items={views.map((v) => ({ key: v.engine, label: ENGINE_LABELS[v.engine as EngineId], href: `${base}?run=${run.id}&engine=${v.engine}` }))} />
          <Card title={`1. 回答の原文 · ${ENGINE_LABELS[view.engine as EngineId]}`} sub={`${view.n}件の保存済み回答。ハイライトは登録した自社・競合名です。回答の揺れを試行ごとに確認できます。`}>
            <PageAccordion defaultActiveKey={view.samples.length ? [String(view.samples[0].responseId)] : []} items={view.samples.map((s, i) => ({
              key: String(s.responseId),
              label: <>
                    <span className="faint text-sm">試行{i + 1}:</span>
                    {s.mentions.length ? s.mentions.map((m) => <Badge key={m.name} color={m.own ? "cyan" : "gray"} className="ml-2">{m.rank}位 {m.name}</Badge>) : <Badge color="gray" className="ml-2">登録ブランドの言及なし</Badge>}
                  </>,
              children: <div className="whitespace-pre-wrap break-words leading-7"><Highlight text={s.answer} names={names} /></div>,
            }))} />
          </Card>
          <div className="grid gap-5 xl:grid-cols-3">
            <Card className="xl:col-span-2 xl:order-1" title="2. 引用URLと返却ソース" sub="明示引用は回答の出典として記録されたURL。返却ソースはAPIが返したソース情報で、本文を読んだ・使わなかったことを意味しません。">
              <div className="max-h-[360px] overflow-y-auto">
                <DataTable columns={[
                  { key: "url", title: "URL", width: 420 }, { key: "type", title: "種別" },
                  { key: "cited", title: "明示引用" }, { key: "retrieved", title: "返却ソース" },
                ]} rows={view.sources.map((s) => ({ key: s.url, cells: {
                  url: <><a href={s.url} target="_blank" rel="noreferrer" className="break-all underline">{s.url}</a><div className="muted mt-1 break-words">{s.title}</div></>,
                  type: <Badge>{SOURCE_TYPE_LABELS[s.type as SourceType]}</Badge>,
                  cited: s.cited, retrieved: s.retrieved,
                } }))} />
                {!view.sources.length && <p className="muted mt-3">ソース情報は保存されていません。引用されなかったとは断定できません。</p>}
              </div>
            </Card>
            <Card className="xl:order-2" title="補足：返却された検索クエリ" sub="保存された検索クエリ。検索順位や全ての検索行動を示すものではありません。">
              {view.searchQueries.length ? (
                <ul className="space-y-1.5 text-sm">
                  {view.searchQueries.map((q) => (
                    <li key={q.q} className="flex justify-between gap-2">
                      <span>{q.q}</span>
                      <span className="faint text-sm tabular-nums">{q.count}/{view.n}回</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted text-sm">検索クエリの記録がありません。非公開・未取得・検索なしの区別はこのデータだけではできません。</p>
              )}
            </Card>
          </div>
          <Card title="競合の出方（このエンジン）">
            <DataTable columns={[{ key: "brand", title: "ブランド" }, { key: "rate", title: "言及率", width: 240 }, { key: "rank", title: "平均順位" }]}
              rows={[
                { key: "own", cells: { brand: "自社", rate: <RateBar value={view.ownRate} />, rank: "—" } },
                ...view.competitorRates.map((c, i) => ({ key: `competitor-${i}`, cells: { brand: c.name, rate: <RateBar value={c.rate} color="var(--s2)" />, rank: c.avgRank ? `${c.avgRank.toFixed(1)}位` : "—" } })),
              ]} />
            <p className="faint mt-2 text-sm">言及率 {pct(view.ownRate)} は {view.n} 回の試行に基づく推定値です。</p>
          </Card>
        </>
      )}
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="3. 証拠から検討する原因候補" sub={view ? `${ENGINE_LABELS[view.engine as EngineId]}の保存済み回答に基づく候補です。原因の断定ではありません。` : "評価できる回答がありません。"}>
          {reasons.length ? (
            <ul className="space-y-2 text-sm">
              {reasons.map((r, i) => (
                <li key={i} className="flex gap-2">
                  <StatusBadge kind="neutral">要確認</StatusBadge>
                  <div><p className="font-medium">{r.title}</p><p className="muted mt-1 leading-relaxed">{r.detail}</p></div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted text-sm">{view?.n ? "現在の観測範囲では原因候補を絞れません。十分に推薦されていることや、改善不要であることを示すものではありません。" : "この計測には評価できる回答がありません。未計測や失敗の状態を計測履歴で確認してください。"}</p>
          )}
        </Card>
        <Card
          title="4. 改善案を作る"
          sub={diag ? `この計測のAI診断: ${diag.created_at}` : "Claudeで全モデルの記録から改善案を作り、アクションに追加します。内容を確認してから実施してください。"}
          right={
            <form action={diagnoseAction}>
              <input type="hidden" name="projectId" value={pid} />
              <input type="hidden" name="promptId" value={prompt.id} />
              <SubmitButton disabled={!llmAvailable() || !views.length || run.id !== latestRun?.id} pending="診断中…">{diag ? "改善案を更新" : "改善案を作成"}</SubmitButton>
            </form>
          }
        >
          {!llmAvailable() && <p className="faint mb-2 text-sm">AI診断が未接続です。設定から接続すると利用できます。</p>}
          {run.id !== latestRun?.id && <p className="muted mb-3 text-sm">改善案の作成は最新の完了計測が対象です。上の計測選択で最新に切り替えてください。</p>}
          {diagnosis ? (
            <div className="space-y-3 text-sm">
              <p>{diagnosis.summary}</p>
              <ul className="space-y-2">
                {diagnosis.reasons.map((r, i) => (
                  <li key={i}>
                    <div className="font-semibold">{r.title} <Badge color="gray">AI推定の確度 {r.confidence}</Badge></div>
                    <div className="muted">{r.detail}</div>
                    <div className="faint text-sm">根拠: {r.evidence}</div>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="faint text-sm">打ち手 {diagnosis.actions.length}件を追加済み</span>
                <Button variant="default" component="a" href={`/projects/${pid}/actions`}>改善アクションを確認 →</Button>
              </div>
              <ul className="space-y-1">
                {diagnosis.actions.map((a, i) => (
                  <li key={i} className="flex gap-2"><Badge color="gray" className="shrink-0">{ACTION_CATEGORIES[a.category] ?? a.category}</Badge>{a.title}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="muted text-sm">この計測は未診断です。上の回答と引用先を確認してから改善案を作成できます。</p>
          )}
        </Card>
      </div>


    </div>
  );
}
