"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Flex, Select, Space, Spin, Typography } from "antd";
import { CalendarOutlined, GlobalOutlined } from "@ant-design/icons";

export function DashboardFilters({ runs, engines, run, engine, previousLabel }: {
  runs: { id: number; label: string }[]; engines: { id: string; label: string }[]; run: number; engine: string; previousLabel?: string | null;
}) {
  const router = useRouter(); const pathname = usePathname(); const search = useSearchParams();
  const [pending, startTransition] = useTransition();
  const update = (key: string, value: string) => {
    const next = new URLSearchParams(search.toString());
    if (value === "all") next.delete(key); else next.set(key, value);
    startTransition(() => router.push(`${pathname}?${next}`, { scroll: false }));
  };
  return <Flex justify="space-between" align="center" wrap gap={12} style={{ marginBottom: 24 }} aria-busy={pending}>
    <Space wrap size={12}>
      <Select aria-label="計測回" prefix={<CalendarOutlined />} style={{ width: 230 }} value={String(run)} disabled={pending} onChange={v => update("run", v)} options={[...runs].reverse().map(r => ({ value: String(r.id), label: r.label }))} />
      {previousLabel && <Typography.Text type="secondary" style={{ fontSize: 12 }}>vs. {previousLabel}</Typography.Text>}
      <Select aria-label="検索モデル" prefix={<GlobalOutlined />} style={{ width: 200 }} value={engine} disabled={pending} onChange={v => update("engine", v)} options={[{ value: "all", label: "すべてのモデル" }, ...engines.map(e => ({ value: e.id, label: e.label }))]} />
    </Space>
    <Typography.Text type="secondary" style={{ fontSize: 12 }} role="status">{pending ? <Space><Spin size="small" />更新中</Space> : "API観測 · Web検索あり"}</Typography.Text>
  </Flex>;
}
