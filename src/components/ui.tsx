import Link from "next/link";
import type { ReactNode } from "react";

export const pct = (v: number | null | undefined, digits = 0) =>
  v == null || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(digits)}%`;

export const num = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("ja-JP"));

export function PageHeader({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {sub && <p className="muted mt-1 text-sm">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </div>
  );
}

export function Card({ title, sub, right, children, className = "" }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <section className={`card min-w-0 ${className}`}>
      {(title || right) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="h2">{title}</h2>}
            {sub && <p className="faint mt-0.5 text-xs">{sub}</p>}
          </div>
          {right}
        </div>
      )}
      <div className="min-w-0 overflow-x-auto">{children}</div>
    </section>
  );
}

export function Stat({ label, value, sub, delta, hint }: {
  label: string; value: ReactNode; sub?: ReactNode; delta?: number | null; hint?: string;
}) {
  return (
    <div className="card" title={hint}>
      <div className="muted text-xs font-semibold">{label}</div>
      <div className="mt-1 flex items-baseline gap-2">
        <div className="text-3xl font-bold tabular-nums tracking-tight">{value}</div>
        {delta != null && !Number.isNaN(delta) && (
          <span className="text-xs font-semibold tabular-nums" style={{ color: delta > 0 ? "var(--good)" : delta < 0 ? "var(--critical)" : "var(--text-3)" }}>
            {delta > 0 ? "▲" : delta < 0 ? "▼" : "±"} {Math.abs(delta * 100).toFixed(1)}pt
          </span>
        )}
      </div>
      {sub && <div className="faint mt-1 text-xs">{sub}</div>}
    </div>
  );
}

const STATUS_STYLE: Record<string, { color: string; icon: string }> = {
  good: { color: "var(--good)", icon: "●" },
  warning: { color: "var(--warning)", icon: "▲" },
  serious: { color: "var(--serious)", icon: "◆" },
  critical: { color: "var(--critical)", icon: "■" },
  neutral: { color: "var(--text-3)", icon: "○" },
};

/** ステータス表示は必ずアイコン＋ラベル（色だけに頼らない） */
export function StatusBadge({ kind, children }: { kind: keyof typeof STATUS_STYLE; children: ReactNode }) {
  const s = STATUS_STYLE[kind];
  return (
    <span className="chip shrink-0 gap-1 self-start">
      <span style={{ color: s.color }} aria-hidden>{s.icon}</span>
      {children}
    </span>
  );
}

/** 0-1 の値を棒＋数値で表示（数値は常にテキスト色） */
export function RateBar({ value, color = "var(--s1)", ci }: { value: number; color?: string; ci?: [number, number] }) {
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-2 w-24 rounded-full" style={{ background: "var(--surface-2)" }}>
        <div className="absolute left-0 top-0 h-2 rounded-full" style={{ width: `${Math.round(value * 100)}%`, background: color }} />
        {ci && (
          <div
            className="absolute top-[-2px] h-3 border-x"
            style={{ left: `${ci[0] * 100}%`, width: `${Math.max(1, (ci[1] - ci[0]) * 100)}%`, borderColor: "var(--text-3)" }}
            title={`95%信頼区間 ${pct(ci[0])}〜${pct(ci[1])}`}
          />
        )}
      </div>
      <span className="w-10 text-right text-xs tabular-nums">{pct(value)}</span>
    </div>
  );
}

/** 連続値セル（ヒートテーブル用）。値テキストは常に表示する */
export function HeatCell({ value, n }: { value: number | null; n?: number }) {
  if (value == null) return <td className="faint text-center text-xs">—</td>;
  const steps = ["var(--surface)", "var(--q1)", "var(--q2)", "var(--q3)", "var(--q4)", "var(--q5)", "var(--q6)"];
  const idx = Math.min(6, Math.ceil(value * 6));
  const dark = idx >= 4;
  return (
    <td className="text-center text-xs font-semibold tabular-nums" style={{ background: steps[idx], color: dark ? "#fff" : "var(--text)" }} title={n != null ? `n=${n}` : undefined}>
      {pct(value)}
    </td>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center py-12 text-center">
      <div className="h2">{title}</div>
      {children && <div className="muted mt-2 max-w-lg text-sm">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function TabLinks({ items, active }: { items: { href: string; label: string; key: string }[]; active: string }) {
  return (
    <div className="mb-4 flex flex-wrap gap-1">
      {items.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          className="rounded-lg px-3 py-1.5 text-sm"
          style={i.key === active ? { background: "var(--accent)", color: "#fff" } : { background: "var(--surface-2)", color: "var(--text-2)" }}
        >
          {i.label}
        </Link>
      ))}
    </div>
  );
}

export function DemoBanner() {
  return (
    <div className="mb-4 rounded-lg border px-4 py-2 text-xs" style={{ borderColor: "var(--warning)", background: "var(--surface)" }}>
      <span style={{ color: "var(--warning)" }}>▲</span> これは<strong>架空のデモデータ</strong>です。ブランド・競合・メディアはすべて実在しません（.example ドメイン）。
    </div>
  );
}

export const ENTITY_COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)", "var(--s8)"];
export const ENGINE_COLORS: Record<string, string> = {
  chatgpt: "var(--s1)", gemini: "var(--s2)", claude: "var(--s3)", perplexity: "var(--s4)", grok: "var(--s5)", aio: "var(--s6)", other_ai: "var(--s7)",
};
export const SOURCE_TYPE_COLORS: Record<string, string> = {
  own: "var(--s1)", competitor: "var(--s2)", review: "var(--s3)", ugc: "var(--s4)", media: "var(--s5)", wikipedia: "var(--s6)", gov: "var(--s7)", other: "var(--s8)",
};
