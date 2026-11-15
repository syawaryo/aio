import { createProjectAction } from "@/app/actions";
import { PageHeader } from "@/components/ui";

export default function NewProject() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="新規プロジェクト" sub="あとから設定画面で変更できます。" />
      <form action={createProjectAction} className="card space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label">自社ブランド名 *</label>
            <input name="brand_name" required className="input" placeholder="例: ハレ勤怠" />
          </div>
          <div>
            <label className="label">表記ゆれ・別名（カンマ区切り）</label>
            <input name="brand_aliases" className="input" placeholder="例: Hare Kintai, ハレキンタイ" />
          </div>
          <div>
            <label className="label">自社ドメイン（カンマ区切り）*</label>
            <input name="own_domains" required className="input" placeholder="example.co.jp, help.example.co.jp" />
          </div>
          <div>
            <label className="label">カテゴリ *</label>
            <input name="category" required className="input" placeholder="例: クラウド勤怠管理システム" />
          </div>
        </div>
        <div>
          <label className="label">サービス概要</label>
          <textarea name="description" rows={2} className="input" placeholder="誰向けの何か。質問パターン生成の材料になります" />
        </div>
        <div>
          <label className="label">競合（1行1社。「社名 | ドメイン」）</label>
          <textarea name="competitors" rows={4} className="input font-mono" placeholder={"ソラタイム | soratime.example\nクロノワークス | chronoworks.example"} />
        </div>
        <div>
          <label className="label">トピック（カンマ区切り）</label>
          <input name="topics" className="input" placeholder="例: 勤怠管理, シフト管理, 有給管理" />
        </div>
        <div className="w-40">
          <label className="label">対象国</label>
          <select name="country" className="input" defaultValue="JP">
            <option value="JP">日本 (JP)</option>
            <option value="US">米国 (US)</option>
          </select>
        </div>
        <button className="btn">作成して設定へ</button>
      </form>
    </div>
  );
}
