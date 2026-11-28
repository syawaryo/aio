"use client";

import { useState } from "react";
import { Button, Collapse, Flex, Tag, Typography } from "antd";
import { EvidenceDrawer, type EvidenceSelection } from "./evidence-drawer";

const numberId = (value: unknown): number | undefined => typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : undefined;
const text = (value: unknown): string | undefined => typeof value === "string" ? value : undefined;

export function ActionEvidence({ projectId, evidence, title }: { projectId: number; evidence: Record<string, unknown>; title: string }) {
  const [open, setOpen] = useState(false);
  if (!evidence || !Object.keys(evidence).length) return null;
  const conditions = evidence.conditions && typeof evidence.conditions === "object" && !Array.isArray(evidence.conditions) ? evidence.conditions as Record<string, unknown> : evidence;
  const runId = numberId(conditions.runId);
  const promptId = numberId(conditions.promptId);
  const engine = text(conditions.engine) ?? "all";
  const kind = conditions.kind === "mention" || conditions.kind === "citation" ? conditions.kind : "all";
  const ids = Array.isArray(evidence.responseIds) ? evidence.responseIds.filter((v): v is number => numberId(v) != null) : [];
  const urls = Array.isArray(evidence.citationUrls) ? evidence.citationUrls.filter((v): v is string => typeof v === "string") : [];
  const selection: EvidenceSelection | null = runId ? { runId, promptId, engine, kind, entityKey: text(conditions.entityKey), domain: text(conditions.domain), responseIds: ids.length ? ids : undefined, title } : null;
  return <>
    <Collapse size="small" style={{ marginTop: 16 }} items={[{ key: "evidence", label: `保存した根拠${ids.length ? ` · ${ids.length}回答` : ""}`, children: <Flex vertical gap={12}>
      <Flex wrap gap={4}>
        {runId && <Tag>計測 #{runId}</Tag>}<Tag>モデル: {engine}</Tag>
        {promptId && <Tag>質問 #{promptId}</Tag>}
        <Tag>条件: {kind === "mention" ? "言及" : kind === "citation" ? "明示引用" : "すべて"}</Tag>
        {text(conditions.entityKey) && <Tag>{text(conditions.entityKey)}</Tag>}
        {text(conditions.domain) && <Tag>{text(conditions.domain)}</Tag>}
      </Flex>
      {!!ids.length && <div><Typography.Text strong>選択した回答ID</Typography.Text><div>{ids.map((id) => <Tag key={id}>#{id}</Tag>)}</div></div>}
      {!!urls.length && <div><Typography.Text strong>保存時の明示引用URL</Typography.Text><ul style={{ paddingLeft: 20, marginBottom: 0 }}>{urls.map((url) => {
        let safe = false; try { safe = ["https:", "http:"].includes(new URL(url).protocol); } catch {}
        return <li key={url} style={{ overflowWrap: "anywhere" }}>{safe ? <a href={url} target="_blank" rel="noreferrer">{url}</a> : url}</li>;
      })}</ul></div>}
      {selection && <div><Button onClick={() => setOpen(true)}>{ids.length ? '保存した回答と引用元を見る' : '保存した条件で回答を確認'}</Button><Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{ids.length ? 'タスク作成時に選択した回答を開きます。' : '保存した計測・モデルの条件で回答を開きます。'}</Typography.Paragraph></div>}
      <details><summary>保存データの詳細</summary><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", marginTop: 8 }}>{JSON.stringify(evidence, null, 2)}</pre></details>
    </Flex> }]} />
    <EvidenceDrawer projectId={projectId} selection={open ? selection : null} onClose={() => setOpen(false)} />
  </>;
}
