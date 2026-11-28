import { Button, TextInput, Paper } from "@mantine/core";
import { Textarea } from "@mantine/core";
import { createProjectAction } from "@/app/actions";
import { PageHeader } from "@/components/ui";

export default function NewProject() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="新規プロジェクト" sub="あとから設定画面で変更できます。" />
      <Paper withBorder p="md"><form action={createProjectAction} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">自社ブランド名 *</label>
            <TextInput name="brand_name" required placeholder="例: ハレ勤怠" />
          </div>
          <div>
            <label className="label">表記ゆれ・別名（カンマ区切り）</label>
            <TextInput name="brand_aliases" placeholder="例: Hare Kintai, ハレキンタイ" />
          </div>
          <div>
            <label className="label">自社ドメイン（カンマ区切り）*</label>
            <TextInput name="own_domains" required placeholder="example.co.jp, help.example.co.jp" />
          </div>
          <div>
            <label className="label">カテゴリ *</label>
            <TextInput name="category" required placeholder="例: クラウド勤怠管理システム" />
          </div>
        </div>
        <div>
          <label className="label">サービス概要</label>
          <Textarea name="description" rows={2} placeholder="誰向けの何か。質問パターン生成の材料になります" />
        </div>
        <div>
          <label className="label">競合（1行1社。「社名 | ドメイン」）</label>
          <Textarea name="competitors" rows={4} placeholder={"ソラタイム | soratime.example\nクロノワークス | chronoworks.example"} />
        </div>
        <div>
          <label className="label">トピック（カンマ区切り）</label>
          <TextInput name="topics" placeholder="例: 勤怠管理, シフト管理, 有給管理" />
        </div>
        <div className="w-40">
          <label className="label">対象国</label>
          <select name="country" className="input" defaultValue="JP">
            <option value="JP">日本 (JP)</option>
            <option value="US">米国 (US)</option>
          </select>
        </div>
        <Button variant="filled" type="submit">作成して設定へ</Button>
      </form></Paper>
    </div>
  );
}
