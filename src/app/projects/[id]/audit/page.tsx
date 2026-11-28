import { MetricValue, DescriptionList, PageCheckbox } from "@/components/mantine-page-parts";
import { db, j } from "@/lib/db";
import { getProject } from "@/lib/models";
import { llmAvailable, type PageAdvice } from "@/lib/llm";
import type { AuditResult, Severity } from "@/lib/site/audit";
import { adviseAction, runAuditAction } from "@/app/actions";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import type { z } from "zod/v4";
import { DataTable } from "@/components/data-table";
import { Paper, TextInput, Badge } from "@mantine/core";
import { Textarea } from "@mantine/core";

const SEV: Record<Severity, { kind: "critical" | "warning" | "neutral" | "good"; label: string }> = {
  critical: { kind: "critical", label: "重大" }, warning: { kind: "warning", label: "注意" }, info: { kind: "neutral", label: "改善余地" }, ok: { kind: "good", label: "OK" },
};
const AREA: Record<string, string> = { structure: "構造", faq: "FAQ", facts: "事実・数値", freshness: "鮮度", schema: "構造化データ", rendering: "レンダリング", entity: "エンティティ", other: "その他" };

type Audit = AuditResult & { error?: string; advice?: z.infer<typeof PageAdvice> };

export default async function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const pid = Number(id);
  const p = getProject(pid)!;
  const rows = db()
    .prepare(`SELECT a.id, a.url, a.score, a.result, a.created_at FROM audits a JOIN (SELECT url, MAX(id) mid FROM audits WHERE project_id = ? GROUP BY url) l ON l.mid = a.id ORDER BY a.score ASC`)
    .all(pid) as { id: number; url: string; score: number; result: string; created_at: string }[];
  const audits = rows.map((r) => ({ ...r, r: j<Audit>(r.result, {} as Audit) }));
  const defaults = p.own_domains[0] ? ["/", "/pricing", "/features", "/faq"].map((x) => `https://${p.own_domains[0]}${x}`).join("\n") : "";

  return (
    <div className="space-y-5">
      <PageHeader title="ページ診断" sub="AIに正しく読まれているか（クローラー許可・WAF・JSレンダリング依存・構造・構造化データ・鮮度）を診断します。" />
      <Card title="診断するURL" sub="1行1URL（最大10件）。料金・機能・FAQ・比較記事など、AIに引用されたいページを優先">
        <form action={runAuditAction} className="space-y-3">
          <input type="hidden" name="projectId" value={pid} />
          <Textarea name="urls" aria-label="診断するURL（1行1URL）" rows={4} defaultValue={defaults} />
          <PageCheckbox name="render" defaultChecked>ヘッドレスブラウザでJS実行後の本文と比較する（時間がかかります）</PageCheckbox>
          <SubmitButton pending="診断中…（1URLあたり10〜30秒）">診断を実行</SubmitButton>
        </form>
      </Card>

      {audits.map(({ id: auditId, url, score, created_at, r }) => (
        <Card
          key={auditId}
          title={<span className="font-mono text-sm">{url}</span>}
          sub={`診断日時 ${created_at}`}
          right={
            <MetricValue value={score} suffix="/ 100" />
          }
        >
          {r.error ? (
            <p className="text-sm"><StatusBadge kind="critical">取得失敗</StatusBadge> {r.error}</p>
          ) : (
            <div className="grid gap-5 xl:grid-cols-3">
              <div className="xl:col-span-2 space-y-2">
                {r.issues.length === 0 && <StatusBadge kind="good">大きな問題は見つかりませんでした</StatusBadge>}
                {r.issues.map((i) => (
                  <Paper withBorder p="md" key={i.key}>
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold"><StatusBadge kind={SEV[i.severity].kind}>{SEV[i.severity].label}</StatusBadge>{i.title}</div>
                    <div className="muted mt-1 text-sm">{i.detail}</div>
                  </Paper>
                ))}
                {r.advice ? (
                  <div className="mt-4">
                    <div className="h2 mb-2">AIに引用されやすくする改善提案</div>
                    <p className="muted mb-2 text-sm">{r.advice.summary}</p>
                    <DataTable columns={[{ key: "area", title: "領域" }, { key: "problem", title: "問題", width: 260 }, { key: "suggestion", title: "提案", width: 360 }]}
                      rows={r.advice.items.map((a, idx) => ({ key: idx, cells: {
                        area: <Badge>{AREA[a.area] ?? a.area}</Badge>, problem: a.problem,
                        suggestion: <>{a.suggestion}{a.example && <blockquote className="mt-2">{a.example}</blockquote>}</>,
                      } }))} />
                  </div>
                ) : (
                  <form action={adviseAction} className="flex flex-wrap items-center gap-2 pt-2">
                    <input type="hidden" name="projectId" value={pid} />
                    <input type="hidden" name="auditId" value={auditId} />
                    <TextInput name="questions" className="max-w-md" placeholder="このページで狙いたい質問（カンマ区切り・任意）" />
                    <SubmitButton disabled={!llmAvailable() || !r.rawText} pending="分析中…" ghost>改善提案を生成（Claude）</SubmitButton>
                  </form>
                )}
              </div>
              <div className="space-y-4 text-sm">
                <div>
                  <div className="label">AIクローラーのアクセス可否</div>
                  <DataTable columns={[{ key: "bot", title: "クローラー" }, { key: "status", title: "アクセス" }]} rows={r.robots?.rules.map((rule) => {
                        const ua = r.uaChecks?.find((u) => u.bot === rule.bot);
                        const ok = rule.allowed && !ua?.blocked;
                        return { key: rule.bot, cells: { bot: rule.bot, status: <span title={rule.rule}>{ok ? <StatusBadge kind="good">可</StatusBadge> : <StatusBadge kind="critical">{!rule.allowed ? "robots拒否" : `HTTP ${ua?.status ?? "失敗"}`}</StatusBadge>}</span> } };
                      }) ?? []} />
                </div>
                <DescriptionList items={[
                  { key: "raw", label: "静的HTML本文", children: <>{r.rendering?.rawTextLength?.toLocaleString()}字</> },
                  { key: "rendered", label: "JS実行後", children: <>{r.rendering?.renderedTextLength?.toLocaleString() ?? "—"}字</> },
                  { key: "headings", label: "h2 / h3", children: <>{r.structure?.h2} / {r.structure?.h3}</> },
                  { key: "faq", label: "FAQ", children: r.structure?.faqBlocks },
                  { key: "tables", label: "表", children: r.structure?.tables },
                  { key: "density", label: "数値密度", children: r.facts?.numbersPer1000 },
                  { key: "llms", label: "llms.txt", children: r.llmsTxt ? "あり" : "なし" },
                  { key: "date", label: "更新日", children: r.freshness?.modified?.slice(0, 10) ?? "不明" },
                ]} />
                <div className="faint text-sm">構造化データ: {r.schema?.types.join(", ") || "なし"}</div>
              </div>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
