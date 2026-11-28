"use client";
import { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useMediaQuery } from '@mantine/hooks';
import { Alert, Anchor, Badge, Box, Button, Group, Paper, Progress, SegmentedControl, SimpleGrid, Stack, Table, Tabs, Text, Title, Tooltip } from '@mantine/core';
import { IconArrowRight, IconDownload, IconInfoCircle, IconPlus } from '@tabler/icons-react';
import type { EntityStat, PromptRow } from '@/lib/analysis/metrics';
import { TrendChart, StackedBars, type Series } from './charts';
import { DashboardFilters } from './dashboard-controls';
import { pct, ENTITY_COLORS } from './ui';
import { EvidenceDrawer, type EvidenceSelection } from './evidence-drawer';

type Metric = 'rate' | 'citedRate' | 'sov';
const metrics: Record<Metric, { label: string; definition: string }> = {
  rate: { label: '自社の言及率', definition: '有効回答のうち、自社名に言及した回答の割合です。' },
  citedRate: { label: '自社URLの引用率', definition: '有効回答のうち、自社URLを明示引用した回答の割合です。' },
  sov: { label: 'ブランド言及シェア', definition: '対象ブランドの言及総数に占める自社の割合。市場シェアではありません。' },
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
  const [metric, setMetric] = useState<Metric>('rate');
  const first = d.questions[0];
  const [evidence, setEvidence] = useState<EvidenceSelection | null>(first ? { runId: d.run, engine: d.engine, promptId: first.promptId, kind: 'all', title: first.text } : null);
  const [mobileEvidenceOpen, setMobileEvidenceOpen] = useState(false);
  const desktop = useMediaQuery('(min-width: 1200px)', false);
  const inspect = (selection: Omit<EvidenceSelection, 'runId' | 'engine'>, engine = d.engine) => { setEvidence({ runId: d.run, engine, ...selection }); setMobileEvidenceOpen(true); };
  const router = useRouter(); const path = usePathname(); const search = useSearchParams();
  const view = ['overview','opportunities','sources'].includes(search.get('view') ?? '') ? search.get('view')! : 'overview';
  const base = `/projects/${d.pid}`; const query = `run=${d.run}${d.engine === 'all' ? '' : `&engine=${d.engine}`}`;
  const own = d.stats.find(s => s.type === 'own')!;
  const ranked = [...d.stats].sort((a,b) => b[metric] - a[metric]);
  const series = d.stats.map((s,i) => ({ key: s.key, label: s.name, color: s.type === 'own' ? '#176b63' : ['#8297ab','#b49a72','#9787a5'][i % 3] }));
  const gaps = d.questions.filter(q => q.status === 'competitor_only').length;
  const metricButton = (value: number | null | undefined, title: string, selection: Omit<EvidenceSelection,'runId'|'engine'>, engine?: string) => <Button variant="subtle" size="compact-xs" className="metric-link" aria-label={title} onClick={() => inspect(selection, engine)}>{pct(value, 1)}</Button>;
  const questionTable = (all = false) => <Table.ScrollContainer minWidth={570}><Table verticalSpacing="md" horizontalSpacing="md" highlightOnHover className="question-results">
    <Table.Thead><Table.Tr><Table.Th>質問</Table.Th><Table.Th ta="right">自社言及</Table.Th><Table.Th ta="right">競合言及</Table.Th><Table.Th>状況</Table.Th></Table.Tr></Table.Thead>
    <Table.Tbody>{(all ? d.questions : d.questions.slice(0, 5)).map(q => <Table.Tr key={q.promptId} data-selected={evidence?.promptId === q.promptId || undefined}>
      <Table.Td><Anchor component="button" type="button" ta="left" size="sm" fw={500} c="var(--text)" onClick={() => inspect({ promptId: q.promptId, kind: 'all', title: q.text })}>{q.text}</Anchor><Text size="xs" c="dimmed" mt={4}>{q.intentLabel} · {q.n}回答</Text></Table.Td>
      <Table.Td ta="right">{metricButton(q.ownRate, `${q.text}の自社言及の根拠`, { promptId: q.promptId, entityKey: own.key, kind: 'mention', title: `自社言及 · ${q.text}` })}</Table.Td>
      <Table.Td ta="right">{metricButton(q.bestCompetitor?.rate, `${q.text}の競合言及の根拠`, { promptId: q.promptId, entityKey: d.stats.find(s => s.name === q.bestCompetitor?.name)?.key, kind: 'mention', title: `競合言及 · ${q.text}` })}<Text size="10px" c="dimmed" mt={4}>{q.bestCompetitor?.name}</Text></Table.Td>
      <Table.Td><Badge size="xs" color={q.status === 'competitor_only' ? 'orange' : 'gray'}>{q.statusLabel}</Badge></Table.Td>
    </Table.Tr>)}</Table.Tbody>
  </Table>{!d.questions.length && <Text c="dimmed" p="lg" ta="center">この条件では競合優勢の質問はありません。</Text>}</Table.ScrollContainer>;
  const overview = <Stack gap={20}>
    <SimpleGrid cols={{ base: 1, xs: 3 }} spacing="md">{(['rate','citedRate','sov'] as Metric[]).map(m => {
      const delta = own.n && d.previousOwn?.n ? own[m] - d.previousOwn[m] : null;
      return <Paper key={m} p="lg" className="kpi-card"><Group justify="space-between" gap={4}><Text size="xs" c="dimmed">{metrics[m].label}</Text><Tooltip label={metrics[m].definition} multiline w={240}><IconInfoCircle size={14} color="#8c9693" /></Tooltip></Group>
        <Group mt={14} gap={10} align="baseline"><Anchor component="button" type="button" className="kpi-value" onClick={() => inspect({ entityKey: own.key, kind: m === 'citedRate' ? 'citation' : 'mention', title: `${own.name} · ${metrics[m].label}` })}>{pct(own.n ? own[m] : null, 1)}</Anchor>{delta != null && <Badge size="xs" color={delta >= 0 ? 'ocean' : 'red'}>{delta > 0 ? '+' : ''}{(delta * 100).toFixed(1)}pt</Badge>}</Group>
        <Text size="10px" c="dimmed" mt={7}>{m === 'sov' ? '対象ブランド内の割合' : '数値から根拠を確認'}</Text></Paper>;
    })}</SimpleGrid>
    <div className="analysis-grid"><Paper p="lg"><Group justify="space-between" mb={12}><Text fw={600} size="sm">言及・引用の推移</Text><Text size="10px" c="dimmed">直近{d.trend[metric].length}回</Text></Group><SegmentedControl size="xs" value={metric} onChange={v => setMetric(v as Metric)} data={[{ value:'rate',label:'言及率' },{value:'citedRate',label:'引用率'},{value:'sov',label:'シェア'}]} mb={18} /><TrendChart data={d.trend[metric]} series={series} height={205} autoScale /></Paper>
      <Paper p="lg"><Group justify="space-between" mb={18}><Text fw={600} size="sm">競合との比較</Text><Text size="10px" c="dimmed">{metric === 'rate' ? '言及率' : metric === 'citedRate' ? '引用率' : 'シェア'}</Text></Group><Stack gap={17}>{ranked.map((s,i) => <Box key={s.key}><Group justify="space-between" gap={6} wrap="nowrap"><Group gap={7} wrap="nowrap"><Text size="xs" c="dimmed">{i+1}</Text><Text size="xs" fw={s.type === 'own' ? 600 : 400}>{s.name}</Text>{s.type === 'own' && <Badge size="xs">自社</Badge>}</Group>{metricButton(s.n ? s[metric] : null, `${s.name}の${metric}の根拠`, { entityKey: s.key, kind: metric === 'citedRate' ? 'citation' : 'mention', title: `${s.name}の根拠` })}</Group><Progress value={s[metric]*100} size={3} radius="xl" color={s.type === 'own' ? 'ocean' : 'gray.3'} mt={7} /></Box>)}</Stack></Paper></div>
    <Paper><Group p="lg" justify="space-between"><Group gap={8}><Text fw={600} size="sm">優先して確認する質問</Text><Badge color="gray" size="sm">{d.questions.length}件</Badge></Group><Anchor component={Link} href={`${base}/prompts?${query}`} size="xs">すべての質問 →</Anchor></Group>{questionTable()}<Group px="lg" py="sm" justify="space-between"><Text size="10px" c="dimmed">質問を選択すると右側に回答・引用元を表示</Text><Text size="10px" c="dimmed">{Math.min(d.questions.length,5)} / {d.questions.length}質問</Text></Group></Paper>
    <SimpleGrid cols={{ base: 1, xs: 2 }}><Paper p="md"><Group justify="space-between"><div><Text size="xs" c="dimmed">競合のみ言及される質問</Text><Text size="xl" fw={600} mt={5}>{gaps}<Text component="span" size="xs" c="dimmed" ml={5}>件</Text></Text></div><Button component="a" variant="subtle" size="xs" href={`${base}/prompts?status=competitor_only&${query}`} rightSection={<IconArrowRight size={14} />}>比較する</Button></Group></Paper><Paper p="md"><Group justify="space-between"><div><Text size="xs" c="dimmed">対応待ちの改善タスク</Text><Text size="xl" fw={600} mt={5}>{d.actionCount}<Text component="span" size="xs" c="dimmed" ml={5}>件</Text></Text></div><Button component="a" variant="subtle" size="xs" href={`${base}/actions`} rightSection={<IconArrowRight size={14} />}>タスクへ</Button></Group></Paper></SimpleGrid>
  </Stack>;
  const opportunities = <Stack gap="lg"><Alert color="ocean" title="根拠を確かめて、次の改善を決める">質問の回答・引用先を確認し、根拠を選択して改善タスクに引き継げます。</Alert><Paper>{questionTable(true)}</Paper><Paper p="lg"><Text fw={600} mb="md">進行中の改善</Text><Stack>{d.actions.map(a => <Group key={a.id} justify="space-between" wrap="nowrap"><Anchor component={Link} href={`${base}/actions#action-${a.id}`} size="sm">{a.title}</Anchor><Badge color="gray" size="xs">{a.categoryLabel}</Badge></Group>)}{!d.actions.length && <Text c="dimmed" size="sm">改善タスクはまだありません。</Text>}</Stack></Paper></Stack>;
  const sources = <Stack gap="lg"><Paper><Text p="lg" fw={600}>よく引用されるサイト</Text><Table.ScrollContainer minWidth={500}><Table horizontalSpacing="lg" verticalSpacing="md"><Table.Thead><Table.Tr><Table.Th>ドメイン</Table.Th><Table.Th>分類</Table.Th><Table.Th ta="right">引用した回答数</Table.Th></Table.Tr></Table.Thead><Table.Tbody>{d.domains.map(r => <Table.Tr key={r.domain}><Table.Td>{r.domain}</Table.Td><Table.Td><Badge color="gray" size="xs">{r.typeLabel}</Badge></Table.Td><Table.Td ta="right"><Button className="metric-link" variant="subtle" size="compact-xs" onClick={() => inspect({ domain:r.domain,kind:'citation',title:`${r.domain} の引用根拠` })}>{r.citedResponses}</Button></Table.Td></Table.Tr>)}</Table.Tbody></Table></Table.ScrollContainer>{!d.domains.length && <Text p="lg" c="dimmed">明示引用の記録がありません。</Text>}</Paper>
    <Paper p="lg"><Text fw={600} mb="md">モデル別の言及率</Text><Table.ScrollContainer minWidth={550}><Table verticalSpacing="md"><Table.Thead><Table.Tr><Table.Th>モデル</Table.Th>{d.stats.map(s=><Table.Th key={s.key}>{s.name}</Table.Th>)}</Table.Tr></Table.Thead><Table.Tbody>{d.matrix.map(r=><Table.Tr key={r.engineId}><Table.Td>{r.engine}</Table.Td>{d.stats.map(s=><Table.Td key={s.key}>{metricButton(r.values[s.key], `${r.engine} ${s.name}の根拠`,{entityKey:s.key,kind:'mention',title:`${r.engine} · ${s.name}`},r.engineId)}</Table.Td>)}</Table.Tr>)}</Table.Tbody></Table></Table.ScrollContainer></Paper><Paper p="lg"><Text fw={600} mb="md">引用元の構成</Text><StackedBars horizontal percent height={240} data={d.sourceData} series={d.sourceSeries} /></Paper>
    <Paper p="lg"><Group justify="space-between"><div><Text size="xs" c="dimmed">平均初出順位</Text><Text fw={600}>{own.avgRank?.toFixed(1) ?? '—'}</Text></div><div><Text size="xs" c="dimmed">初出1位の割合</Text><Text fw={600}>{pct(own.n ? own.firstPlace / own.n : null)}</Text></div><div><Text size="xs" c="dimmed">検索数加重の言及率（代理値）</Text><Text fw={600}>{pct(d.weighted)}</Text><Text size="xs" c="dimmed">検索数設定率 {pct(d.coverage)}</Text></div></Group></Paper></Stack>;
  return <div className="analysis-workbench"><section className="analysis-main">
    <Group justify="space-between" align="flex-start" mb={20}><div><Title order={1} size={26} style={{letterSpacing:'-.7px'}}>AI検索の状況</Title><Text size="xs" c="dimmed" mt={7}>自社の露出を理解し、根拠から次の改善へ。</Text></div><Group gap={8}><Tooltip label="CSVエクスポート"><Button component="a" variant="default" px={10} aria-label="エクスポート" href={`/api/projects/${d.pid}/export?run=${d.run}`}><IconDownload size={16}/></Button></Tooltip><Button component="a" href={`${base}/runs`} leftSection={<IconPlus size={15}/>}>新しく計測</Button></Group></Group>
    <Tabs value={view} onChange={v=>{const q=new URLSearchParams(search.toString());q.set('view',v??'overview');router.replace(`${path}?${q}`,{scroll:false});}} mb="lg"><Tabs.List><Tabs.Tab value="overview">概要</Tabs.Tab><Tabs.Tab value="sources">引用・モデル</Tabs.Tab><Tabs.Tab value="opportunities" rightSection={<Badge color="gray" size="xs">{d.questions.length}</Badge>}>改善の機会</Tabs.Tab></Tabs.List></Tabs>
    <DashboardFilters runs={d.runs} engines={d.engines} run={d.run} engine={d.engine} previousLabel={d.previousLabel}/>
    <Text size="xs" c="dimmed" mb={16}>{d.questionCount}質問 · {d.responseCount}有効回答 · {d.country}</Text>
    {!own.n ? <Paper p="xl"><Text c="dimmed" ta="center">この条件の回答はありません。モデルや計測回を変更してください。</Text></Paper> : view==='sources'?sources:view==='opportunities'?opportunities:overview}
    <Text size="10px" c="dimmed" mt={20} lh={1.8}>各社APIでの観測値です。一般向けアプリの回答や実際の流入数とは異なります。質問セットが異なる計測回の差分は参考値です。</Text>
  </section><aside className="analysis-evidence" aria-label="選択した回答と引用元">{desktop && <EvidenceDrawer projectId={d.pid} selection={evidence} variant="panel" onClose={()=>setEvidence(null)}/>}</aside>
    {!desktop && <EvidenceDrawer projectId={d.pid} selection={mobileEvidenceOpen?evidence:null} onClose={()=>setMobileEvidenceOpen(false)}/>}
  </div>;
}
