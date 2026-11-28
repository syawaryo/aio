"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card as AntCard, Empty as AntEmpty, Flex, Progress, Space, Statistic, Tabs, Tag, Tooltip, Typography } from "antd";
import { CheckCircleOutlined, ClockCircleOutlined, ExclamationCircleOutlined, InfoCircleOutlined, QuestionCircleOutlined, WarningOutlined } from "@ant-design/icons";

export function PageHeader({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <Flex wrap gap={16} justify="space-between" align="flex-start" style={{ marginBottom: 24 }}>
      <div style={{ flex: "1 1 320px", minWidth: 0 }}>
        <Typography.Title level={2} style={{ margin: 0 }}>{title}</Typography.Title>
        {sub && <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0 }}>{sub}</Typography.Paragraph>}
      </div>
      {right && <Space wrap>{right}</Space>}
    </Flex>
  );
}

export function Card({ title, sub, right, children, className = "" }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <AntCard title={title} extra={right} className={className} style={{ minWidth: 0 }}
      styles={{ title: { whiteSpace: "normal" }, body: { minWidth: 0, overflowX: "auto" } }}>
      {sub && <Typography.Paragraph type="secondary">{sub}</Typography.Paragraph>}
      {children}
    </AntCard>
  );
}

export function Stat({ label, value, sub, delta, hint }: {
  label: string; value: ReactNode; sub?: ReactNode; delta?: number | null; hint?: string;
}) {
  const hasDelta = delta != null && Number.isFinite(delta);
  return (
    <AntCard style={{ minWidth: 0, height: "100%" }}>
      <Statistic
        title={<Space size={4}>{label}{hint && <Tooltip title={hint}><Button type="text" size="small" icon={<QuestionCircleOutlined />} aria-label={`${label}の定義`} /></Tooltip>}</Space>}
        value={typeof value === "string" || typeof value === "number" ? value : undefined}
        formatter={() => value ?? "—"}
        styles={{ content: { overflowWrap: "anywhere" } }}
      />
      {(hasDelta || sub) && <Flex vertical gap={8} style={{ marginTop: 12 }}>
        {hasDelta && <div><Tag color={delta > 0 ? "success" : delta < 0 ? "error" : "default"}>
          {delta > 0 ? "▲" : delta < 0 ? "▼" : "±"} {Math.abs(delta * 100).toFixed(1)}pt
        </Tag></div>}
        {sub && <Typography.Text type="secondary">{sub}</Typography.Text>}
      </Flex>}
    </AntCard>
  );
}

const STATUS_STYLE = {
  good: { color: "success", icon: <CheckCircleOutlined /> },
  warning: { color: "warning", icon: <ExclamationCircleOutlined /> },
  serious: { color: "orange", icon: <WarningOutlined /> },
  critical: { color: "error", icon: <ExclamationCircleOutlined /> },
  neutral: { color: "default", icon: <ClockCircleOutlined /> },
} as const;

export function StatusBadge({ kind, children }: { kind: keyof typeof STATUS_STYLE; children: ReactNode }) {
  const status = STATUS_STYLE[kind] ?? STATUS_STYLE.neutral;
  return <Tag color={status.color} icon={status.icon}>{children}</Tag>;
}

export function RateBar({ value, color, ci }: { value: number; color?: string; ci?: [number, number] }) {
  const label = `${(value * 100).toFixed(0)}%`;
  return (
    <Tooltip title={ci ? `95%信頼区間 ${(ci[0] * 100).toFixed(0)}%〜${(ci[1] * 100).toFixed(0)}%` : undefined}>
      <Progress percent={Math.round(value * 100)} strokeColor={color} status="normal" format={() => label} style={{ minWidth: 140 }} />
    </Tooltip>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <AntCard>
      <AntEmpty image={AntEmpty.PRESENTED_IMAGE_SIMPLE} description={<>
        <Typography.Title level={4}>{title}</Typography.Title>
        {children && <Typography.Paragraph type="secondary">{children}</Typography.Paragraph>}
      </>}>
        {action}
      </AntEmpty>
    </AntCard>
  );
}

export function TabLinks({ items, active }: { items: { href: string; label: string; key: string }[]; active: string }) {
  const router = useRouter();
  return <Tabs activeKey={active} items={items.map(({ key, label }) => ({ key, label }))} onChange={(key) => {
    const item = items.find((item) => item.key === key);
    if (item) router.push(item.href);
  }} aria-label="表示切り替え" />;
}

export function DemoBanner() {
  return <Alert type="info" showIcon icon={<InfoCircleOutlined />} title="デモデータ" description="架空のデータで表示しています。ブランド・競合・引用サイトは実在しません。" />;
}
