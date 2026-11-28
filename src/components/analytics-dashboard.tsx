"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Alert, Avatar, Badge, Button, Card, Col, Empty, Flex, Row, Segmented, Space, Statistic, Table, Tabs, Tag, Tooltip, Typography } from "antd";
import { ArrowRightOutlined, DownloadOutlined, InfoCircleOutlined, PlusOutlined } from "@ant-design/icons";
import type { EntityStat, PromptRow } from "@/lib/analysis/metrics";
import { TrendChart, StackedBars, type Series } from "./charts";
import { DashboardFilters } from "./dashboard-controls";
import { pct, ENTITY_COLORS } from "./ui";
import { EvidenceDrawer, type EvidenceSelection } from "./evidence-drawer";

type Metric = "rate" | "citedRate" | "sov";
const metrics: Record<Metric, { label: string; definition: string }> = {
  rate: { label: "言及率", definition: "自社名を含む有効回答の割合。市場全体の認知率ではありません。" },
  citedRate: { label: "自社URLの引用率", definition: "回答の出典に自社URLが明示された割合。取得されたソースとは区別します。" },
  sov: { label: "言及シェア", definition: "対象ブランドの言及総数に占める自社の割合。市場シェアではありません。" },
};
type Question = PromptRow & { intentLabel: string; statusLabel: string };
export interface DashboardData {
  pid: number; country: string; runs: { id: number; label: string }[]; run: number; runLabel: string; previousLabel: string | null;
  engine: string; engines: { id: string; label: string }[]; stats: EntityStat[]; previousOwn: EntityStat | null;
  trend: Record<Metric, Record<string, unknown>[]>; questions: Question[]; questionCount: number; responseCount: number;
  domains: { domain: string; typeLabel: string; citedResponses: number; competitorOnly: number }[];
  sourceData: Record<string, unknown>[]; sourceSeries: Series[];
  actions: { id: number; title: string; categoryLabel: string; priority: number }[]; actionCount: number;
  matrix: { engine: string; engineId: string; values: Record<string, number | null> }[];
  weighted: number | null; coverage: number;
}

export function AnalyticsDashboard({ data: d }: { data: DashboardData }) {
  const [metric, setMetric] = useState<Metric>("rate");
  const [evidence, setEvidence] = useState<EvidenceSelection | null>(null);
  const inspect = (selection: Omit<EvidenceSelection, "runId" | "engine">) => setEvidence({ runId: d.run, engine: d.engine, ...selection });
  const router = useRouter(); const pathname = usePathname(); const search = useSearchParams();
  const view = ["overview", "opportunities", "sources"].includes(search.get("view") ?? "") ? search.get("view")! : "overview";
  const base = `/projects/${d.pid}`; const query = `run=${d.run}${d.engine === "all" ? "" : `&engine=${d.engine}`}`;
  const own = d.stats.find(s => s.type === "own")!;
  const missing = d.questions.filter(q => q.status === "competitor_only").length;
  const delta = own.n && d.previousOwn?.n ? own[metric] - d.previousOwn[metric] : null;
  const ranked = [...d.stats].sort((a, b) => b[metric] - a[metric]);
  const series = d.stats.map((s, i) => ({ key: s.key, label: s.type === "own" ? `${s.name}（自社）` : s.name, color: ENTITY_COLORS[i % ENTITY_COLORS.length] }));
  const questionColumns = [
    { title: "質問", dataIndex: "text", key: "text", width: "52%", render: (_: string, q: Question) => <><Link href={`${base}/prompts/${q.promptId}?${query}`}>{q.text}</Link><div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{q.intentLabel} · {q.n}回答</Typography.Text></div></> },
    { title: "自社言及", dataIndex: "ownRate", key: "ownRate", align: "right" as const, render: (v: number, q: Question) => <Button type="text" className="metric-link" aria-label={`${q.text}の自社言及の根拠`} onClick={() => inspect({ promptId: q.promptId, entityKey: own.key, kind: 'mention', title: `自社言及 · ${q.text}` })}>{pct(v)}</Button> },
    { title: "競合言及", key: "competitor", align: "right" as const, render: (_: unknown, q: Question) => <><Button type="text" className="metric-link" onClick={() => inspect({ promptId: q.promptId, entityKey: d.stats.find(s => s.name === q.bestCompetitor?.name)?.key, kind: 'mention', title: `競合言及 · ${q.text}` })}>{pct(q.bestCompetitor?.rate)}</Button><div><Typography.Text type="secondary" style={{ fontSize: 12 }}>{q.bestCompetitor?.name}</Typography.Text></div></> },
    { title: "状況", dataIndex: "statusLabel", key: "status", render: (v: string, q: Question) => <Tag color={q.status === "competitor_only" ? "error" : "warning"}>{v}</Tag> },
    { title: "", key: "evidence", width: 100, render: (_: unknown, q: Question) => <Button size="small" onClick={() => inspect({ promptId: q.promptId, kind: 'all', title: q.text })}>回答を見る</Button> },
  ];
  const questions = (all: boolean) => <Table rowKey="promptId" columns={questionColumns} dataSource={all ? d.questions : d.questions.slice(0, 4)} pagination={all && d.questions.length > 10 ? { pageSize: 10, showSizeChanger: false } : false} scroll={{ x: 650 }} size="middle" locale={{ emptyText: "この条件では競合優勢の質問はありません" }} />;

  const overview = <Space orientation="vertical" size={24} style={{ width: "100%" }}>
    <div className="metric-tabs"><Segmented aria-label="表示指標" value={metric} onChange={value => setMetric(value as Metric)} options={[{ value: "rate", label: "言及率" }, { value: "citedRate", label: "引用率" }, { value: "sov", label: "言及シェア" }]} /></div>
    <Card styles={{ body: { padding: 0 } }}>
      <Row>
        <Col xs={24} xl={15} style={{ padding: 24 }}>
          <Flex align="flex-start" justify="space-between" gap={16}>
            <div><Statistic title={<Space>{metrics[metric].label}<Tooltip title={metrics[metric].definition}><InfoCircleOutlined /></Tooltip></Space>} value={own.n ? own[metric] * 100 : "—"} precision={1} suffix={own.n ? "%" : undefined} styles={{ content: { fontSize: 36, fontWeight: 600, lineHeight: 1.3 } }} />
              <Space size={8} style={{ marginTop: 8 }}>{delta != null && <Tag color={delta > 0 ? "success" : delta < 0 ? "error" : "default"}>{delta > 0 ? "+" : ""}{(delta * 100).toFixed(1)}pt</Tag>}<Typography.Text type="secondary" style={{ fontSize: 12 }}>{d.previousLabel ? "前回計測との差" : "初回計測"}</Typography.Text></Space>
            </div><Typography.Text type="secondary" style={{ fontSize: 12 }}>最大8回の推移</Typography.Text>
          </Flex>
          <Button type="text" className="metric-link" style={{ marginTop: 12, fontSize: 12 }} onClick={() => inspect({ entityKey: own.key, kind: metric === 'citedRate' ? 'citation' : 'mention', title: `${own.name} · ${metrics[metric].label}の根拠` })}>{metric === 'citedRate' ? '明示引用が確認された回答' : '言及が確認された回答'} <ArrowRightOutlined /></Button>
          <div style={{ marginTop: 24 }}><TrendChart data={d.trend[metric]} series={series} height={245} autoScale /></div>
        </Col>
        <Col xs={24} xl={9} className="ranking-column">
          <Typography.Text type="secondary">{metrics[metric].label}ランキング</Typography.Text>
          <Typography.Title level={2} style={{ margin: '10px 0 22px', fontWeight: 500 }}>#{ranked.findIndex(s => s.type === 'own') + 1}<Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: 10 }}>全{ranked.length}ブランド</Typography.Text></Typography.Title>
          <Table rowKey="key" size="middle" pagination={false} scroll={{ x: 320 }} dataSource={ranked} columns={[
            { title: "ブランド", key: "name", render: (_: unknown, s: EntityStat, i: number) => <Space size={10}><Typography.Text type="secondary">{i + 1}</Typography.Text><Avatar size={28} shape="square" style={{ background: "#f5f5f5", color: series.find(t => t.key === s.key)?.color }}>{s.name.slice(0, 1)}</Avatar><span>{s.name}{s.type === "own" && <Tag style={{ marginLeft: 6 }}>自社</Tag>}</span></Space> },
            { title: "割合 ↗", key: "rate", align: "right", render: (_: unknown, s: EntityStat) => <Button className="metric-link" type="text" onClick={() => inspect({ entityKey: s.key, kind: metric === 'citedRate' ? 'citation' : 'mention', title: `${s.name} · ${metrics[metric].label}の根拠` })}>{pct(s.n ? s[metric] : null, 1)}</Button> },
          ]} />
          <Typography.Paragraph type="secondary" style={{ marginTop: 20, fontSize: 12 }}>同じ質問・モデル・計測回の有効回答で比較しています。</Typography.Paragraph>
        </Col>
      </Row>
    </Card>
    <Row gutter={[24, 24]} className="summary-strip">
      <Col xs={24} md={8}><Statistic title="観測した質問" value={d.questionCount} suffix="件" /><Typography.Text type="secondary" style={{ fontSize: 12 }}>{d.responseCount}件の有効回答</Typography.Text></Col>
      <Col xs={24} md={8}><Statistic title="競合だけが言及される質問" value={missing} suffix="件" /><Link href={`${base}/prompts?status=competitor_only&${query}`} style={{ fontSize: 12 }}>回答の違いを確認 <ArrowRightOutlined /></Link></Col>
      <Col xs={24} md={8}><Statistic title="対応待ちの改善" value={d.actionCount} suffix="件" /><Link href={`${base}/actions`} style={{ fontSize: 12 }}>改善タスクを開く <ArrowRightOutlined /></Link></Col>
    </Row>
    <Card title={<><span>改善の機会</span><div className="analysis-section-caption">数値 → 回答・引用元 → 改善タスク</div></>} extra={<Link href={`${base}/prompts?${query}`}>すべての質問 <ArrowRightOutlined /></Link>} styles={{ body: { padding: 0 } }}>{questions(false)}</Card>
  </Space>;
  const opportunities = <Space orientation="vertical" size={24} style={{ width: "100%" }}>
    <Alert type="info" showIcon title="競合との差から、改善対象を選ぶ" description="質問を開くと、保存された回答原文・引用先・原因候補を確認できます。言及率の差は検索需要の大小とは異なります。" />
    <Card title="競合優勢の質問" styles={{ body: { padding: 0 } }}>{questions(true)}</Card>
    <Card title="次に進める改善" extra={<Link href={`${base}/actions`}>すべての改善</Link>}>
      <Table rowKey="id" pagination={false} dataSource={d.actions} columns={[{ title: "改善内容", dataIndex: "title", render: (v: string, a: DashboardData["actions"][number]) => <Link href={`${base}/actions#action-${a.id}`}>{v}</Link> }, { title: "種類", dataIndex: "categoryLabel", render: (v: string) => <Tag>{v}</Tag> }]} />
    </Card>
  </Space>;
  const sources = <Space orientation="vertical" size={24} style={{ width: "100%" }}>
    <Card title="よく引用されるサイト" extra={<Link href={`${base}/sources`}>最新計測・全モデルの引用元</Link>} styles={{ body: { padding: 0 } }}>
      <Table rowKey="domain" dataSource={d.domains} pagination={{ pageSize: 8, showSizeChanger: false }} scroll={{ x: 600 }} columns={[{ title: "ドメイン", dataIndex: "domain" }, { title: "分類", dataIndex: "typeLabel", render: (v: string) => <Tag>{v}</Tag> }, { title: "引用した回答数 ↗", dataIndex: "citedResponses", align: "right", render: (v: number, r: DashboardData['domains'][number]) => <Button type="text" className="metric-link" onClick={() => inspect({ domain: r.domain, kind: 'citation', title: `${r.domain} の引用根拠` })}>{v}</Button> }]} />
    </Card>
    <Card title="モデル別の言及率"><Table rowKey="engine" pagination={false} dataSource={d.matrix} scroll={{ x: 650 }} columns={[{ title: "モデル", dataIndex: "engine" }, ...d.stats.map(s => ({ title: s.name, key: s.key, align: "right" as const, render: (_: unknown, r: DashboardData["matrix"][number]) => <Button className="metric-link" type="text" onClick={() => setEvidence({ runId: d.run, engine: r.engineId, entityKey: s.key, kind: 'mention', title: `${r.engine} · ${s.name}の言及` })}>{pct(r.values[s.key])}</Button> }))]} /></Card>
    <Card title="引用元の構成"><StackedBars horizontal percent height={260} data={d.sourceData} series={d.sourceSeries} /></Card>
    <Row gutter={[24, 24]}><Col xs={24} md={8}><Card><Statistic title="初出1位の割合" value={pct(own.n ? own.firstPlace / own.n : null)} /></Card></Col><Col xs={24} md={8}><Card><Statistic title="検索数加重の言及率" value={pct(d.weighted)} /><Typography.Text type="secondary">検索数設定率 {pct(d.coverage)} · 需要の代理値</Typography.Text></Card></Col><Col xs={24} md={8}><Card><Statistic title="平均初出順位" value={own.avgRank ?? "—"} precision={1} /></Card></Col></Row>
  </Space>;
  return <div className="analytics-workspace">
    <Flex justify="space-between" align="flex-start" wrap gap={16} style={{ marginBottom: 16 }}>
      <div><Typography.Title level={1} style={{ margin: 0, fontSize: 25, letterSpacing: '-.7px' }}>{own.name}<Typography.Text type="secondary" style={{ marginLeft: 12, fontSize: 13, fontWeight: 400 }}>AI検索分析</Typography.Text></Typography.Title></div>
      <Space><Button href={`/api/projects/${d.pid}/export`} icon={<DownloadOutlined />}>エクスポート</Button><Button type="primary" href={`${base}/runs`} icon={<PlusOutlined />}>新しく計測</Button></Space>
    </Flex>
    <Tabs activeKey={view} onChange={value => { const q = new URLSearchParams(search.toString()); q.set("view", value); router.replace(`${pathname}?${q}`, { scroll: false }); }} items={[{ key: "overview", label: "Visibility / 露出" }, { key: "sources", label: "Citations / 引用元" }, { key: "opportunities", label: <Space>Opportunities / 改善<Badge count={d.questions.length} color="#e8e8eb" style={{ color: '#62656c' }} showZero /></Space> }]} />
    <DashboardFilters runs={d.runs} engines={d.engines} run={d.run} engine={d.engine} previousLabel={d.previousLabel} />
    {!own.n ? <Card><Empty description="このモデル・計測回の回答はありません" /></Card> : view === "opportunities" ? opportunities : view === "sources" ? sources : overview}
    <Typography.Paragraph type="secondary" style={{ marginTop: 24, fontSize: 12 }}>{d.questionCount}質問 · {d.responseCount}有効回答 · {d.country} · {d.runLabel}{d.previousLabel ? ` / 比較先：${d.previousLabel}` : ""}。各社APIでの観測値です。一般向けアプリの回答や実際の流入数とは異なります。質問セットが異なる計測回の差分は参考値です。</Typography.Paragraph>
    <EvidenceDrawer projectId={d.pid} selection={evidence} onClose={() => setEvidence(null)} />
  </div>;
}
