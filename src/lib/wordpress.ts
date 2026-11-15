/** WordPress REST API に「下書き」として投入する（公開はしない。人が最終確認する前提） */
export function wpConfigured() {
  return !!(process.env.WP_BASE_URL && process.env.WP_USER && process.env.WP_APP_PASSWORD);
}

function mdToHtml(md: string): string {
  // 簡易変換（見出し・リスト・段落・コードブロック）。本格的な変換は CMS 側エディタで調整する前提
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const out: string[] = [];
  let inList = false, inCode = false;
  for (const line of md.split("\n")) {
    if (line.startsWith("```")) {
      out.push(inCode ? "</code></pre>" : "<pre><code>");
      inCode = !inCode;
      continue;
    }
    if (inCode) { out.push(esc(line)); continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const li = /^\s*[-*]\s+(.*)$/.exec(line);
    if (!li && inList) { out.push("</ul>"); inList = false; }
    if (h) out.push(`<h${h[1].length}>${esc(h[2])}</h${h[1].length}>`);
    else if (li) { if (!inList) { out.push("<ul>"); inList = true; } out.push(`<li>${esc(li[1])}</li>`); }
    else if (line.trim()) out.push(`<p>${esc(line).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")}</p>`);
  }
  if (inList) out.push("</ul>");
  return out.join("\n");
}

export async function pushDraftToWordPress(title: string, markdown: string): Promise<string> {
  if (!wpConfigured()) throw new Error("WordPress 連携が未設定です（WP_BASE_URL / WP_USER / WP_APP_PASSWORD）");
  const auth = Buffer.from(`${process.env.WP_USER}:${process.env.WP_APP_PASSWORD}`).toString("base64");
  const res = await fetch(`${process.env.WP_BASE_URL!.replace(/\/$/, "")}/wp-json/wp/v2/posts`, {
    method: "POST",
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
    body: JSON.stringify({ title, content: mdToHtml(markdown), status: "draft" }),
  });
  const j = await res.json();
  if (!res.ok) throw new Error(`WordPress エラー: ${JSON.stringify(j).slice(0, 300)}`);
  return j.link ?? `${process.env.WP_BASE_URL}/?p=${j.id}`;
}
