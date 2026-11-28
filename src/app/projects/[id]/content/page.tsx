import { PageCheckbox } from "@/components/mantine-page-parts";
import { Button, TextInput } from "@mantine/core";
import { Textarea } from "@mantine/core";
import { db } from "@/lib/db";
import { latestDoneRun } from "@/lib/models";
import { loadDataset, promptRows, PROMPT_STATUS_LABELS } from "@/lib/analysis/metrics";
import { llmAvailable } from "@/lib/llm";
import { wpConfigured } from "@/lib/wordpress";
import { deleteDraftAction, generateDraftAction, pushDraftAction, updateDraftAction } from "@/app/actions";
import { Card, PageHeader, pct } from "@/components/ui";
import { SubmitButton } from "@/components/submit";

interface Draft { id: number; kind: string; title: string; target: string; content: string; status: string; external_url: string | null; created_at: string }
const KIND: Record<string, string> = { faq: "FAQ", article: "比較・解説記事", rewrite: "既存ページ改善案" };
const STATUS: Record<string, string> = { draft: "下書き", approved: "承認済み", pushed: "CMSへ投入済み" };

export default async function ContentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  const run = latestDoneRun(pid);
  const gaps = run
    ? promptRows(pid, loadDataset(pid, [run.id]))
        .filter((r) => r.status === "competitor_only" || r.status === "none" || r.status === "both")
        .sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0))
    : [];
  const drafts = db().prepare("SELECT * FROM drafts WHERE project_id = ? ORDER BY id DESC").all(pid) as Draft[];
  const ai = llmAvailable();

  return (
    <div className="space-y-5">
      <PageHeader title="コンテンツ生成" sub="ギャップ（競合だけ推薦される／誰も推薦されない質問）を材料に、AIに引用されやすい構造の下書きを作ります。事実はプロジェクト設定の「ファクトシート」だけを使い、不明点は【要確認】で残します。" />
      <Card title="下書きを生成" sub={ai ? "生成には30秒〜2分ほどかかります" : "ANTHROPIC_API_KEY を設定すると利用できます"}>
        <form action={generateDraftAction} className="space-y-4">
          <input type="hidden" name="projectId" value={pid} />
          <div className="grid gap-3 md:grid-cols-3">
            <div>
              <label className="label">種類</label>
              <select name="kind" className="input">
                {Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="label">対象ページ / テーマ（任意）</label>
              <TextInput name="target" placeholder="例: https://example.com/pricing の改善 / 介護施設向け勤怠管理の解説" />
            </div>
          </div>
          <div>
            <label className="label">材料にする質問（計測結果の回答・検索クエリ・引用元を読み込みます）</label>
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border p-2" style={{ borderColor: "var(--border)" }}>
              {gaps.map((g, i) => (
                <div key={g.promptId}>
                  <PageCheckbox name="promptIds" value={g.promptId} defaultChecked={i < 3}>
                  <span>{g.text} <span className="faint text-xs">（{PROMPT_STATUS_LABELS[g.status]} ・ 自社 {pct(g.ownRate)} ・ 月間 {g.volume?.toLocaleString() ?? "—"}）</span></span>
                  </PageCheckbox>
                </div>
              ))}
              {!gaps.length && <p className="faint text-sm">ギャップのある質問はありません。</p>}
            </div>
          </div>
          <div>
            <label className="label">追加の材料（営業で繰り返し聞かれる質問、顧客の声、事例の要点など）</label>
            <Textarea name="notes" rows={3} />
          </div>
          <SubmitButton disabled={!ai} pending="生成中…">下書きを生成</SubmitButton>
        </form>
      </Card>

      {drafts.map((d) => (
        <Card key={d.id} title={d.title} sub={`${KIND[d.kind] ?? d.kind} ・ ${STATUS[d.status] ?? d.status} ・ ${d.created_at}`}
          right={d.external_url ? <a href={d.external_url} target="_blank" rel="noreferrer" className="faint text-xs underline">CMSで開く</a> : undefined}>
          <form action={updateDraftAction} className="space-y-2">
            <input type="hidden" name="projectId" value={pid} />
            <input type="hidden" name="draftId" value={d.id} />
            <TextInput name="title" defaultValue={d.title} />
            <Textarea name="content" defaultValue={d.content} rows={14} />
            <div className="flex flex-wrap items-center gap-2">
              <select name="status" defaultValue={d.status} className="input w-36 py-1.5">
                {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <Button variant="filled" type="submit">保存</Button>
              <Button variant="default" component="a" href={`data:text/markdown;charset=utf-8,${encodeURIComponent(d.content)}`} download={`draft-${d.id}.md`}>Markdownで保存</Button>
            </div>
          </form>
          <div className="mt-2 flex gap-3">
            <form action={pushDraftAction}>
              <input type="hidden" name="projectId" value={pid} />
              <input type="hidden" name="draftId" value={d.id} />
              <SubmitButton ghost disabled={!wpConfigured()} pending="投入中…">WordPressに下書き投入{wpConfigured() ? "" : "（未設定）"}</SubmitButton>
            </form>
            <form action={deleteDraftAction}>
              <input type="hidden" name="projectId" value={pid} />
              <input type="hidden" name="draftId" value={d.id} />
              <Button variant="light" color="red" type="submit">削除</Button>
            </form>
          </div>
        </Card>
      ))}
    </div>
  );
}
