import { Button } from "@mantine/core";
import {
  connectGoogleAction, disconnectGoogleAction, refreshGooglePropertiesAction, selectGooglePropertyAction,
} from "@/app/actions";
import { DataTable } from "@/components/data-table";
import { SubmitButton } from "@/components/submit";
import { Card, num, pct, Stat, StatusBadge } from "@/components/ui";
import { getConnection, googleOAuthAvailable, GOOGLE_SERVICE_LABELS, type GoogleService } from "@/lib/site/google-oauth";
import type { gscSummary } from "@/lib/site/gsc";

const NOTICES: Record<string, { kind: "good" | "warning"; text: string }> = {
  ok: { kind: "good", text: "Googleに接続しました。使うプロパティを選んでください。" },
  denied: { kind: "warning", text: "Googleの同意画面で許可されなかったため、接続していません。" },
  scope: { kind: "warning", text: "必要な閲覧権限が許可されませんでした。もう一度接続し、権限にチェックを入れてください。" },
  failed: { kind: "warning", text: "Googleとの接続に失敗しました。時間をおいてもう一度お試しください。" },
};

export function GoogleNotice({ code }: { code?: string }) {
  const n = code ? NOTICES[code] : undefined;
  return n ? <div role="status"><StatusBadge kind={n.kind}>{n.text}</StatusBadge></div> : null;
}

/** 接続 → プロパティ選択 → 解除。取得フォームは children で渡す */
export function GoogleConnectionPanel({ projectId, service, children }: { projectId: number; service: GoogleService; children: React.ReactNode }) {
  const label = GOOGLE_SERVICE_LABELS[service];
  const c = getConnection(projectId, service);
  const hidden = <><input type="hidden" name="projectId" value={projectId} /><input type="hidden" name="service" value={service} /></>;
  if (!c) {
    if (!googleOAuthAvailable(service)) return null;
    return (
      <form action={connectGoogleAction} className="space-y-2">
        {hidden}
        <SubmitButton pending="Googleへ移動中…">{label}を連携</SubmitButton>
        <p className="faint text-sm">読み取り専用です。{label}の設定やデータを変更することはありません。</p>
      </form>
    );
  }
  return (
    <div className="space-y-3">
      {c.last_error ? <p role="alert" className="text-sm">{c.last_error}</p> : null}
      <form action={selectGooglePropertyAction} className="space-y-2">
        {hidden}
        <label className="label" htmlFor={`${service}-property`}>プロパティ</label>
        <select key={c.property} id={`${service}-property`} name="property" className="input" defaultValue={c.property} required>
          <option value="" disabled>{c.properties.length ? "選択してください" : "閲覧できるプロパティがありません"}</option>
          {c.properties.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        <SubmitButton ghost disabled={!c.properties.length}>このプロパティを使う</SubmitButton>
      </form>
      {c.property ? children : null}
      <div className="flex flex-wrap gap-2">
        <form action={refreshGooglePropertiesAction}>{hidden}<Button variant="default" type="submit">一覧を更新</Button></form>
        {googleOAuthAvailable(service) ? <form action={connectGoogleAction}>{hidden}<Button variant="default" type="submit">再接続</Button></form> : null}
        <form action={disconnectGoogleAction}>{hidden}<Button variant="light" color="red" type="submit">連携を解除</Button></form>
      </div>
      <p className="faint text-sm">解除しても取得済みのデータは残ります。{c.last_synced_at ? `最終取得: ${c.last_synced_at} UTC` : ""}</p>
    </div>
  );
}

export function GscReport({ data }: { data: ReturnType<typeof gscSummary> }) {
  const { overall, ai, pages, queries } = data;
  const range = overall.first ? `${overall.first} 〜 ${overall.last}（米国太平洋時間）` : "";
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Google検索のクリック" value={num(overall.clicks)} sub={range} />
        <Stat label="Google検索の表示回数" value={num(overall.impressions)} sub="生成AI機能での表示を含む" />
        <Stat label="うち生成AI機能のクリック" value={ai.n ? num(ai.clicks) : "—"} sub={ai.n ? "AI Overviews / AI Mode など" : "データなし"} />
        <Stat label="うち生成AI機能の表示回数" value={ai.n ? num(ai.impressions) : "—"} sub={ai.n ? `全体の ${pct(overall.impressions ? ai.impressions / overall.impressions : null, 1)}` : "データなし"} />
      </div>
      <div className="grid gap-5">
        <Card title="ページ別のGoogle検索と生成AI機能" sub="生成AI機能の表示が多い順。生成AI機能の数値は全体の内数です。">
          <DataTable columns={[
            { key: "page", title: "ページ", width: 240 }, { key: "aiImp", title: <>生成AI<br />表示</> }, { key: "aiClicks", title: <>生成AI<br />クリック</> },
            { key: "imp", title: <>全体<br />表示</> }, { key: "clicks", title: <>全体<br />クリック</> },
          ]} rows={pages.map((r) => ({ key: r.page, cells: {
            page: <span className="break-all">{r.page}</span>, aiImp: num(r.aiImpressions), aiClicks: num(r.aiClicks), imp: num(r.impressions), clicks: num(r.clicks),
          } }))} />
        </Card>
        <Card title="検索キーワード" sub="Google検索全体のクリックが多い順。生成AI機能だけのキーワード別内訳は、GoogleのAPIでは取得できません。">
          <DataTable columns={[
            { key: "query", title: "キーワード", width: 240 }, { key: "clicks", title: "クリック" }, { key: "imp", title: "表示" }, { key: "ctr", title: "CTR" }, { key: "pos", title: "平均順位" },
          ]} rows={queries.map((r) => ({ key: r.query, cells: {
            query: r.query, clicks: num(r.clicks), imp: num(r.impressions), ctr: pct(r.impressions ? r.clicks / r.impressions : null, 1), pos: r.position == null ? "—" : r.position.toFixed(1),
          } }))} />
        </Card>
      </div>
    </div>
  );
}
