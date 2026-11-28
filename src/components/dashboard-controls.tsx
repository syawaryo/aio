"use client";
import { useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Group, Select, Text, Loader } from '@mantine/core';
import { IconCalendar, IconWorld } from '@tabler/icons-react';
export function DashboardFilters({ runs, engines, run, engine, previousLabel }: {
  runs: { id: number; label: string }[]; engines: { id: string; label: string }[]; run: number; engine: string; previousLabel?: string | null;
}) {
  const router = useRouter(); const path = usePathname(); const search = useSearchParams(); const [pending, startTransition] = useTransition();
  function update(key: string, value: string | null) { if (!value) return; const q = new URLSearchParams(search.toString()); if (value === 'all') q.delete(key); else q.set(key, value); startTransition(() => router.push(`${path}?${q}`, { scroll: false })); }
  return <Group gap={10} justify="space-between" mb={20} aria-busy={pending}><Group gap={8}>
    <Select aria-label="計測回" w={205} value={String(run)} onChange={v => update('run', v)} disabled={pending} allowDeselect={false} leftSection={<IconCalendar size={15} />} data={[...runs].reverse().map(r => ({ value: String(r.id), label: r.label }))} />
    <Select aria-label="検索モデル" w={180} value={engine} onChange={v => update('engine', v)} disabled={pending} allowDeselect={false} leftSection={<IconWorld size={15} />} data={[{ value: 'all', label: 'すべてのモデル' }, ...engines.map(e => ({ value: e.id, label: e.label }))]} />
  </Group><Text size="xs" c="dimmed" role="status">{pending ? <Loader size={14} /> : previousLabel ? `比較：${previousLabel}` : '初回の計測'}</Text></Group>;
}
