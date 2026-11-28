import { Button, TextInput, Alert, Badge } from "@mantine/core";
import { Textarea } from "@mantine/core";
import { getProject, listCompetitors, listTopics } from "@/lib/models";
import { addCompetitorAction, addTopicAction, deleteCompetitorAction, deleteProjectAction, updateProjectAction } from "@/app/actions";
import { Card, PageHeader } from "@/components/ui";
import Link from "next/link";
import { DataTable } from "@/components/data-table";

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
        <Alert color="green" title={<>
          作成しました。次は <b>ファクトシート</b> を入力し（誤情報チェックとコンテンツ生成に使います）、
          <Link href={`/projects/${pid}/prompts?tab=manage`} className="underline">質問パターンを登録</Link> →
          <Link href={`/projects/${pid}/runs`} className="underline">計測を実行</Link> してください。
        </>} />
      )}
      <Card title="基本情報">
        <form action={updateProjectAction} className="space-y-4">
          <input type="hidden" name="projectId" value={pid} />
          <div className="grid gap-4 md:grid-cols-2">
            <div><label className="label">プロジェクト名</label><TextInput name="name" defaultValue={p.name} /></div>
            <div><label className="label">ブランド名</label><TextInput name="brand_name" defaultValue={p.brand_name} /></div>
            <div><label className="label">表記ゆれ・別名（カンマ区切り）</label><TextInput name="brand_aliases" defaultValue={p.brand_aliases.join(", ")} /></div>
            <div><label className="label">自社ドメイン（カンマ区切り）</label><TextInput name="own_domains" defaultValue={p.own_domains.join(", ")} /></div>
            <div><label className="label">カテゴリ</label><TextInput name="category" defaultValue={p.category} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="label">対象国</label><TextInput name="country" defaultValue={p.country} /></div>
              <div><label className="label">GA4 プロパティID</label><TextInput name="ga4_property_id" defaultValue={p.ga4_property_id} placeholder="123456789" /></div>
            </div>
          </div>
          <div><label className="label">サービス概要</label><Textarea name="description" defaultValue={p.description} rows={2} /></div>
          <div>
            <label className="label">ファクトシート（正しい料金・機能・実績など。誤情報チェックと下書き生成の唯一の根拠になります）</label>
            <Textarea name="facts" defaultValue={p.facts} rows={8} placeholder={"- 料金: 1ユーザー月額300円（税抜）\n- 無料トライアル: 30日間\n- 導入社数: 2,400社（2026年10月時点）"} />
          </div>
          <Button variant="filled" type="submit">保存（言及判定を再計算）</Button>
        </form>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="競合" sub="社名の表記ゆれとドメインを登録すると、回答中の言及・引用元の判定に使われます">
          <div className="mb-4"><DataTable columns={[{ key: "name", title: "競合" }, { key: "domains", title: "ドメイン" }, { key: "actions", title: "操作" }]} rows={comps.map((c) => ({ key: c.id, cells: {
            name: <><b>{c.name}</b><div>{c.aliases.join(", ")}</div></>,
            domains: c.domains.join(", "),
            actions: <form action={deleteCompetitorAction}><input type="hidden" name="projectId" value={pid} /><input type="hidden" name="competitorId" value={c.id} /><Button variant="light" color="red" type="submit">削除</Button></form>,
          } }))} /></div>
          <form action={addCompetitorAction} className="grid gap-2 sm:grid-cols-4">
            <input type="hidden" name="projectId" value={pid} />
            <TextInput name="name" required placeholder="社名" />
            <TextInput name="aliases" placeholder="別名（カンマ区切り）" />
            <TextInput name="domains" placeholder="ドメイン" />
            <Button variant="filled" type="submit">追加</Button>
          </form>
        </Card>
        <Card title="トピック">
          <div className="mb-4 flex flex-wrap gap-2">{topics.map((t) => <Badge key={t.id}>{t.name}</Badge>)}</div>
          <form action={addTopicAction} className="flex gap-2">
            <input type="hidden" name="projectId" value={pid} />
            <TextInput name="name" placeholder="トピック（カンマ区切りで複数）" />
            <Button variant="filled" type="submit">追加</Button>
          </form>
        </Card>
      </div>
      <Card title="危険な操作">
        <form action={deleteProjectAction}>
          <input type="hidden" name="projectId" value={pid} />
          <Button variant="light" color="red" type="submit">このプロジェクトと全データを削除</Button>
        </form>
      </Card>
    </div>
  );
}
