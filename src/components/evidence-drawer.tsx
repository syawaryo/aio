"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, Checkbox, Drawer, Empty, Flex, Form, Grid, Input, Select, Skeleton, Space, Tabs, Tag, Typography, theme } from "antd";
import { ArrowLeftOutlined, CheckOutlined, ExportOutlined } from "@ant-design/icons";
import type { EvidenceResponse, EvidenceResult } from "@/lib/evidence";

export type EvidenceSelection = {
  runId: number;
  engine: string;
  promptId?: number;
  entityKey?: string;
  kind?: "mention" | "citation" | "all";
  domain?: string;
  responseIds?: number[];
  title: string;
};

type EvidenceSource = EvidenceResponse["sources"][number];
type TaskFields = { title: string; detail: string; category: string };

const categories = [
  { value: "own_content", label: "自社ページ改善" }, { value: "new_page", label: "新規ページ作成" },
  { value: "technical", label: "技術修正" }, { value: "third_party", label: "第三者メディア掲載・修正依頼" },
  { value: "misinformation", label: "誤情報の訂正" }, { value: "pr", label: "事例・PR・発信" }, { value: "other", label: "その他" },
];
const sourceLabels: Record<string, string> = { own: "自社", competitor: "競合", review: "比較・レビュー", ugc: "ユーザー投稿", media: "メディア", wikipedia: "Wikipedia", gov: "公的機関", other: "その他" };
const engineLabels: Record<string, string> = { chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", perplexity: "Perplexity", grok: "Grok", aio: "Google AI", all: "全モデル" };

function httpUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined; }
  catch { return undefined; }
}

export function EvidenceDrawer({ projectId, selection, onClose }: {
  projectId: number; selection: EvidenceSelection | null; onClose: () => void;
}) {
  // A changed context gets fresh data, selected evidence and form state together.
  if (!selection) return null;
  return <EvidenceSession key={JSON.stringify([projectId, selection])} projectId={projectId} selection={selection} onClose={onClose} />;
}

function EvidenceSession({ projectId, selection, onClose }: {
  projectId: number; selection: EvidenceSelection; onClose: () => void;
}) {
  const { token } = theme.useToken();
  const screens = Grid.useBreakpoint();
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [data, setData] = useState<EvidenceResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [showAllForPrompt, setShowAllForPrompt] = useState(false);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [responseIds, setResponseIds] = useState<number[]>([]);
  const [step, setStep] = useState<"evidence" | "task" | "success">("evidence");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [actionId, setActionId] = useState<number | null>(null);
  const [form] = Form.useForm<TaskFields>();
  const getController = useRef<AbortController | null>(null);
  const postController = useRef<AbortController | null>(null);
  const endpoint = `/api/projects/${projectId}/evidence`;
  const filters = showAllForPrompt ? { ...selection, entityKey: undefined, domain: undefined, kind: "all" as const } : selection;
  const savedResponseKey = selection.responseIds?.join(",");

  useEffect(() => {
    const controller = new AbortController();
    getController.current = controller;
    const params = new URLSearchParams({ run: String(filters.runId), engine: filters.engine, kind: filters.kind ?? "all" });
    if (filters.promptId != null) params.set("promptId", String(filters.promptId));
    if (filters.entityKey) params.set("entityKey", filters.entityKey);
    if (filters.domain) params.set("domain", filters.domain);
    setLoading(true);
    setError("");
    async function load() {
      try {
        const response = await fetch(`${endpoint}?${params}`, { signal: controller.signal, cache: "no-store" });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "根拠となる回答を取得できませんでした。");
        if (!Array.isArray(payload.responses)) throw new Error("回答データの形式を確認できませんでした。");
        if (controller.signal.aborted) return;
        const savedIds = savedResponseKey === undefined ? null : new Set(savedResponseKey.split(",").map(Number));
        const matched: EvidenceResponse[] = savedIds ? payload.responses.filter((response: EvidenceResponse) => savedIds.has(response.id)) : payload.responses;
        setData({ ...payload, responses: matched, total: savedIds ? matched.length : payload.total });
        setActiveId(matched[0]?.id ?? null);
        setResponseIds([]);
      } catch (err) {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "読み込みに失敗しました。");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (getController.current === controller) getController.current = null;
    };
  }, [endpoint, filters.runId, filters.engine, filters.kind, filters.promptId, filters.entityKey, filters.domain, savedResponseKey, retry]);

  useEffect(() => () => postController.current?.abort(), []);

  const closeDrawer = () => {
    getController.current?.abort();
    postController.current?.abort();
    setDrawerOpen(false);
  };

  const responses = data?.responses ?? [];
  const active = responses.find((response) => response.id === activeId);
  const selectedResponses = responses.filter((response) => responseIds.includes(response.id));
  const toggleResponse = (id: number, checked: boolean) => setResponseIds((ids) => checked ? [...new Set([...ids, id])] : ids.filter((value) => value !== id));

  async function createTask(values: TaskFields) {
    if (!responseIds.length || postController.current) return;
    const controller = new AbortController();
    postController.current = controller;
    setSaving(true);
    setSaveError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runId: filters.runId, engine: filters.engine, promptId: filters.promptId,
          entityKey: filters.entityKey, kind: filters.kind ?? "all", domain: filters.domain,
          responseIds, title: values.title.trim(), detail: values.detail?.trim() ?? "", category: values.category }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "タスクを作成できませんでした。");
      const id = payload.id ?? payload.actionId;
      if (!Number.isInteger(id) || id <= 0) throw new Error("作成結果を確認できませんでした。改善アクション画面をご確認ください。");
      if (!controller.signal.aborted) { setActionId(id); setStep("success"); }
    } catch (err) {
      if (!controller.signal.aborted) setSaveError(err instanceof Error ? err.message : "タスクの作成に失敗しました。");
    } finally {
      postController.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  const sourceList = (sources: EvidenceSource[], empty: string) => sources.length ? <Flex vertical gap={12}>
    {sources.map((source, index) => <Card key={`${source.url}-${index}`} size="small">
      <Flex wrap gap={8} style={{ marginBottom: 8 }}><Tag>{sourceLabels[source.type] ?? source.type}</Tag><Typography.Text type="secondary">{source.domain}</Typography.Text></Flex>
      {httpUrl(source.url) ? <Typography.Link href={httpUrl(source.url)} target="_blank" rel="noopener noreferrer" style={{ overflowWrap: "anywhere" }}>{source.title || source.url} <ExportOutlined /></Typography.Link>
        : <Typography.Text>{source.title || source.url}</Typography.Text>}
      <Typography.Paragraph type="secondary" style={{ marginTop: 4, marginBottom: 0, overflowWrap: "anywhere", fontSize: 12 }}>{source.url}</Typography.Paragraph>
    </Card>)}
  </Flex> : <Typography.Paragraph type="secondary">{empty}</Typography.Paragraph>;

  return <Drawer open={drawerOpen} onClose={closeDrawer} afterOpenChange={(open) => { if (!open) onClose(); }} size="min(760px, 100vw)" title={step === "task" ? "根拠から改善タスクを作成" : step === "success" ? "改善タスクを作成しました" : "回答と引用元の根拠"}
    styles={{ body: { padding: screens.sm ? 24 : 16 }, footer: { padding: "16px 24px" } }}
    footer={step === "success" ? <Flex justify="flex-end" gap={8}><Button onClick={closeDrawer}>閉じる</Button><Button type="primary" href={`/projects/${projectId}/actions#action-${actionId}`}>改善タスクを見る</Button></Flex>
      : step === "task" ? <Flex wrap justify="space-between" gap={12}><Button icon={<ArrowLeftOutlined />} onClick={() => setStep("evidence")} disabled={saving}>根拠に戻る</Button><Button type="primary" loading={saving} onClick={() => form.submit()} disabled={!responseIds.length}>タスクを保存</Button></Flex>
        : <Flex wrap justify="space-between" align="center" gap={12}><Typography.Text type="secondary">根拠として {responseIds.length}回答を選択</Typography.Text><Button type="primary" disabled={loading || !!error || !responseIds.length} onClick={() => setStep("task")}>改善タスクを作成</Button></Flex>}>
    <Typography.Paragraph strong style={{ marginBottom: 8 }}>{selection.title}</Typography.Paragraph>
    <Space wrap size={8} style={{ marginBottom: 20 }}><Tag>計測 #{selection.runId}</Tag><Tag>{engineLabels[selection.engine] ?? selection.engine}</Tag>{filters.domain && <Tag>{filters.domain}</Tag>}{showAllForPrompt && <Tag>この質問の全回答</Tag>}</Space>

    {loading ? <div role="status" aria-label="根拠を読み込み中"><Skeleton active paragraph={{ rows: 8 }} /></div>
      : error ? <Alert type="error" showIcon title="回答を読み込めませんでした" description={error} action={<Button onClick={() => setRetry((count) => count + 1)}>再読み込み</Button>} />
        : step === "success" ? <Alert type="success" showIcon icon={<CheckOutlined />} title="選択した回答を根拠として保存しました" description={`${responseIds.length}回答と改善内容をタスクに紐づけました。改善アクション画面で対応状況を管理できます。`} />
          : !responses.length ? <Empty description={selection.responseIds ? "保存した回答IDに一致する根拠が、この計測・条件では見つかりません。" : "この条件に一致する回答はありません。言及・引用の有無で絞り込んでいる場合は、全回答から比較できます。"}>
            {!selection.responseIds && selection.promptId && !showAllForPrompt && (selection.entityKey || selection.domain || selection.kind !== "all") && <Button onClick={() => setShowAllForPrompt(true)}>この質問の全回答を見る</Button>}
          </Empty>
            : <>
              <div style={{ display: step === "evidence" ? "block" : "none" }}>
                <Typography.Paragraph type="secondary">{data?.total ?? responses.length}回答中 {responses.length}回答を表示。回答を開いて確認し、改善の根拠にする回答にチェックを入れてください。</Typography.Paragraph>
                <Flex vertical={!screens.md} gap={20} align="stretch">
                  <Flex vertical gap={8} style={{ width: screens.md ? 220 : "100%", flexShrink: 0, maxHeight: screens.md ? "65vh" : 240, overflowY: "auto" }}>
                    {responses.map((response) => <Card key={response.id} size="small" styles={{ body: { padding: 12 } }} style={{ borderColor: response.id === activeId ? token.colorText : token.colorBorderSecondary, background: response.id === activeId ? token.colorFillAlter : token.colorBgContainer }}>
                      <Checkbox checked={responseIds.includes(response.id)} onChange={(event) => toggleResponse(response.id, event.target.checked)}>根拠に選択</Checkbox>
                      <Button type="text" block onClick={() => setActiveId(response.id)} aria-pressed={response.id === activeId} style={{ height: "auto", padding: "8px 0 0", whiteSpace: "normal", textAlign: "left", justifyContent: "flex-start" }}>
                        <span><Typography.Text type="secondary">回答 #{response.id} · {engineLabels[response.engine] ?? response.engine}</Typography.Text><br />{response.prompt}</span>
                      </Button>
                    </Card>)}
                  </Flex>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {active && <>
                      <Typography.Title level={5} style={{ marginTop: 0 }}>{active.prompt}</Typography.Title>
                      <Tabs key={active.id} items={[
                        { key: "answer", label: "回答原文", children: <>
                          <Space wrap style={{ marginBottom: 16 }}>{active.mentions.map((mention, index) => <Tag key={`${mention.name}-${index}`}>{mention.own ? "自社 · " : "競合 · "}{mention.name}</Tag>)}</Space>
                          <Typography.Paragraph style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.85 }}>{active.answer || "回答本文は保存されていません。"}</Typography.Paragraph>
                        </> },
                        { key: "sources", label: `引用・返却ソース (${active.sources.length})`, children: <>
                          <Typography.Title level={5}>明示引用 ({active.sources.filter((source) => source.cited).length})</Typography.Title>
                          <Typography.Paragraph type="secondary">回答の出典として明示されたURLです。</Typography.Paragraph>
                          {sourceList(active.sources.filter((source) => source.cited), "明示引用の記録はありません。")}
                          <Typography.Title level={5} style={{ marginTop: 24 }}>返却ソース・引用未確認 ({active.sources.filter((source) => !source.cited).length})</Typography.Title>
                          <Typography.Paragraph type="secondary">APIが返したURLです。本文が読まれた・回答に使われたとは断定できません。</Typography.Paragraph>
                          {sourceList(active.sources.filter((source) => !source.cited), "引用未確認の返却ソースはありません。")}
                        </> },
                      ]} />
                    </>}
                  </div>
                </Flex>
              </div>
              <div style={{ display: step === "task" ? "block" : "none" }}>
                <Alert type="info" showIcon title={`${responseIds.length}回答を根拠として紐づけます`} description="回答から分かる事実と、試したい改善を分けて記入してください。" style={{ marginBottom: 20 }} />
                <Form form={form} layout="vertical" requiredMark="optional" onFinish={createTask} disabled={saving}
                  initialValues={{ title: `${selection.title}の改善`.slice(0, 200), detail: "", category: filters.domain ? "third_party" : "own_content" }}>
                  <Form.Item name="title" label="タスク名" rules={[{ required: true, whitespace: true, message: "タスク名を入力してください。" }, { max: 200, message: "200文字以内で入力してください。" }]}><Input maxLength={200} /></Form.Item>
                  <Form.Item name="category" label="改善カテゴリ" rules={[{ required: true }]}><Select options={categories} /></Form.Item>
                  <Form.Item name="detail" label="改善内容" extra="例：回答で不足していた料金条件を、自社の料金ページに追記する。"><Input.TextArea rows={6} maxLength={10000} showCount /></Form.Item>
                </Form>
                <Typography.Title level={5} style={{ marginTop: 24 }}>選択した根拠</Typography.Title>
                <ul style={{ paddingLeft: 20 }}>{selectedResponses.map((response) => <li key={response.id}>{response.prompt} <Typography.Text type="secondary">回答 #{response.id}</Typography.Text></li>)}</ul>
                {saveError && <Alert role="alert" type="error" showIcon title="保存できませんでした" description={saveError} />}
              </div>
            </>}
  </Drawer>;
}
