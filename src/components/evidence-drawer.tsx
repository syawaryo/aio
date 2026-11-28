"use client";

import { useEffect, useRef, useState, useId } from "react";
import { Alert, Anchor, Badge, Box, Button, Checkbox, CloseButton, Drawer, Group, Paper, Select, Skeleton, Stack, Tabs, Text, Textarea, TextInput } from "@mantine/core";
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

export function EvidenceDrawer({ projectId, selection, onClose, variant = "drawer" }: {
  projectId: number; selection: EvidenceSelection | null; onClose: () => void; variant?: "drawer" | "panel";
}) {
  // A changed context gets fresh data, selected evidence and form state together.
  if (!selection) return variant === "panel" ? <Paper radius={0} h="100%" p="lg" style={{ minHeight: 280 }}><Text fw={600} mb="lg">回答と引用元</Text><Stack gap="sm" py="xl"><Text size="sm" c="dimmed">数値から根拠を確認</Text><Text size="sm" c="dimmed">質問や言及率・引用数を選ぶと、回答原文と引用元をここに表示します。</Text></Stack></Paper> : null;
  return <EvidenceSession key={JSON.stringify([projectId, selection])} projectId={projectId} selection={selection} onClose={onClose} variant={variant} />;
}

function EvidenceSession({ projectId, selection, onClose, variant }: {
  projectId: number; selection: EvidenceSelection; onClose: () => void; variant: "drawer" | "panel";
}) {
  const formId = useId();
  const focusOrigin = useRef<HTMLElement | null>(null);
  useEffect(() => { focusOrigin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }, []);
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
  const [fields, setFields] = useState<TaskFields>({ title: `${selection.title}の改善`.slice(0, 200), detail: "", category: selection.domain ? "third_party" : "own_content" });
  const [titleError, setTitleError] = useState("");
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
    if (variant === "panel") {
      const origin = focusOrigin.current;
      onClose();
      requestAnimationFrame(() => { if (origin?.isConnected) origin.focus({ preventScroll: true }); });
    } else setDrawerOpen(false);
  };

  const responses = data?.responses ?? [];
  const active = responses.find((response) => response.id === activeId);
  const selectedResponses = responses.filter((response) => responseIds.includes(response.id));
  const toggleResponse = (id: number, checked: boolean) => setResponseIds((ids) => checked ? [...new Set([...ids, id])] : ids.filter((value) => value !== id));

  async function createTask(values: TaskFields) {
    if (!responseIds.length || postController.current) return;
    if (!values.title.trim()) { setTitleError("タスク名を入力してください。"); return; }
    setTitleError("");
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

  const sourceList = (sources: EvidenceSource[], empty: string) => sources.length ? <Stack gap="xs">
    {sources.map((source, index) => <Paper key={`${source.url}-${index}`} withBorder p="sm" radius="md">
      <Group gap={6} mb={6}><Badge variant="light" color="gray" size="xs">{sourceLabels[source.type] ?? source.type}</Badge><Text size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>{source.domain}</Text></Group>
      {httpUrl(source.url) ? <Anchor href={httpUrl(source.url)} target="_blank" rel="noopener noreferrer" size="sm" style={{ overflowWrap: "anywhere" }}>{source.title || source.url} ↗</Anchor> : <Text size="sm">{source.title || source.url}</Text>}
      <Text mt={4} size="xs" c="dimmed" style={{ overflowWrap: "anywhere" }}>{source.url}</Text>
    </Paper>)}
  </Stack> : <Text size="sm" c="dimmed">{empty}</Text>;

  const heading = step === "task" ? "改善タスクを作成" : step === "success" ? "タスクを作成しました" : "回答と引用元";
  const footer = <Box p="md" style={{ borderTop: "1px solid var(--mantine-color-gray-2)", flexShrink: 0, background: "var(--mantine-color-body)" }}>
    {step === "success" ? <Stack gap="xs"><Button component="a" href={`/projects/${projectId}/actions#action-${actionId}`}>改善タスクを見る</Button><Button variant="subtle" color="gray" onClick={closeDrawer}>閉じる</Button></Stack>
      : step === "task" ? <Stack gap="xs"><Button type="submit" form={formId} loading={saving} disabled={!responseIds.length}>タスクを保存</Button><Button variant="subtle" color="gray" onClick={() => setStep("evidence")} disabled={saving}>← 根拠に戻る</Button></Stack>
        : <Stack gap="xs"><Text size="xs" c="dimmed">根拠として {responseIds.length}回答を選択</Text><Button disabled={loading || !!error || !responseIds.length} onClick={() => setStep("task")}>改善タスクを作成</Button></Stack>}
  </Box>;

  const body = <Box p="lg" style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden" }}>
    <Text size="sm" fw={600} mb="sm" style={{ overflowWrap: "anywhere" }}>{selection.title}</Text>
    <Group gap={5} mb="lg"><Badge variant="outline" color="gray" size="xs">計測 #{selection.runId}</Badge><Badge variant="outline" color="gray" size="xs">{engineLabels[selection.engine] ?? selection.engine}</Badge>{filters.domain && <Badge variant="light" color="gray" size="xs">{filters.domain}</Badge>}{showAllForPrompt && <Badge variant="light" size="xs">この質問の全回答</Badge>}</Group>
    {loading ? <Stack role="status" aria-label="根拠を読み込み中"><Skeleton height={20} /><Skeleton height={80} /><Skeleton height={160} /></Stack>
      : error ? <Alert color="red" title="回答を読み込めませんでした"><Text size="sm" mb="sm">{error}</Text><Button variant="light" color="red" size="xs" onClick={() => setRetry((count) => count + 1)}>再読み込み</Button></Alert>
        : step === "success" ? <Alert color="teal" title="選択した回答を根拠として保存しました">{responseIds.length}回答と改善内容を紐づけました。改善アクション画面で対応状況を管理できます。</Alert>
          : !responses.length ? <Stack py="md"><Text size="sm" c="dimmed">{selection.responseIds ? "保存した回答IDに一致する根拠が、この計測・条件では見つかりません。" : "この条件に一致する回答はありません。全回答から競合との違いを比較できます。"}</Text>
            {!selection.responseIds && selection.promptId && !showAllForPrompt && (selection.entityKey || selection.domain || selection.kind !== "all") && <Button variant="light" onClick={() => setShowAllForPrompt(true)}>この質問の全回答を見る</Button>}
          </Stack>
            : step === "task" ? <Stack gap="md">
              <Alert color="teal" variant="light" title={`${responseIds.length}回答を根拠に紐づけます`}>分かっている事実と、試したい改善を分けて記入してください。</Alert>
              <form id={formId} onSubmit={(event) => { event.preventDefault(); void createTask(fields); }}>
                <Stack gap="md">
                  <TextInput label="タスク名" required maxLength={200} value={fields.title} error={titleError} disabled={saving} onChange={(event) => { const value = event.currentTarget.value; setFields((current) => ({ ...current, title: value })); }} />
                  <Select label="改善カテゴリ" data={categories} value={fields.category} allowDeselect={false} disabled={saving} onChange={(value) => { if (value) setFields((current) => ({ ...current, category: value })); }} />
                  <Textarea label="改善内容" description="例：回答で不足していた料金条件を、料金ページに追記する。" minRows={6} autosize maxLength={10000} value={fields.detail} disabled={saving} onChange={(event) => { const value = event.currentTarget.value; setFields((current) => ({ ...current, detail: value })); }} />
                </Stack>
              </form>
              <Text size="sm" fw={600}>選択した根拠</Text>
              <Stack gap={6}>{selectedResponses.map((response) => <Text key={response.id} size="xs" c="dimmed">回答 #{response.id} · {response.prompt}</Text>)}</Stack>
              {saveError && <Alert role="alert" color="red" title="保存できませんでした">{saveError}</Alert>}
            </Stack> : <Stack gap="md">
              <Text size="xs" c="dimmed">{data?.total ?? responses.length}回答中 {responses.length}回答を表示</Text>
              <Select label="回答を切り替え" size="sm" searchable allowDeselect={false} value={activeId == null ? null : String(activeId)} data={responses.map((response) => ({ value: String(response.id), label: `#${response.id} · ${engineLabels[response.engine] ?? response.engine} · ${response.prompt}` }))} onChange={(value) => { if (value) setActiveId(Number(value)); }} comboboxProps={{ withinPortal: true }} />
              {active && <>
                <Checkbox label={`回答 #${active.id}を根拠に選択`} checked={responseIds.includes(active.id)} onChange={(event) => toggleResponse(active.id, event.currentTarget.checked)} size="sm" />
                <Text size="sm" fw={500}>{active.prompt}</Text>
                <Tabs key={active.id} defaultValue="answer">
                  <Tabs.List grow><Tabs.Tab value="answer">回答原文</Tabs.Tab><Tabs.Tab value="sources">引用元 ({active.sources.length})</Tabs.Tab></Tabs.List>
                  <Tabs.Panel value="answer" pt="md">
                    <Group gap={5} mb="sm">{active.mentions.map((mention, index) => <Badge key={`${mention.name}-${index}`} color={mention.own ? "teal" : "gray"} variant="light" size="xs">{mention.own ? "自社 · " : "競合 · "}{mention.name}</Badge>)}</Group>
                    <Text size="sm" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", lineHeight: 1.9 }}>{active.answer || "回答本文は保存されていません。"}</Text>
                  </Tabs.Panel>
                  <Tabs.Panel value="sources" pt="md">
                    <Text size="sm" fw={600} mb={5}>明示引用 ({active.sources.filter((source) => source.cited).length})</Text>
                    <Text size="xs" c="dimmed" mb="sm">回答の出典として明示されたURLです。</Text>
                    {sourceList(active.sources.filter((source) => source.cited), "明示引用の記録はありません。")}
                    <Text size="sm" fw={600} mt="xl" mb={5}>返却ソース・引用未確認 ({active.sources.filter((source) => !source.cited).length})</Text>
                    <Text size="xs" c="dimmed" mb="sm">APIが返したURLです。本文が読まれた・回答に使われたとは断定できません。</Text>
                    {sourceList(active.sources.filter((source) => !source.cited), "引用未確認の返却ソースはありません。")}
                  </Tabs.Panel>
                </Tabs>
              </>}
            </Stack>}
  </Box>;

  if (variant === "panel") return <Paper radius={0} h="100%" style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
    <Group justify="space-between" p="md" style={{ borderBottom: "1px solid var(--mantine-color-gray-2)", flexShrink: 0 }}><Text fw={600} size="sm">{heading}</Text><CloseButton onClick={closeDrawer} aria-label="根拠の選択を解除" size="sm" /></Group>
    {body}{footer}
  </Paper>;
  return <Drawer opened={drawerOpen} onClose={closeDrawer} onExitTransitionEnd={onClose} returnFocus position="right" size="min(760px, 100vw)" title={heading} padding={0}
    styles={{ content: { display: "flex", flexDirection: "column" }, body: { display: "flex", flexDirection: "column", flex: 1, minHeight: 0, overflow: "hidden" }, header: { borderBottom: "1px solid var(--mantine-color-gray-2)", padding: "16px 24px" } }}>
    {body}{footer}
  </Drawer>;
}
