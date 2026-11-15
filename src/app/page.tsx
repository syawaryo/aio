import Link from "next/link";
import { listProjects, latestDoneRun } from "@/lib/models";
import { configuredEngines } from "@/lib/engines";
import { createDemoAction } from "./actions";
import { Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default function Home() {
  const projects = listProjects();
  const engines = configuredEngines();
  return (
    <div>
      <PageHeader
        title="プロジェクト"
        sub="ブランドごとに、AI検索での見え方（定量）→ 出ない理由 → サイト流入との整合 → 改善アクション までを管理します。"
        right={
          <>
            <form action={createDemoAction}>
              <button className="btn-ghost">デモデータで試す</button>
            </form>
            <Link href="/projects/new" className="btn">＋ 新規プロジェクト</Link>
          </>
        }
      />
      {engines.length === 0 && (
        <div className="card mb-4 text-sm">
          <span style={{ color: "var(--warning)" }}>▲</span> AIエンジンのAPIキーが未設定です。実計測には <code>.env</code> に OpenAI / Anthropic / Gemini / Perplexity / xAI のキーを設定してください（<Link href="/settings" className="underline">接続設定</Link>）。デモデータは未設定でも閲覧できます。
        </div>
      )}
      {projects.length === 0 ? (
        <Empty title="まだプロジェクトがありません" action={<Link href="/projects/new" className="btn">最初のプロジェクトを作る</Link>}>
          自社ブランド・競合・主要トピックを登録すると、AIに投げられそうな質問パターンを自動生成して計測を始められます。
        </Empty>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((p) => {
            const run = latestDoneRun(p.id);
            return (
              <Link key={p.id} href={`/projects/${p.id}`} className="card transition hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-bold">{p.name}</div>
                  {p.is_demo && <span className="chip">デモ</span>}
                </div>
                <div className="muted mt-1 text-sm">{p.category}</div>
                <div className="faint mt-3 text-xs">{p.own_domains.join(", ")}</div>
                <div className="faint mt-1 text-xs">最終計測: {run ? run.started_at.slice(0, 16) : "未計測"}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
