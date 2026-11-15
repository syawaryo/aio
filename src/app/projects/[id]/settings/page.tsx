import { getProject, listCompetitors, listTopics } from "@/lib/models";
import { addCompetitorAction, addTopicAction, deleteCompetitorAction, deleteProjectAction, updateProjectAction } from "@/app/actions";
import { Card, PageHeader } from "@/components/ui";
import Link from "next/link";

export default async function SettingsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const p = getProject(pid)!;
  const comps = listCompetitors(pid);
  const topics = listTopics(pid);
  return (
    <div className="space-y-5">
      <PageHeader title="プロジェクト設定" />
      {sp.created && (
        <div className="card text-sm">
          作成しました。次は <b>ファクトシート</b> を入力し（誤情報チェックとコンテンツ生成に使います）、
          <Link href={`/projects/${pid}/prompts?tab=manage`} className="underline">質問パターンを登録</Link> →
          <Link href={`/projects/${pid}/runs`} className="underline">計測を実行</Link> してください。
        </div>
      )}
      <Card title="基本情報">
        <form action={updateProjectAction} className="space-y-4">
          <input type="hidden" name="projectId" value={pid} />
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="label">プロジェクト名</label><input name="name" defaultValue={p.name} className="input" /></div>
            <div><label className="label">ブランド名</label><input name="brand_name" defaultValue={p.brand_name} className="input" /></div>
            <div><label className="label">表記ゆれ・別名（カンマ区切り）</label><input name="brand_aliases" defaultValue={p.brand_aliases.join(", ")} className="input" /></div>
            <div><label className="label">自社ドメイン（カンマ区切り）</label><input name="own_domains" defaultValue={p.own_domains.join(", ")} className="input" /></div>
            <div><label className="label">カテゴリ</label><input name="category" defaultValue={p.category} className="input" /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">対象国</label><input name="country" defaultValue={p.country} className="input" /></div>
              <div><label className="label">GA4 プロパティID</label><input name="ga4_property_id" defaultValue={p.ga4_property_id} className="input" placeholder="123456789" /></div>
            </div>
          </div>
          <div><label className="label">サービス概要</label><textarea name="description" defaultValue={p.description} rows={2} className="input" /></div>
          <div>
            <label className="label">ファクトシート（正しい料金・機能・実績など。誤情報チェックと下書き生成の唯一の根拠になります）</label>
            <textarea name="facts" defaultValue={p.facts} rows={8} className="input font-mono text-xs" placeholder={"- 料金: 1ユーザー月額300円（税抜）\n- 無料トライアル: 30日間\n- 導入社数: 2,400社（2026年10月時点）"} />
          </div>
          <button className="btn">保存（言及判定を再計算）</button>
        </form>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="競合" sub="社名の表記ゆれとドメインを登録すると、回答中の言及・引用元の判定に使われます">
          <table className="tbl mb-4">
            <tbody>
              {comps.map((c) => (
                <tr key={c.id}>
                  <td className="font-medium">{c.name}<div className="faint text-xs">{c.aliases.join(", ")}</div></td>
                  <td className="text-xs">{c.domains.join(", ")}</td>
                  <td>
                    <form action={deleteCompetitorAction}>
                      <input type="hidden" name="projectId" value={pid} />
                      <input type="hidden" name="competitorId" value={c.id} />
                      <button className="faint text-xs underline">削除</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <form action={addCompetitorAction} className="grid gap-2 sm:grid-cols-4">
            <input type="hidden" name="projectId" value={pid} />
            <input name="name" required placeholder="社名" className="input" />
            <input name="aliases" placeholder="別名（カンマ区切り）" className="input" />
            <input name="domains" placeholder="ドメイン" className="input" />
            <button className="btn justify-center">追加</button>
          </form>
        </Card>
        <Card title="トピック">
          <div className="mb-4 flex flex-wrap gap-2">{topics.map((t) => <span key={t.id} className="chip">{t.name}</span>)}</div>
          <form action={addTopicAction} className="flex gap-2">
            <input type="hidden" name="projectId" value={pid} />
            <input name="name" placeholder="トピック（カンマ区切りで複数）" className="input" />
            <button className="btn">追加</button>
          </form>
        </Card>
      </div>
      <Card title="危険な操作">
        <form action={deleteProjectAction}>
          <input type="hidden" name="projectId" value={pid} />
          <button className="btn-ghost" style={{ color: "var(--critical)" }}>このプロジェクトと全データを削除</button>
        </form>
      </Card>
    </div>
  );
}
