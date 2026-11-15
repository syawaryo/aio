import { db } from "./db";
import { ENGINE_LABELS, SOURCE_TYPE_LABELS, getProject, getPrompt, type EngineId } from "./models";
import { ek, loadDataset, type Dataset } from "./analysis/metrics";

export interface EngineView {
  engine: string;
  n: number;
  ownRate: number;
  competitorRates: { name: string; rate: number; avgRank: number | null }[];
  searchQueries: { q: string; count: number }[];
  sources: { domain: string; url: string; title: string; type: string; cited: number; retrieved: number }[];
  ownRetrievedNotCited: boolean;
  ownNeverRetrieved: boolean;
  samples: { responseId: number; answer: string; mentions: { name: string; rank: number; own: boolean }[] }[];
}

export function promptEngineViews(projectId: number, promptId: number, runIds: number[]): { ds: Dataset; views: EngineView[] } {
  const ds = loadDataset(projectId, runIds);
  const rs = ds.responses.filter((r) => r.prompt_id === promptId);
  const engines = [...new Set(rs.map((r) => r.engine))];
  const own = ds.entities.find((e) => e.type === "own")!;
  const comps = ds.entities.filter((e) => e.type === "competitor");
  const d = db();
  const answerStmt = d.prepare("SELECT answer, search_queries FROM responses WHERE id = ?");

  const views = engines.map((engine) => {
    const ers = rs.filter((r) => r.engine === engine);
    const n = ers.length;
    const rateOf = (key: string) => (n ? ers.filter((r) => ds.mentions.get(r.id)?.has(key)).length / n : 0);
    const qCount = new Map<string, number>();
    const srcMap = new Map<string, EngineView["sources"][number]>();
    const samples: EngineView["samples"] = [];
    for (const r of ers) {
      const row = answerStmt.get(r.id) as { answer: string; search_queries: string };
      for (const q of JSON.parse(row.search_queries || "[]") as string[]) qCount.set(q, (qCount.get(q) ?? 0) + 1);
      for (const c of ds.citations.get(r.id) ?? []) {
        const s = srcMap.get(c.url) ?? { domain: c.domain, url: c.url, title: c.title, type: c.type, cited: 0, retrieved: 0 };
        s.retrieved++;
        if (c.cited) s.cited++;
        srcMap.set(c.url, s);
      }
      const m = ds.mentions.get(r.id) ?? new Map();
      samples.push({
        responseId: r.id,
        answer: row.answer,
        mentions: ds.entities
          .filter((e) => m.has(ek(e)))
          .map((e) => ({ name: e.name, rank: m.get(ek(e))!, own: e.type === "own" }))
          .sort((a, b) => a.rank - b.rank),
      });
    }
    const sources = [...srcMap.values()].sort((a, b) => b.cited - a.cited || b.retrieved - a.retrieved);
    const ownSrc = sources.filter((s) => s.type === "own");
    return {
      engine,
      n,
      ownRate: rateOf(ek(own)),
      competitorRates: comps
        .map((c) => {
          const ranks = ers.map((r) => ds.mentions.get(r.id)?.get(ek(c))).filter((x): x is number => !!x);
          return { name: c.name, rate: rateOf(ek(c)), avgRank: ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null };
        })
        .sort((a, b) => b.rate - a.rate),
      searchQueries: [...qCount.entries()].map(([q, count]) => ({ q, count })).sort((a, b) => b.count - a.count),
      sources,
      ownRetrievedNotCited: ownSrc.length > 0 && ownSrc.every((s) => s.cited === 0),
      ownNeverRetrieved: ownSrc.length === 0,
      samples,
    };
  });
  return { ds, views };
}

/** ルールベースの「出ない理由」— LLMなしで常に表示できる。同じ理由はエンジンをまとめて1行にする */
export function ruleReasons(views: EngineView[]): { level: "high" | "medium" | "info"; text: string }[] {
  const out: { level: "high" | "medium" | "info"; text: string }[] = [];
  const weak = views.filter((v) => v.ownRate < 0.5);
  const L = (vs: EngineView[]) => vs.map((v) => ENGINE_LABELS[v.engine as EngineId] ?? v.engine).join("・");
  const uniq = <T,>(xs: T[]) => [...new Set(xs)];

  const never = weak.filter((v) => v.ownNeverRetrieved && v.sources.length > 0);
  if (never.length) {
    const qs = uniq(never.flatMap((v) => v.searchQueries.map((q) => q.q))).slice(0, 4);
    out.push({
      level: "high",
      text: `【${L(never)}】自社サイトが検索結果として一度も取得されていません。${qs.length ? `AIが投げた検索クエリ（${qs.map((q) => `「${q}」`).join("")}）で` : "AIの検索で"}自社ページが上位に出ていない可能性が高い → そのクエリで上位を取れるページが必要。`,
    });
  }
  const notCited = weak.filter((v) => v.ownRetrievedNotCited);
  if (notCited.length)
    out.push({
      level: "medium",
      text: `【${L(notCited)}】自社ページは取得されているのに引用されていません → 質問への直接的な答え（結論文・数値・比較表・FAQ）がページに不足している可能性。`,
    });
  const compSite = weak.filter((v) => v.sources.some((s) => s.type === "competitor" && s.cited > 0));
  if (compSite.length) {
    const doms = uniq(compSite.flatMap((v) => v.sources.filter((s) => s.type === "competitor" && s.cited > 0).map((s) => s.domain)));
    out.push({ level: "medium", text: `【${L(compSite)}】競合の公式サイトが根拠として引用されています（${doms.join(", ")}）→ 同じ論点を扱うページが自社にあるか確認。` });
  }
  const third = weak.filter((v) => v.competitorRates[0] && v.competitorRates[0].rate > v.ownRate && v.sources.some((s) => s.cited > 0 && !["own", "competitor"].includes(s.type)));
  if (third.length) {
    const count = new Map<string, { n: number; type: string }>();
    for (const v of third)
      for (const s of v.sources)
        if (s.cited > 0 && !["own", "competitor"].includes(s.type)) count.set(s.domain, { n: (count.get(s.domain)?.n ?? 0) + s.cited, type: s.type });
    const top = [...count.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
    out.push({
      level: "medium",
      text: `【${L(third)}】回答の根拠は第三者サイト中心: ${top.map(([d, x]) => `${d}（${SOURCE_TYPE_LABELS[x.type as keyof typeof SOURCE_TYPE_LABELS] ?? x.type}）`).join("、")} → これらに自社が載っていない/弱い可能性。掲載・情報更新の働きかけ候補。`,
    });
  }
  const noSearch = weak.filter((v) => v.sources.length === 0);
  if (noSearch.length)
    out.push({ level: "info", text: `【${L(noSearch)}】検索を使わずに回答（学習データ由来）。短期では動かしにくく、第三者での言及量やWikipedia等の整備が効く領域。` });
  return out;
}

export function buildEvidence(projectId: number, promptId: number, views: EngineView[]): string {
  const p = getProject(projectId)!;
  const prompt = getPrompt(promptId)!;
  const lines: string[] = [
    `# 自社: ${p.brand_name}（${p.own_domains.join(", ")}） カテゴリ: ${p.category}`,
    `# 質問: ${prompt.text}`,
  ];
  for (const v of views) {
    lines.push(
      `\n## ${ENGINE_LABELS[v.engine as EngineId] ?? v.engine}（${v.n}回）`,
      `自社言及率: ${Math.round(v.ownRate * 100)}%`,
      `競合言及率: ${v.competitorRates.map((c) => `${c.name} ${Math.round(c.rate * 100)}%`).join(" / ")}`,
      `AIが投げた検索クエリ: ${v.searchQueries.map((q) => q.q).join(" | ") || "（非公開/検索なし）"}`,
      `取得・引用されたURL（引用回数/取得回数, 種別）:`,
      ...v.sources.slice(0, 15).map((s) => `- ${s.url} (${s.cited}/${s.retrieved}, ${s.type}) ${s.title}`),
      `回答例:`,
      v.samples[0]?.answer.slice(0, 1500) ?? "",
    );
  }
  return lines.join("\n");
}
