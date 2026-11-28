"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ActionIcon, Alert, Badge, Box, Card as MantineCard, Flex, Group, Progress, Stack, Tabs, Text, ThemeIcon, Title, Tooltip } from "@mantine/core";
import { IconAlertCircle, IconAlertTriangle, IconCheck, IconClock, IconHelpCircle, IconInbox, IconInfoCircle } from "@tabler/icons-react";

export function PageHeader({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return <Flex wrap="wrap" gap="md" justify="space-between" align="flex-start" mb="lg">
    <Box style={{ flex: "1 1 320px", minWidth: 0 }}><Title order={2}>{title}</Title>{sub && <Text component="div" c="dimmed" size="sm" mt={8}>{sub}</Text>}</Box>
    {right && <Group gap="sm">{right}</Group>}
  </Flex>;
}

export function Card({ title, sub, right, children, className = "" }: {
  title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string;
}) {
  return <MantineCard withBorder padding="lg" radius="md" className={className} style={{ minWidth: 0 }}>
    {(title || right) && <Group justify="space-between" align="flex-start" wrap="wrap" mb="md">{title && <Text component="div" fw={600} style={{ minWidth: 0, overflowWrap: "anywhere" }}>{title}</Text>}{right}</Group>}
    {sub && <Text component="div" size="sm" c="dimmed" mb="md" style={{ overflowWrap: "anywhere" }}>{sub}</Text>}
    <Box style={{ minWidth: 0, overflowX: "auto" }}>{children}</Box>
  </MantineCard>;
}

export function Stat({ label, value, sub, delta, hint }: {
  label: string; value: ReactNode; sub?: ReactNode; delta?: number | null; hint?: string;
}) {
  const hasDelta = delta != null && Number.isFinite(delta);
  return <MantineCard withBorder padding="lg" radius="md" h="100%" style={{ minWidth: 0 }}>
    <Group gap={4}><Text size="sm" c="dimmed">{label}</Text>{hint && <Tooltip label={hint} multiline w={260} events={{ hover: true, focus: true, touch: true }}><ActionIcon variant="subtle" color="gray" size="sm" aria-label={`${label}の定義`}><IconHelpCircle size={16} /></ActionIcon></Tooltip>}</Group>
    <Text component="div" fw={600} fz={30} mt={8} style={{ overflowWrap: "anywhere", fontVariantNumeric: "tabular-nums" }}>{value ?? "—"}</Text>
    {(hasDelta || sub) && <Stack gap={8} mt="sm">
      {hasDelta && <div><Badge variant="light" color={delta > 0 ? "teal" : delta < 0 ? "red" : "gray"}>{delta > 0 ? "▲" : delta < 0 ? "▼" : "±"} {Math.abs(delta * 100).toFixed(1)}pt</Badge></div>}
      {sub && <Text component="div" size="sm" c="dimmed">{sub}</Text>}
    </Stack>}
  </MantineCard>;
}

const STATUS_STYLE = {
  good: { color: "teal", icon: IconCheck },
  warning: { color: "yellow", icon: IconAlertCircle },
  serious: { color: "orange", icon: IconAlertTriangle },
  critical: { color: "red", icon: IconAlertCircle },
  neutral: { color: "gray", icon: IconClock },
} as const;

export function StatusBadge({ kind, children }: { kind: keyof typeof STATUS_STYLE; children: ReactNode }) {
  const status = STATUS_STYLE[kind] ?? STATUS_STYLE.neutral;
  const Icon = status.icon;
  return <Badge variant="light" color={status.color} leftSection={<Icon size={12} />} style={{ textTransform: "none" }}>{children}</Badge>;
}

export function RateBar({ value, color, ci }: { value: number; color?: string; ci?: [number, number] }) {
  const label = `${(value * 100).toFixed(0)}%`;
  return <Tooltip disabled={!ci} label={ci ? `95%信頼区間 ${(ci[0] * 100).toFixed(0)}%〜${(ci[1] * 100).toFixed(0)}%` : ""}>
    <Group gap="xs" wrap="nowrap" miw={140}><Progress value={value * 100} color={color} size="sm" radius="xl" style={{ flex: 1 }} aria-label={label} /><Text size="sm" w={38} ta="right">{label}</Text></Group>
  </Tooltip>;
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <MantineCard withBorder padding="xl" radius="md"><Stack align="center" gap="md" py="lg" ta="center">
    <ThemeIcon variant="light" color="gray" size={52} radius="xl"><IconInbox size={28} /></ThemeIcon><Title order={4}>{title}</Title>
    {children && <Text component="div" size="sm" c="dimmed">{children}</Text>}{action}
  </Stack></MantineCard>;
}

export function TabLinks({ items, active }: { items: { href: string; label: string; key: string }[]; active: string }) {
  const router = useRouter();
  return <Tabs value={active} onChange={(key) => {
    const item = items.find((item) => item.key === key);
    if (item) router.push(item.href);
  }}><Tabs.List aria-label="表示切り替え">{items.map(({ key, label }) => <Tabs.Tab key={key} value={key}>{label}</Tabs.Tab>)}</Tabs.List></Tabs>;
}

export function DemoBanner() {
  return <Alert color="blue" variant="light" icon={<IconInfoCircle size={18} />} title="デモデータ">架空のデータで表示しています。ブランド・競合・引用サイトは実在しません。</Alert>;
}
