import type { Entity, SourceType } from "../models";

/** NFKC + lowercase so 全角/半角・大文字小文字の揺れを吸収する */
export function norm(s: string): string {
  return s.normalize("NFKC").toLowerCase();
}

export interface DetectedMention {
  entity: Entity;
  firstPos: number;
  rank: number;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 回答テキストから自社・競合の言及を検出し、最初に出た位置の順で順位を付ける。
 * 英数字のみの別名は単語境界で判定（"Box" が "Dropbox" に誤マッチしないように）。
 */
export function detectMentions(answer: string, entities: Entity[]): DetectedMention[] {
  const text = norm(answer);
  const found: { entity: Entity; firstPos: number }[] = [];
  for (const e of entities) {
    let best = -1;
    for (const alias of e.aliases) {
      const a = norm(alias.trim());
      if (!a) continue;
      let idx: number;
      if (/^[a-z0-9 .\-_&]+$/.test(a)) {
        const m = new RegExp(`(^|[^a-z0-9])${escapeRe(a)}(?![a-z0-9])`).exec(text);
        idx = m ? m.index + m[1].length : -1;
      } else {
        idx = text.indexOf(a);
      }
      if (idx >= 0 && (best < 0 || idx < best)) best = idx;
    }
    if (best >= 0) found.push({ entity: e, firstPos: best });
  }
  found.sort((a, b) => a.firstPos - b.firstPos);
  return found.map((f, i) => ({ ...f, rank: i + 1 }));
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

function matchesDomain(domain: string, list: string[]): boolean {
  return list.some((d) => {
    const x = d.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "").toLowerCase();
    return x && (domain === x || domain.endsWith("." + x));
  });
}

// 日本市場でAI回答によく引用されるドメインの初期分類（プロジェクトごとに上書き可能）
const KNOWN: Record<Exclude<SourceType, "own" | "competitor" | "other">, string[]> = {
  review: [
    "itreview.jp", "boxil.jp", "kakaku.com", "mybest.jp", "g2.com", "capterra.com", "capterra.jp",
    "trustradius.com", "aspicjapan.org", "jp.trustpilot.com", "trustpilot.com", "minhyo.jp",
    "the-best.jp", "ranking.goo.ne.jp", "biz.moneyforward.com", "saasus.jp", "smbiz.asahi.com",
  ],
  ugc: [
    "reddit.com", "note.com", "qiita.com", "zenn.dev", "x.com", "twitter.com", "youtube.com",
    "chiebukuro.yahoo.co.jp", "detail.chiebukuro.yahoo.co.jp", "5ch.net", "quora.com", "jp.quora.com",
    "hatenablog.com", "hatena.ne.jp", "ameblo.jp", "medium.com", "instagram.com", "facebook.com",
    "tiktok.com", "linkedin.com", "stackoverflow.com", "teratail.com", "github.com",
  ],
  media: [
    "nikkei.com", "itmedia.co.jp", "impress.co.jp", "watch.impress.co.jp", "toyokeizai.net",
    "diamond.jp", "president.jp", "businessinsider.jp", "nikkeibp.co.jp", "xtech.nikkei.com",
    "asahi.com", "yomiuri.co.jp", "mainichi.jp", "sankei.com", "nhk.or.jp", "news.yahoo.co.jp",
    "prtimes.jp", "zdnet.com", "japan.zdnet.com", "techcrunch.com", "forbesjapan.com", "bloomberg.co.jp",
    "reuters.com", "cnet.com", "japan.cnet.com", "gizmodo.jp", "lifehacker.jp", "atpress.ne.jp",
  ],
  wikipedia: ["wikipedia.org"],
  gov: [],
};

export function classifyDomain(
  domain: string,
  entities: Entity[],
  overrides: Map<string, string>,
): { type: SourceType; entityId: number | null } {
  for (const [d, t] of overrides) {
    if (domain === d || domain.endsWith("." + d)) return { type: t as SourceType, entityId: null };
  }
  for (const e of entities) {
    if (matchesDomain(domain, e.domains)) return { type: e.type, entityId: e.id };
  }
  for (const [type, list] of Object.entries(KNOWN)) {
    if (matchesDomain(domain, list)) return { type: type as SourceType, entityId: null };
  }
  if (/\.(go|lg)\.jp$|\.gov$|\.gov\.[a-z]{2}$/.test(domain)) return { type: "gov", entityId: null };
  return { type: "other", entityId: null };
}
