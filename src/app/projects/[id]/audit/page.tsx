import { db, j } from "@/lib/db";
import { getProject } from "@/lib/models";
import { llmAvailable, type PageAdvice } from "@/lib/llm";
import type { AuditResult, Severity } from "@/lib/site/audit";
import { adviseAction, runAuditAction } from "@/app/actions";
import { Card, PageHeader, StatusBadge } from "@/components/ui";
import { SubmitButton } from "@/components/submit";
import type { z } from "zod/v4";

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
          <textarea name="urls" rows={4} className="input font-mono text-xs" defaultValue={defaults} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="render" defaultChecked /> ヘッドレスブラウザでJS実行後の本文と比較する（時間がかかります）</label>
          <SubmitButton pending="診断中…（1URLあたり10〜30秒）">診断を実行</SubmitButton>
        </form>
      </Card>

      {audits.map(({ id: auditId, url, score, created_at, r }) => (
        <Card
          key={auditId}
          title={<span className="font-mono text-sm">{url}</span>}
          sub={`診断日時 ${created_at}`}
          right={
            <div className="text-right">
              <div className="text-3xl font-bold tabular-nums">{score}</div>
              <div className="faint text-xs">/ 100</div>
            </div>
          }
        >
          {r.error ? (
            <p className="text-sm"><StatusBadge kind="critical">取得失敗</StatusBadge> {r.error}</p>
          ) : (
            <div className="grid gap-5 xl:grid-cols-3">
              <div className="xl:col-span-2 space-y-2">
                {r.issues.length === 0 && <StatusBadge kind="good">大きな問題は見つかりませんでした</StatusBadge>}
                {r.issues.map((i) => (
                  <div key={i.key} className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
                    <div className="flex flex-wrap items-center gap-2 text-sm font-semibold"><StatusBadge kind={SEV[i.severity].kind}>{SEV[i.severity].label}</StatusBadge>{i.title}</div>
                    <div className="muted mt-1 text-sm">{i.detail}</div>
                  </div>
                ))}
                {r.advice ? (
                  <div className="mt-4">
                    <div className="h2 mb-2">AIに引用されやすくする改善提案</div>
                    <p className="muted mb-2 text-sm">{r.advice.summary}</p>
                    <table className="tbl">
                      <thead><tr><th>領域</th><th>問題</th><th>提案</th></tr></thead>
                      <tbody>
                        {r.advice.items.map((a, idx) => (
                          <tr key={idx}>
                            <td><span className="chip">{AREA[a.area] ?? a.area}</span></td>
                            <td className="text-sm">{a.problem}</td>
                            <td className="text-sm">{a.suggestion}{a.example && <div className="mt-1 rounded p-2 text-xs" style={{ background: "var(--surface-2)" }}>{a.example}</div>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <form action={adviseAction} className="flex flex-wrap items-center gap-2 pt-2">
                    <input type="hidden" name="projectId" value={pid} />
                    <input type="hidden" name="auditId" value={auditId} />
                    <input name="questions" className="input max-w-md" placeholder="このページで狙いたい質問（カンマ区切り・任意）" />
                    <SubmitButton disabled={!llmAvailable() || !r.rawText} pending="分析中…" ghost>改善提案を生成（Claude）</SubmitButton>
                  </form>
                )}
              </div>
              <div className="space-y-4 text-sm">
                <div>
                  <div className="label">AIクローラーのアクセス可否</div>
                  <table className="tbl">
                    <tbody>
                      {r.robots?.rules.map((rule) => {
                        const ua = r.uaChecks?.find((u) => u.bot === rule.bot);
                        const ok = rule.allowed && !ua?.blocked;
                        return (
                          <tr key={rule.bot}>
                            <td className="font-mono text-xs">{rule.bot}</td>
                            <td className="text-xs" title={rule.rule}>{ok ? <StatusBadge kind="good">可</StatusBadge> : <StatusBadge kind="critical">{!rule.allowed ? "robots拒否" : `HTTP ${ua?.status ?? "失敗"}`}</StatusBadge>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="chip justify-between">静的HTML本文 <b>{r.rendering?.rawTextLength?.toLocaleString()}字</b></div>
                  <div className="chip justify-between">JS実行後 <b>{r.rendering?.renderedTextLength?.toLocaleString() ?? "—"}字</b></div>
                  <div className="chip justify-between">h2 / h3 <b>{r.structure?.h2} / {r.structure?.h3}</b></div>
                  <div className="chip justify-between">FAQ <b>{r.structure?.faqBlocks}</b></div>
                  <div className="chip justify-between">表 <b>{r.structure?.tables}</b></div>
                  <div className="chip justify-between">数値密度 <b>{r.facts?.numbersPer1000}</b></div>
                  <div className="chip justify-between">llms.txt <b>{r.llmsTxt ? "あり" : "なし"}</b></div>
                  <div className="chip justify-between">更新日 <b>{r.freshness?.modified?.slice(0, 10) ?? "不明"}</b></div>
                </div>
                <div className="faint text-xs">構造化データ: {r.schema?.types.join(", ") || "なし"}</div>
              </div>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
