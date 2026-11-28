"use client";

import { useState } from "react";
import { Accordion, Anchor, Badge, Button, Code, Group, Stack, Text } from "@mantine/core";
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
    <Accordion variant="separated" radius="md" mt="md">
      <Accordion.Item value="evidence">
        <Accordion.Control>保存した根拠{ids.length ? ` · ${ids.length}回答` : ""}</Accordion.Control>
        <Accordion.Panel>
          <Stack gap="sm">
            <Group gap={5}>
              {runId && <Badge variant="light" color="gray">計測 #{runId}</Badge>}<Badge variant="light" color="gray">モデル: {engine}</Badge>
              {promptId && <Badge variant="light" color="gray">質問 #{promptId}</Badge>}
              <Badge variant="light" color="gray">条件: {kind === "mention" ? "言及" : kind === "citation" ? "明示引用" : "すべて"}</Badge>
              {text(conditions.entityKey) && <Badge variant="outline" color="gray">{text(conditions.entityKey)}</Badge>}
              {text(conditions.domain) && <Badge variant="outline" color="gray">{text(conditions.domain)}</Badge>}
            </Group>
            {!!ids.length && <div><Text fw={500} size="sm" mb={6}>選択した回答ID</Text><Group gap={5}>{ids.map((id) => <Badge key={id} variant="light">#{id}</Badge>)}</Group></div>}
            {!!urls.length && <div><Text fw={500} size="sm" mb={6}>保存時の明示引用URL</Text><Stack gap={4}>{urls.map((url) => {
              let safe = false; try { safe = ["https:", "http:"].includes(new URL(url).protocol); } catch {}
              return <Text key={url} size="sm" style={{ overflowWrap: "anywhere" }}>{safe ? <Anchor href={url} target="_blank" rel="noreferrer" size="sm">{url}</Anchor> : url}</Text>;
            })}</Stack></div>}
            {selection && <div><Button variant="light" size="sm" onClick={() => setOpen(true)}>{ids.length ? "保存した回答と引用元を見る" : "保存した条件で回答を確認"}</Button><Text size="xs" c="dimmed" mt={8}>{ids.length ? "タスク作成時に選択した回答を開きます。" : "保存した計測・モデルの条件で回答を開きます。"}</Text></div>}
            <Accordion variant="default"><Accordion.Item value="raw"><Accordion.Control>保存データの詳細</Accordion.Control><Accordion.Panel><Code block style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{JSON.stringify(evidence, null, 2)}</Code></Accordion.Panel></Accordion.Item></Accordion>
          </Stack>
        </Accordion.Panel>
      </Accordion.Item>
    </Accordion>
    <EvidenceDrawer projectId={projectId} selection={open ? selection : null} onClose={() => setOpen(false)} />
  </>;
}
