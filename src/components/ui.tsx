// Formatting helpers stay server-callable; interactive Ant Design UI lives in ui-client.
export { PageHeader, Card, Stat, StatusBadge, RateBar, Empty, TabLinks, DemoBanner } from "./ui-client";

export const pct = (v: number | null | undefined, digits = 0) =>
  v == null || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(digits)}%`;

export const num = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("ja-JP"));

export const ENTITY_COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)", "var(--s8)"];
export const ENGINE_COLORS: Record<string, string> = {
  chatgpt: "var(--s1)", gemini: "var(--s2)", claude: "var(--s3)", perplexity: "var(--s4)", grok: "var(--s5)", aio: "var(--s6)", other_ai: "var(--s7)",
};
export const SOURCE_TYPE_COLORS: Record<string, string> = {
  own: "var(--s1)", competitor: "var(--s2)", review: "var(--s3)", ugc: "var(--s4)", media: "var(--s5)", wikipedia: "var(--s6)", gov: "var(--s7)", other: "var(--s8)",
};
