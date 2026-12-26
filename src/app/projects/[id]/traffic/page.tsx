import { db } from "@/lib/db";
import { ENGINE_LABELS, getProject, latestDoneRun, type EngineId } from "@/lib/models";
import { PURPOSE_LABELS, type BotPurpose } from "@/lib/site/bots";
import { ga4Configured, ga4ServiceEmail } from "@/lib/site/ga4";
import { getConnection, googleOAuthAvailable } from "@/lib/site/google-oauth";
import { gscSummary } from "@/lib/site/gsc";
import { clearTrafficAction, importTrafficCsvAction, syncGa4Action, syncGscAction } from "@/app/actions";
import { Card, ENGINE_COLORS, num, PageHeader, pct, Stat, StatusBadge } from "@/components/ui";
import { StackedAreaChart, StackedBars, TrendChart } from "@/components/charts";
import { SubmitButton } from "@/components/submit";
import { LogUpload } from "./upload";
import { GoogleConnectionPanel, GoogleNotice, GscReport } from "./google";
import { DataTable } from "@/components/data-table";
import { Button } from "@mantine/core";

const PURPOSE_COLORS: Record<BotPurpose, string> = { user: "var(--s1)", search: "var(--s2)", training: "var(--s3)", other: "var(--s4)" };

export default async function TrafficPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ days?: string; google?: string }> }) {
  const { id } = await params;
  const sp = await searchParams;
  const pid = Number(id);
  const p = getProject(pid)!;
  const days = Number(sp.days ?? 90);
  const since = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  const d = db();

  const daily = d
    .prepare("SELECT date, channel, COALESCE(ai_engine,'') engine, SUM(sessions) s, SUM(conversions) c FROM traffic_daily WHERE project_id = ? AND date >= ? GROUP BY date, channel, engine ORDER BY date")
    .all(pid, since) as { date: string; channel: string; engine: string; s: number; c: number }[];
  const hasTraffic = daily.length > 0;
  const gscConn = getConnection(pid, "gsc");
  const gsc = gscSummary(pid);
  const hasGsc = gsc.overall.n > 0;
  const ga4Conn = getConnection(pid, "ga4");
  const ga4Oauth = !!ga4Conn || googleOAuthAvailable("ga4");
  // 従来のサービスアカウント方式。Google連携に接続したプロジェクトでは使わない
  const ga4Legacy = !ga4Conn && (ga4Configured() || !ga4Oauth);
  const aiEngines = [...new Set(daily.filter((r) => r.channel === "ai").map((r) => r.engine))];

  // 週次に集約（日次はノイズが大きい）
  // 月曜始まりの週。サーバーのタイムゾーン/夏時間に左右されないよう UTC で計算する
  const week = (date: string) => {
    const t = new Date(`${date}T00:00:00Z`);
    t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
    return t.toISOString().slice(5, 10);
  };
  const byWeek = new Map<string, Record<string, number>>();
  for (const r of daily) {
    const w = week(r.date);
    const row = byWeek.get(w) ?? {};
    if (r.channel === "ai") row[r.engine] = (row[r.engine] ?? 0) + r.s;
    row[`ch_${r.channel}`] = (row[`ch_${r.channel}`] ?? 0) + r.s;
    row[`cv_${r.channel}`] = (row[`cv_${r.channel}`] ?? 0) + r.c;
    byWeek.set(w, row);
  }
  const weeks = [...byWeek.entries()].map(([x, v]) => ({ x, ...Object.fromEntries(aiEngines.map((e) => [e, 0])), ...v }));
  const aiShare = [...byWeek.entries()].map(([x, w]) => {
    const ai = w.ch_ai ?? 0;
    const all = ai + (w.ch_organic ?? 0) + (w.ch_other ?? 0);
    return { x, share: all ? ai / all : 0 };
  });

  const tot = d
    .prepare("SELECT channel, SUM(sessions) s, SUM(conversions) c FROM traffic_daily WHERE project_id = ? AND date >= ? GROUP BY channel")
    .all(pid, since) as { channel: string; s: number; c: number }[];
  const t = (ch: string) => tot.find((x) => x.channel === ch) ?? { s: 0, c: 0 };

  // クローラー
  const bots = d
    .prepare("SELECT bot, operator, purpose, SUM(hits) hits, SUM(CASE WHEN status >= 400 THEN hits ELSE 0 END) errors FROM bot_hits WHERE project_id = ? AND date >= ? GROUP BY bot ORDER BY hits DESC")
    .all(pid, since) as { bot: string; operator: string; purpose: BotPurpose; hits: number; errors: number }[];
  const hasBots = bots.length > 0;
  const botWeeks = new Map<string, Record<string, number>>();
  for (const r of d.prepare("SELECT date, purpose, SUM(hits) h FROM bot_hits WHERE project_id = ? AND date >= ? AND operator != 'Google' AND operator != 'Microsoft' GROUP BY date, purpose").all(pid, since) as { date: string; purpose: string; h: number }[]) {
    const w = week(r.date);
    const row = botWeeks.get(w) ?? {};
    row[r.purpose] = (row[r.purpose] ?? 0) + r.h;
    botWeeks.set(w, row);
  }

  // ページ単位の整合: 引用(外部計測) → AIによる取得(ログ) → AI流入(GA4) → CV
  const run = latestDoneRun(pid);
  const cited = run
    ? (d.prepare(
        `SELECT c.url, COUNT(*) n FROM citations c JOIN responses r ON r.id = c.response_id WHERE r.run_id = ? AND c.source_type = 'own' AND c.cited = 1 GROUP BY c.url`,
      ).all(run.id) as { url: string; n: number }[])
    : [];
  const pathOf = (u: string) => {
    try { return new URL(u).pathname.replace(/\/$/, "") || "/"; } catch { return u; }
  };
  const citedByPath = new Map<string, number>();
  for (const c of cited) citedByPath.set(pathOf(c.url), (citedByPath.get(pathOf(c.url)) ?? 0) + c.n);
  const fetchByPath = new Map((d.prepare("SELECT path, SUM(hits) n FROM bot_hits WHERE project_id = ? AND date >= ? AND purpose = 'user' AND status < 400 GROUP BY path").all(pid, since) as { path: string; n: number }[]).map((r) => [r.path.replace(/\/$/, "") || "/", r.n]));
  const aiByPath = new Map((d.prepare("SELECT landing_page lp, SUM(sessions) s, SUM(conversions) c FROM traffic_daily WHERE project_id = ? AND date >= ? AND channel = 'ai' GROUP BY lp").all(pid, since) as { lp: string; s: number; c: number }[]).map((r) => [r.lp.split("?")[0].replace(/\/$/, "") || "/", r]));
  const paths = [...new Set([...citedByPath.keys(), ...fetchByPath.keys(), ...aiByPath.keys()])]
    .map((path) => ({ path, cited: citedByPath.get(path) ?? 0, fetch: fetchByPath.get(path) ?? 0, ai: aiByPath.get(path)?.s ?? 0, cv: aiByPath.get(path)?.c ?? 0 }))
    .sort((a, b) => b.ai + b.fetch - (a.ai + a.fetch))
    .slice(0, 20);

  return (
    <div className="space-y-5">
      <PageHeader
        title="流入・クローラー"
        sub="外から測った「AIでの見え方」と、サイト側の実データ（AIによるページ取得・AI経由流入・CV）を突き合わせます。"
        right={
          <form className="flex items-center gap-2">
            <select name="days" defaultValue={String(days)} className="input w-auto py-1.5">
              <option value="28">直近28日</option><option value="90">直近90日</option><option value="180">直近180日</option>
            </select>
            <Button variant="filled" type="submit">表示</Button>
          </form>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="AIアシスタント経由セッション" value={hasTraffic ? num(t("ai").s) : "—"} sub={hasTraffic ? `CV ${num(Math.round(t("ai").c))} ・ CVR ${pct(t("ai").s ? t("ai").c / t("ai").s : null, 1)}` : <a href="#data-import" className="underline">期間内データなし · 流入データを取り込む</a>} />
        <Stat label="自然検索セッション" value={hasTraffic ? num(t("organic").s) : "—"} sub={hasTraffic ? `CV ${num(Math.round(t("organic").c))} ・ CVR ${pct(t("organic").s ? t("organic").c / t("organic").s : null, 1)}` : "期間内データなし"} />
        <Stat label="AI経由の比率" value={hasTraffic && t("ai").s + t("organic").s + t("other").s > 0 ? pct(t("ai").s / (t("ai").s + t("organic").s + t("other").s), 1) : "—"} sub={hasTraffic ? "全セッションに占める割合" : "期間内データなし"} />
        <Stat label="AIによるページ取得" value={hasBots ? num(bots.filter((b) => b.purpose === "user").reduce((s, b) => s + b.hits - b.errors, 0)) : "—"} sub={hasBots ? "ユーザー起点の取得ログ（成功応答）" : <a href="#data-import" className="underline">期間内データなし · ログを取り込む</a>} />
      </div>

      {hasTraffic ? (
        <div className="grid gap-5 xl:grid-cols-2">
          <Card title="AI経由セッション（週次・エンジン別）" sub="リファラー / utm_source / GA4の AI Assistant チャネルから判定">
            <StackedAreaChart data={weeks} series={aiEngines.map((e) => ({ key: e, label: ENGINE_LABELS[e as EngineId] ?? (e === "other_ai" ? "その他AI" : e), color: ENGINE_COLORS[e] ?? "var(--s8)" }))} />
          </Card>
          <Card title="全セッションに占めるAI経由の比率（週次）" sub="自然検索との比較は比率で見る（単位の違う2系列を1つの軸に載せない）">
            <TrendChart data={aiShare} series={[{ key: "share", label: "AI経由比率", color: "var(--s1)" }]} autoScale height={260} />
          </Card>
        </div>
      ) : (
        <Card title="流入データがまだありません"><p className="muted text-sm">下のGA4連携・CSV取込・アクセスログ取込から登録してください。</p></Card>
      )}

      {hasGsc ? <GscReport data={gsc} /> : null}

      <Card title="ページ単位の整合チェック" sub="引用・取得ログ・流入・CVをページごとに比較します。各データは個別の観測値で、同じ訪問や回答に紐づくものではありません。— は対象期間のデータなし、または未計測です。">
        {paths.length ? (
          <div className="overflow-x-auto">
            <DataTable columns={[
              { key: "path", title: "ページ", width: 280 }, { key: "cited", title: <>AI回答での引用<br />最新計測</> },
              { key: "fetch", title: <>AIによる取得<br />ログ</> }, { key: "ai", title: "AI経由流入" }, { key: "cv", title: "CV" }, { key: "note", title: "所見" },
            ]} rows={paths.map((r) => ({ key: r.path, cells: {
              path: <span className="break-all">{r.path}</span>, cited: run ? num(r.cited) : "—", fetch: hasBots ? num(r.fetch) : "—",
              ai: hasTraffic ? num(r.ai) : "—", cv: hasTraffic ? num(Math.round(r.cv * 10) / 10) : "—",
              note: run && hasBots && r.fetch > 0 && r.cited === 0 ? <StatusBadge kind="warning">取得あり・計測質問では引用なし</StatusBadge>
                        : hasTraffic && r.cited > 0 && r.ai === 0 ? <StatusBadge kind="warning">引用あり・AI経由流入は未確認</StatusBadge>
                        : !hasTraffic ? <StatusBadge kind="neutral">流入データ未確認</StatusBadge>
                        : r.ai > 0 && r.cv === 0 ? <StatusBadge kind="neutral">流入はあるがCVなし</StatusBadge>
                        : r.ai > 0 ? <StatusBadge kind="good">流入・CVあり</StatusBadge> : null,
            } }))} />
          </div>
        ) : (
          <p className="muted text-sm">計測データ・ログ・GA4のいずれかが揃うと表示されます。</p>
        )}
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="AIクローラーの巡回（週次・目的別）" sub="Google/Bing の通常クローラーを除く。取得回数と、実際の回答での引用回数は別の指標です。">
          {botWeeks.size ? (
            <StackedBars data={[...botWeeks.entries()].map(([x, v]) => ({ x, ...v }))} series={(Object.keys(PURPOSE_LABELS) as BotPurpose[]).map((k) => ({ key: k, label: PURPOSE_LABELS[k], color: PURPOSE_COLORS[k] }))} />
          ) : (
            <p className="muted text-sm">アクセスログを取り込むと表示されます。</p>
          )}
        </Card>
        <Card title="クローラー別" sub="エラー率が高い = robots.txt / WAF / CDN でブロックしている可能性">
          <DataTable columns={[{ key: "bot", title: "UA" }, { key: "operator", title: "運営" }, { key: "purpose", title: "目的" }, { key: "hits", title: "アクセス" }, { key: "red", title: "エラー率" }]} rows={bots.map((b) => {
                const er = b.hits ? b.errors / b.hits : 0;
                return { key: b.bot, cells: {
                  bot: b.bot, operator: b.operator, purpose: PURPOSE_LABELS[b.purpose], hits: num(b.hits),
                  error: er > 0.2 ? <StatusBadge kind="critical">{pct(er)}</StatusBadge> : pct(er),
                } };
              })} />
          <p className="faint mt-2 text-sm">※UAは偽装されうるため、厳密には各社が公開するIPレンジで検証が必要です。</p>
        </Card>
      </div>

      <GoogleNotice code={sp.google} />
      <div id="data-import" className="grid scroll-mt-24 gap-5 lg:grid-cols-2">
        <Card title="Search Console 連携" sub="Google検索と、AI Overviews / AI Mode などの表示・クリック">
          {gscConn || googleOAuthAvailable("gsc") ? (
            <GoogleConnectionPanel projectId={pid} service="gsc">
              <form action={syncGscAction} className="space-y-2">
                <input type="hidden" name="projectId" value={pid} />
                <select name="days" aria-label="取得期間" className="input" defaultValue="90"><option value="28">28日</option><option value="90">90日</option><option value="365">365日</option></select>
                <SubmitButton pending="取得中…">Search Consoleから取得</SubmitButton>
              </form>
            </GoogleConnectionPanel>
          ) : (
            <p className="muted text-sm">未設定（.env の GOOGLE_OAUTH_*）</p>
          )}
          {hasGsc ? <form action={clearTrafficAction} className="mt-3"><input type="hidden" name="projectId" value={pid} /><input type="hidden" name="what" value="gsc" /><Button variant="light" type="submit" color="red">Search Consoleのデータを削除</Button></form> : null}
        </Card>
        <Card title="GA4 連携" sub={!ga4Legacy ? "AIアシスタント経由のセッションとキーイベント" : ga4Configured() ? `サービスアカウント: ${ga4ServiceEmail()}` : "未設定（.env の GA4_SERVICE_ACCOUNT_JSON）"}>
          {ga4Oauth ? (
            <GoogleConnectionPanel projectId={pid} service="ga4">
              <form action={syncGa4Action} className="space-y-2">
                <input type="hidden" name="projectId" value={pid} />
                <select name="days" aria-label="取得期間" className="input" defaultValue="90"><option value="28">28日</option><option value="90">90日</option><option value="365">365日</option></select>
                <SubmitButton pending="取得中…">GA4から取得</SubmitButton>
              </form>
            </GoogleConnectionPanel>
          ) : null}
          {ga4Legacy ? (<div className={ga4Oauth ? "mt-4" : ""}>
          <form action={syncGa4Action} className="space-y-2">
            <input type="hidden" name="projectId" value={pid} />
            <div className="faint text-sm">プロパティID: {p.ga4_property_id || "未設定（プロジェクト設定）"}</div>
            <select name="days" className="input" defaultValue="90"><option value="28">28日</option><option value="90">90日</option><option value="365">365日</option></select>
            <SubmitButton disabled={!ga4Configured() || !p.ga4_property_id} pending="取得中…">GA4から取得</SubmitButton>
          </form>
          <p className="faint mt-2 text-sm">サービスアカウントのメールをGA4プロパティの「閲覧者」に追加してください。</p>
          </div>) : null}
        </Card>
        <Card title="CSV取込" sub="date,source,medium,landing_page,sessions,conversions">
          <form action={importTrafficCsvAction} className="space-y-2">
            <input type="hidden" name="projectId" value={pid} />
            <input type="file" name="file" accept=".csv,text/csv" className="input" />
            <SubmitButton pending="取込中…">取り込む</SubmitButton>
          </form>
        </Card>
        <Card title="アクセスログ取込" sub="Apache/Nginx combined 形式、または JSON Lines（Cloudflare Logpush 等）">
          <LogUpload projectId={pid} />
          <div className="mt-3 flex flex-wrap gap-2">
            <form action={clearTrafficAction}><input type="hidden" name="projectId" value={pid} /><input type="hidden" name="what" value="bots" /><Button variant="light" type="submit" color="red">クローラーデータを削除</Button></form>
            <form action={clearTrafficAction}><input type="hidden" name="projectId" value={pid} /><input type="hidden" name="what" value="traffic" /><Button variant="light" type="submit" color="red">流入データを削除</Button></form>
          </div>
        </Card>
      </div>
    </div>
  );
}
