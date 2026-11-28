import { Button, TextInput, Badge } from "@mantine/core";
import { Textarea } from "@mantine/core";
import Link from "next/link";
import { ENGINE_LABELS, INTENT_LABELS, listPrompts, listTopics, doneRuns, type EngineId } from "@/lib/models";
import { ek, loadDataset, promptRows, PROMPT_STATUS_LABELS, type PromptStatus } from "@/lib/analysis/metrics";
import { llmAvailable } from "@/lib/llm";
import { addPromptsAction, deletePromptAction, generatePromptsAction, importPromptsCsvAction, updatePromptAction } from "@/app/actions";
import { Card, num, PageHeader, pct, StatusBadge, TabLinks } from "@/components/ui";
import { DataTable } from "@/components/data-table";
import { EvidenceTrigger } from "@/components/evidence-trigger";

const STATUS_KIND: Record<PromptStatus, "good" | "warning" | "critical" | "neutral"> = {
  own_only: "good", own_leads: "good", both: "warning", competitor_only: "critical", none: "neutral",
};

export default async function PromptsPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; topic?: string; run?: string; tab?: string; q?: string; sort?: string; engine?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const tab = sp.tab === "manage" ? "manage" : "view";
  const base = `/projects/${pid}/prompts`;
  const topics = listTopics(pid);
  const runs = doneRuns(pid);
  // Resolve only completed runs belonging to this project, including URL-supplied IDs.
  const run = sp.run ? runs.find((r) => String(r.id) === sp.run) : runs.at(-1);
  const invalidRun = Boolean(sp.run && !run);
  const runDataset = run ? loadDataset(pid, [run.id]) : null;
  const availableEngines = runDataset ? [...new Set(runDataset.responses.map((r) => r.engine))] : [];
  const engine = availableEngines.find((e) => e === sp.engine) ?? "";
  const ds = runDataset && engine ? { ...runDataset, responses: runDataset.responses.filter((r) => r.engine === engine) } : runDataset;
  const allRows = ds ? promptRows(pid, ds) : [];
  const ownEntity = ds?.entities.find(e => e.type === 'own');
  let rows = [...allRows];
  const engines = ds ? ([...new Set(ds.responses.map((r) => r.engine))] as EngineId[]) : [];
  const counts = allRows.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
  const status = sp.status && Object.hasOwn(PROMPT_STATUS_LABELS, sp.status) ? sp.status : "";
  const topic = topics.some((t) => String(t.id) === sp.topic) ? sp.topic : "";
  const query = (sp.q ?? "").trim();
  const sort = sp.sort === "gap" || sp.sort === "citation" ? sp.sort : "volume";
  if (status) rows = rows.filter((r) => r.status === status);
  if (topic) rows = rows.filter((r) => String(r.topicId) === topic);
  if (query) {
    const needle = query.normalize("NFKC").toLocaleLowerCase("ja-JP");
    rows = rows.filter((r) => r.text.normalize("NFKC").toLocaleLowerCase("ja-JP").includes(needle));
  }
  rows.sort((a, b) => {
    const order = sort === "gap" ? ((b.bestCompetitor?.rate ?? 0) - b.ownRate) - ((a.bestCompetitor?.rate ?? 0) - a.ownRate)
      : sort === "citation" ? a.ownCitedRate - b.ownCitedRate
      : (b.volume ?? -1) - (a.volume ?? -1);
    return order || a.promptId - b.promptId;
  });
  const hasFilters = Boolean(query || status || topic);
  const href = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ q: query, status, topic, sort, engine, run: sp.run, tab, ...o })) if (v) u.set(k, v);
    return `${base}?${u.toString()}`;
  };

  return (
    <div>
      <PageHeader title="質問・競合比較" sub="気になる質問を選び、回答・引用元・改善の仮説を確認しましょう。検索数は関連キーワードの代理指標で、AIへの質問数ではありません。" />
      <TabLinks
        active={tab}
        items={[
          { key: "view", label: "計測結果", href: href({ tab: "view" }) },
          { key: "manage", label: `質問パターンの管理（${listPrompts(pid).length}件）`, href: href({ tab: "manage" }) },
        ]}
      />
      {tab === "manage" ? (
        <ManagePrompts pid={pid} topics={topics} />
      ) : (
        <Card>
          <form action={base} method="get" className="space-y-4">
            <input type="hidden" name="tab" value="view" />
            <div className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <label className="min-w-0 sm:col-span-2 xl:col-span-3">
                <span className="label">質問を検索</span>
                <TextInput name="q" type="search" defaultValue={query} placeholder="料金、比較、サポートなど" />
              </label>
              <label className="min-w-0">
                <span className="label">計測回</span>
                <select name="run" defaultValue={invalidRun ? sp.run : run?.id ?? ""} className="input">
                  {invalidRun && <option value={sp.run}>指定した計測は利用できません</option>}
                  {!runs.length && !invalidRun && <option value="">計測データなし</option>}
                  {[...runs].reverse().map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="label">検索モデル</span>
                <select name="engine" defaultValue={engine} className="input">
                  <option value="">すべてのモデル</option>
                  {availableEngines.map((e) => <option key={e} value={e}>{ENGINE_LABELS[e]}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="label">判定</span>
                <select name="status" defaultValue={status} className="input">
                  <option value="">すべての判定（{allRows.length}）</option>
                  {(Object.keys(PROMPT_STATUS_LABELS) as PromptStatus[]).map((s) => <option key={s} value={s}>{PROMPT_STATUS_LABELS[s]}（{counts[s] ?? 0}）</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="label">トピック</span>
                <select name="topic" defaultValue={topic} className="input">
                <option value="">全トピック</option>
                {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </label>
              <label className="min-w-0">
                <span className="label">並び順</span>
                <select name="sort" defaultValue={sort} className="input">
                  <option value="volume">関連キーワード検索数が多い順</option>
                  <option value="gap">競合との言及率の差が大きい順</option>
                  <option value="citation">自社サイト引用率が低い順</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="filled" type="submit">条件を適用</Button>
              {hasFilters && <Button variant="default" component="a" href={href({ q: undefined, status: undefined, topic: undefined })}>絞り込みを解除</Button>}
            </div>
          </form>
          <div className="my-5 flex flex-wrap items-center justify-between gap-2 border-t pt-4" style={{ borderColor: "var(--border)" }}>
            <div className="flex items-center gap-2"><Badge>{rows.length}件</Badge><span className="faint text-sm">計測済み {allRows.length}件中</span></div>
            {run && <span className="faint text-sm">{run.label} · {engine ? ENGINE_LABELS[engine] : "全モデル"} · 各質問 {run.samples}回試行</span>}
          </div>
          {!rows.length ? (
            <div className="py-10 text-center">
              <h2 className="h2">{invalidRun ? "指定した計測データを表示できません" : !runs.length ? "まだ計測データがありません" : allRows.length ? "条件に一致する質問がありません" : "この計測には質問の結果がありません"}</h2>
              <p className="muted mx-auto mt-2 max-w-lg text-sm">{invalidRun ? "このプロジェクトで完了した計測を選択してください。" : !runs.length ? "質問を登録し、計測を実行すると自社・競合の回答を比較できます。" : allRows.length ? "検索語を短くするか、判定・トピックの絞り込みを解除してください。" : "計測履歴から実行状況を確認するか、質問を追加してください。"}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                {invalidRun ? <Button variant="default" component="a" href={href({ run: undefined })}>最新の計測を表示</Button>
                  : allRows.length ? <Button variant="default" component="a" href={href({ q: undefined, status: undefined, topic: undefined })}>絞り込みを解除</Button>
                  : <><Button variant="default" component="a" href={`/projects/${pid}/runs`}>計測・履歴を確認</Button><Button variant="default" component="a" href={href({ tab: "manage" })}>質問を登録</Button></>}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <DataTable columns={[
                { key: "question", title: "質問", width: 340 },
                { key: "volume", title: <>関連キーワード月間検索数<br />（代理指標）</> },
                ...engines.map((e) => ({ key: e, title: ENGINE_LABELS[e] })),
                { key: "competitor", title: "最も言及される競合" },
                { key: "status", title: "判定" },
              ]} rows={rows.map((r) => ({ key: r.promptId, cells: {
                question: <><Link href={`${base}/${r.promptId}?run=${run?.id}${engine ? `&engine=${encodeURIComponent(engine)}` : ""}`}>{r.text}</Link><div className="muted mt-1">{INTENT_LABELS[r.intent] ?? r.intent} ・ 自社サイト引用 {pct(r.ownCitedRate)}</div></>,
                volume: num(r.volume),
                ...Object.fromEntries(engines.map((e) => [e, <EvidenceTrigger key={e} projectId={pid} selection={{ runId: run!.id, engine: e, promptId: r.promptId, entityKey: ownEntity ? ek(ownEntity) : undefined, kind: 'mention', title: `${ENGINE_LABELS[e]} · ${r.text}` }}>{pct(r.perEngine[e]?.ownRate)}</EvidenceTrigger>])),
                competitor: r.bestCompetitor && r.bestCompetitor.rate > 0 ? <EvidenceTrigger projectId={pid} selection={{ runId: run!.id, engine: engine || 'all', promptId: r.promptId, entityKey: ds?.entities.find(e => e.name === r.bestCompetitor?.name) ? ek(ds.entities.find(e => e.name === r.bestCompetitor?.name)!) : undefined, kind: 'mention', title: `競合言及 · ${r.text}` }}>{r.bestCompetitor.name} {pct(r.bestCompetitor.rate)}</EvidenceTrigger> : "—",
                status: <StatusBadge kind={STATUS_KIND[r.status]}>{PROMPT_STATUS_LABELS[r.status]}</StatusBadge>,
              } }))} />
              <p className="faint mt-3 text-sm">セルはそのエンジンで自社が言及された割合です。質問を選ぶと、回答・検索クエリ・引用元と改善の仮説を確認できます。</p>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

function ManagePrompts({ pid, topics }: { pid: number; topics: { id: number; name: string }[] }) {
  const prompts = listPrompts(pid);
  const ai = llmAvailable();
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="自動生成" sub="ブランド・競合・トピックから質問パターンを作る">
          <form action={generatePromptsAction} className="space-y-3">
            <input type="hidden" name="projectId" value={pid} />
            <select name="mode" className="input" defaultValue={ai ? "ai" : "template"}>
              <option value="ai" disabled={!ai}>AI生成（Claude）{ai ? "" : " ※APIキー未設定"}</option>
              <option value="template">テンプレート生成</option>
            </select>
            <TextInput name="count" type="number" defaultValue={30} min={5} max={100} />
            <Button variant="filled" type="submit" className="w-full">質問を生成して追加</Button>
          </form>
        </Card>
        <Card title="手入力" sub="1行1質問">
          <form action={addPromptsAction} className="space-y-3">
            <input type="hidden" name="projectId" value={pid} />
            <Textarea name="texts" rows={4} placeholder={"営業でよく聞かれる質問、サポートへの問い合わせ文面などをそのまま"} />
            <div className="flex gap-2">
              <select name="topicId" className="input">
                <option value="">トピックなし</option>
                {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <select name="intent" className="input">
                {Object.entries(INTENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <Button variant="filled" type="submit" className="w-full">追加</Button>
          </form>
        </Card>
        <Card title="CSV取込（ボリューム付き）" sub="text,keyword,volume,intent,topic">
          <form action={importPromptsCsvAction} className="space-y-3">
            <input type="hidden" name="projectId" value={pid} />
            <Textarea name="csv" rows={4} className="font-mono text-sm" placeholder={"勤怠管理のおすすめは？,勤怠管理 おすすめ,14800,recommend,勤怠管理"} />
            <TextInput name="volume_source" placeholder="ボリュームの出典（例: キーワードプランナー 2026/11）" />
            <Button variant="filled" type="submit" className="w-full">取り込む</Button>
          </form>
        </Card>
      </div>
      <Card title="登録済みの質問" sub="対応する検索キーワードの月間検索数を「質問のボリューム」の代理指標として使います（AIへの質問数そのものは公開されていないため）">
        <div className="overflow-x-auto">
          <DataTable columns={[{ key: "question", title: "質問", width: 300 }, { key: "settings", title: "質問の設定", width: 640 }, { key: "delete", title: "削除" }]}
            rows={prompts.map((p) => ({ key: p.id, cells: {
              question: <>{p.text}<div className="muted">{topics.find((t) => t.id === p.topic_id)?.name}</div></>,
              settings:
                    <form action={updatePromptAction} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="promptId" value={p.id} />
                      <select name="intent" aria-label="質問の意図" defaultValue={p.intent} className="input w-24">
                        {Object.entries(INTENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <TextInput name="keyword" aria-label="対応キーワード" placeholder="対応キーワード" defaultValue={p.keyword} style={{ width: 170 }} />
                      <TextInput name="volume" aria-label="月間検索数" placeholder="月間検索数" type="number" defaultValue={p.volume ?? ""} style={{ width: 100 }} />
                      <TextInput name="volume_source" aria-label="検索数の出典" placeholder="検索数の出典" defaultValue={p.volume_source} style={{ width: 150 }} />
                      <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="active" defaultChecked={p.active} />有効</label>
                      <Button variant="filled" type="submit" size="xs">保存</Button>
                    </form>,
              delete:
                    <form action={deletePromptAction}>
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="promptId" value={p.id} />
                      <Button variant="light" type="submit" color="red" size="xs">削除</Button>
                    </form>,
            } }))} />
        </div>
      </Card>
    </div>
  );
}
