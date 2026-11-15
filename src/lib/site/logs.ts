import readline from "node:readline";
import { Readable } from "node:stream";
import { db, tx } from "../db";
import { aiEngineFromSource, detectBot } from "./bots";

const MONTHS: Record<string, string> = {
  Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06",
  Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12",
};

// Apache/Nginx combined: IP - user [10/Oct/2026:13:55:36 +0900] "GET /path HTTP/1.1" 200 123 "ref" "ua"
const COMBINED = /^\S+ \S+ \S+ \[(\d{2})\/(\w{3})\/(\d{4}):[^\]]+\] "(?:\w+) ([^ "]+)[^"]*" (\d{3}) \S+ "([^"]*)" "([^"]*)"/;

export interface LogLine {
  date: string;
  path: string;
  status: number;
  referrer: string;
  ua: string;
}

/** Combined Log Format と JSON Lines（Cloudflare Logpush / CloudFront 等のフィールド名）に対応 */
export function parseLine(line: string): LogLine | null {
  const t = line.trim();
  if (!t) return null;
  if (t.startsWith("{")) {
    try {
      const o = JSON.parse(t);
      const ts = o.EdgeStartTimestamp ?? o.timestamp ?? o.time ?? o.date ?? "";
      const date =
        typeof ts === "number"
          ? new Date(ts > 1e14 ? ts / 1e6 : ts > 1e11 ? ts : ts * 1000).toISOString().slice(0, 10)
          : String(ts).slice(0, 10);
      return {
        date,
        path: o.ClientRequestURI ?? o.path ?? o.uri ?? o["cs-uri-stem"] ?? "/",
        status: Number(o.EdgeResponseStatus ?? o.status ?? o["sc-status"] ?? 0),
        referrer: o.ClientRequestReferer ?? o.referer ?? o.referrer ?? "",
        ua: o.ClientRequestUserAgent ?? o.user_agent ?? o.ua ?? o["cs(User-Agent)"] ?? "",
      };
    } catch {
      return null;
    }
  }
  const m = COMBINED.exec(t);
  if (!m) return null;
  return { date: `${m[3]}-${MONTHS[m[2]] ?? "01"}-${m[1]}`, path: m[4], status: Number(m[5]), referrer: m[6], ua: m[7] };
}

const ASSET = /\.(css|js|mjs|png|jpe?g|gif|svg|webp|avif|ico|woff2?|ttf|map|mp4|webm|json)(\?|$)/i;

export interface LogImportResult {
  lines: number;
  parsed: number;
  botHits: number;
  aiReferrals: number;
}

export async function importLogs(projectId: number, input: Readable | string): Promise<LogImportResult> {
  const stream = typeof input === "string" ? Readable.from([input]) : input;
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  const bots = new Map<string, number>();
  const refs = new Map<string, number>();
  let lines = 0, parsed = 0, botHits = 0, aiReferrals = 0;

  for await (const line of rl) {
    lines++;
    const l = parseLine(line);
    if (!l || !l.date) continue;
    parsed++;
    const path = l.path.split("?")[0] || "/";
    const bot = detectBot(l.ua);
    if (bot) {
      if (ASSET.test(path)) continue;
      botHits++;
      const key = [l.date, bot.token, bot.operator, bot.purpose, path, l.status].join("\t");
      bots.set(key, (bots.get(key) ?? 0) + 1);
      continue;
    }
    if (ASSET.test(path) || !l.referrer || l.referrer === "-") continue;
    let refHost = "";
    try {
      refHost = new URL(l.referrer).hostname;
    } catch {
      continue;
    }
    const engine = aiEngineFromSource(refHost);
    if (engine) {
      aiReferrals++;
      const key = [l.date, refHost.replace(/^www\./, ""), engine, path].join("\t");
      refs.set(key, (refs.get(key) ?? 0) + 1);
    }
  }

  const d = db();
  tx(() => {
    const ib = d.prepare(
      "INSERT INTO bot_hits (project_id, date, bot, operator, purpose, path, status, hits, origin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'log')",
    );
    for (const [k, hits] of bots) {
      const [date, bot, op, purpose, path, status] = k.split("\t");
      ib.run(projectId, date, bot, op, purpose, path, Number(status), hits);
    }
    const it = d.prepare(
      "INSERT INTO traffic_daily (project_id, date, source, medium, channel, ai_engine, landing_page, sessions, conversions, origin) VALUES (?, ?, ?, 'referral', 'ai', ?, ?, ?, 0, 'log')",
    );
    for (const [k, n] of refs) {
      const [date, host, engine, path] = k.split("\t");
      it.run(projectId, date, host, engine, path, n);
    }
  });
  return { lines, parsed, botHits, aiReferrals };
}
