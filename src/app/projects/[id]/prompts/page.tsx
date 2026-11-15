import Link from "next/link";
import { ENGINE_LABELS, INTENT_LABELS, latestDoneRun, listPrompts, listTopics, getRun, doneRuns, type EngineId } from "@/lib/models";
import { loadDataset, promptRows, PROMPT_STATUS_LABELS, type PromptStatus } from "@/lib/analysis/metrics";
import { llmAvailable } from "@/lib/llm";
import { addPromptsAction, deletePromptAction, generatePromptsAction, importPromptsCsvAction, updatePromptAction } from "@/app/actions";
import { Card, HeatCell, num, PageHeader, pct, StatusBadge, TabLinks } from "@/components/ui";

const STATUS_KIND: Record<PromptStatus, "good" | "warning" | "critical" | "neutral"> = {
  own_only: "good", own_leads: "good", both: "warning", competitor_only: "critical", none: "neutral",
};

export default async function PromptsPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ status?: string; topic?: string; run?: string; tab?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const tab = sp.tab ?? "view";
  const base = `/projects/${pid}/prompts`;
  const topics = listTopics(pid);
  const runs = doneRuns(pid);
  const run = sp.run ? getRun(Number(sp.run)) : latestDoneRun(pid);
  const ds = run ? loadDataset(pid, [run.id]) : null;
  let rows = ds ? promptRows(pid, ds) : [];
  const engines = ds ? ([...new Set(ds.responses.map((r) => r.engine))] as EngineId[]) : [];
  const counts = rows.reduce<Record<string, number>>((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
  if (sp.status) rows = rows.filter((r) => r.status === sp.status);
  if (sp.topic) rows = rows.filter((r) => String(r.topicId) === sp.topic);
  rows.sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0));
  const q = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) u.set(k, v);
    return `${base}?${u.toString()}`;
  };

  return (
    <div>
      <PageHeader title="質問別の見え方" sub="AIに投げられそうな質問パターンごとに、自社と競合がどう扱われているか。" />
      <TabLinks
        active={tab}
        items={[
          { key: "view", label: "計測結果", href: `${base}` },
          { key: "manage", label: `質問パターンの管理（${listPrompts(pid).length}件）`, href: `${base}?tab=manage` },
        ]}
      />
      {tab === "manage" ? (
        <ManagePrompts pid={pid} topics={topics} />
      ) : (
        <Card>
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <Link href={q({ status: undefined })} className="chip" style={!sp.status ? { background: "var(--accent)", color: "#fff" } : {}}>すべて</Link>
            {(Object.keys(PROMPT_STATUS_LABELS) as PromptStatus[]).map((s) => (
              <Link key={s} href={q({ status: s })} className="chip" style={sp.status === s ? { background: "var(--accent)", color: "#fff" } : {}}>
                {PROMPT_STATUS_LABELS[s]} {counts[s] ?? 0}
              </Link>
            ))}
            <span className="faint mx-2">|</span>
            <form className="flex flex-wrap items-center gap-2">
              {sp.status && <input type="hidden" name="status" value={sp.status} />}
              <select name="topic" defaultValue={sp.topic ?? ""} className="input w-auto py-1">
                <option value="">全トピック</option>
                {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <select name="run" defaultValue={run?.id ?? ""} className="input w-auto py-1">
                {[...runs].reverse().map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
              <button className="btn-ghost">絞り込み</button>
            </form>
          </div>
          {!rows.length ? (
            <p className="muted py-8 text-center text-sm">該当する計測結果がありません。</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>質問</th>
                    <th>月間検索数</th>
                    {engines.map((e) => <th key={e} className="text-center">{ENGINE_LABELS[e]}</th>)}
                    <th>最も推薦される競合</th>
                    <th>判定</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.promptId}>
                      <td className="min-w-[280px]">
                        <Link href={`${base}/${r.promptId}?run=${run?.id}`} className="font-medium hover:underline">{r.text}</Link>
                        <div className="faint mt-0.5 text-xs">{INTENT_LABELS[r.intent] ?? r.intent} ・ 自社サイト引用 {pct(r.ownCitedRate)}</div>
                      </td>
                      <td className="tabular-nums text-xs">{num(r.volume)}</td>
                      {engines.map((e) => <HeatCell key={e} value={r.perEngine[e]?.ownRate ?? null} n={r.perEngine[e]?.n} />)}
                      <td className="whitespace-nowrap text-xs">{r.bestCompetitor && r.bestCompetitor.rate > 0 ? `${r.bestCompetitor.name} ${pct(r.bestCompetitor.rate)}` : "—"}</td>
                      <td><StatusBadge kind={STATUS_KIND[r.status]}>{PROMPT_STATUS_LABELS[r.status]}</StatusBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="faint mt-3 text-xs">セルの値 = そのエンジンで自社が言及された割合（{run?.samples}回試行中）。質問をクリックすると、各AIの回答・裏で投げた検索クエリ・引用元・出ない理由を確認できます。</p>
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
            <input name="count" type="number" defaultValue={30} min={5} max={100} className="input" />
            <button className="btn w-full justify-center">質問を生成して追加</button>
          </form>
        </Card>
        <Card title="手入力" sub="1行1質問">
          <form action={addPromptsAction} className="space-y-3">
            <input type="hidden" name="projectId" value={pid} />
            <textarea name="texts" rows={4} className="input" placeholder={"営業でよく聞かれる質問、サポートへの問い合わせ文面などをそのまま"} />
            <div className="flex gap-2">
              <select name="topicId" className="input">
                <option value="">トピックなし</option>
                {topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <select name="intent" className="input">
                {Object.entries(INTENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <button className="btn w-full justify-center">追加</button>
          </form>
        </Card>
        <Card title="CSV取込（ボリューム付き）" sub="text,keyword,volume,intent,topic">
          <form action={importPromptsCsvAction} className="space-y-3">
            <input type="hidden" name="projectId" value={pid} />
            <textarea name="csv" rows={4} className="input font-mono text-xs" placeholder={"勤怠管理のおすすめは？,勤怠管理 おすすめ,14800,recommend,勤怠管理"} />
            <input name="volume_source" className="input" placeholder="ボリュームの出典（例: キーワードプランナー 2026/11）" />
            <button className="btn w-full justify-center">取り込む</button>
          </form>
        </Card>
      </div>
      <Card title="登録済みの質問" sub="対応する検索キーワードの月間検索数を「質問のボリューム」の代理指標として使います（AIへの質問数そのものは公開されていないため）">
        <div className="overflow-x-auto">
          <table className="tbl">
            <thead><tr><th>質問</th><th>意図</th><th>対応キーワード</th><th>月間検索数</th><th>出典</th><th>計測</th><th /></tr></thead>
            <tbody>
              {prompts.map((p) => (
                <tr key={p.id}>
                  <td className="min-w-[260px] text-sm">{p.text}<div className="faint text-xs">{topics.find((t) => t.id === p.topic_id)?.name}</div></td>
                  <td colSpan={5}>
                    <form action={updatePromptAction} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="promptId" value={p.id} />
                      <select name="intent" defaultValue={p.intent} className="input w-24 py-1 text-xs">
                        {Object.entries(INTENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      <input name="keyword" defaultValue={p.keyword} className="input w-44 py-1 text-xs" />
                      <input name="volume" type="number" defaultValue={p.volume ?? ""} className="input w-24 py-1 text-xs" />
                      <input name="volume_source" defaultValue={p.volume_source} className="input w-32 py-1 text-xs" />
                      <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="active" defaultChecked={p.active} />有効</label>
                      <button className="btn-ghost py-1 text-xs">保存</button>
                    </form>
                  </td>
                  <td>
                    <form action={deletePromptAction}>
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="promptId" value={p.id} />
                      <button className="faint text-xs hover:underline">削除</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
