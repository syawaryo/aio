"use client";
import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AppShell, Avatar, Badge, Box, Breadcrumbs, Burger, Button, Divider, Group, NavLink, ScrollArea, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconChartBar, IconMessages, IconLink, IconArrowsExchange, IconActivity, IconShieldCheck, IconCheckbox, IconFileText, IconHistory, IconSettings, IconArrowLeft } from '@tabler/icons-react';
const groups = [
  { label: 'ANALYZE', items: [
    { path: '', label: 'ダッシュボード', icon: IconChartBar }, { path: '/prompts', label: '質問・競合比較', icon: IconMessages },
    { path: '/sources', label: '引用元', icon: IconLink }, { path: '/compare', label: 'モデル・期間比較', icon: IconArrowsExchange },
  ] },
  { label: 'IMPROVE', items: [
    { path: '/actions', label: '改善タスク', icon: IconCheckbox }, { path: '/content', label: 'コンテンツ', icon: IconFileText },
    { path: '/traffic', label: '流入・クローラー', icon: IconActivity }, { path: '/audit', label: 'ページ診断', icon: IconShieldCheck },
  ] },
  { label: 'MANAGE', items: [{ path: '/runs', label: '計測・履歴', icon: IconHistory }, { path: '/settings', label: 'プロジェクト設定', icon: IconSettings }] },
];
function Brand() {
  return <Link href="/" style={{ textDecoration: 'none', color: 'inherit' }}><Group gap={9} wrap="nowrap"><ThemeIcon size={30} radius="md" color="ocean"><IconChartBar size={19} /></ThemeIcon><Text fw={650} size="lg" style={{ letterSpacing: '-.6px' }}>aio.</Text></Group></Link>;
}
export function AppFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (/^\/projects\/\d+(\/|$)/.test(path)) return children;
  return <><header className="home-header"><Brand /><Button component="a" href="/settings" variant="default" leftSection={<IconSettings size={16} />}>接続設定</Button></header><main id="workspace-content" className="workspace-home">{children}</main></>;
}
export function ProjectShell({ id, name, domain, demo, children }: { id: number; name: string; domain: string; demo: boolean; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  const path = usePathname(); const base = `/projects/${id}`;
  const current = groups.flatMap(g => g.items).find(i => i.path ? path.startsWith(base + i.path) : path === base) ?? groups[0].items[0];
  return <AppShell header={{ height: 64 }} navbar={{ width: 208, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding={0}>
    <AppShell.Header><Group h="100%" px={{ base: 16, sm: 24 }} justify="space-between" wrap="nowrap">
      <Group gap={18} wrap="nowrap"><Burger opened={opened} onClick={() => setOpened(!opened)} hiddenFrom="sm" size="sm" aria-label="メニューを開く" /><Box w={166} visibleFrom="sm"><Brand /></Box><Breadcrumbs separator="/" className="workspace-breadcrumb"><Text component={Link} href="/" c="dimmed" size="xs">ワークスペース</Text><Text size="xs" c="dimmed" truncate maw={180}>{name}</Text><Text size="xs">{current.label}</Text></Breadcrumbs></Group>
      <Group gap={10} wrap="nowrap">{demo && <Badge color="gray" variant="light" size="sm">デモデータ</Badge>}<Avatar size={28} radius="xl" color="ocean">A</Avatar></Group>
    </Group></AppShell.Header>
    <AppShell.Navbar p="sm"><ScrollArea style={{ flex: 1 }}><Stack gap={6}>
      <Group p="sm" my="sm" gap={10} wrap="nowrap" className="project-identity"><Avatar size={32} radius="md" color="gray">{name.replace(/^【.*?】\s*/, '').slice(0, 1)}</Avatar><Box style={{ minWidth: 0 }}><Text size="sm" fw={600} truncate>{name}</Text><Text size="xs" c="dimmed" truncate>{domain}</Text></Box></Group>
      {groups.map(group => <Box key={group.label}><Text size="10px" fw={600} c="dimmed" px="sm" mt={22} mb={9} style={{ letterSpacing: '1.1px' }}>{group.label}</Text>{group.items.map(item => <NavLink key={item.path} component={Link} href={base + item.path} label={item.label} leftSection={<item.icon size={17} stroke={1.6} />} active={current.path === item.path} onClick={() => setOpened(false)} variant="light" className="workspace-nav" />)}</Box>)}
    </Stack></ScrollArea><Divider my="sm" /><NavLink component={Link} href="/" label="プロジェクトを切り替え" leftSection={<IconArrowLeft size={16} />} /><NavLink component={Link} href="/settings" label="モデル接続設定" leftSection={<IconSettings size={16} />} /></AppShell.Navbar>
    <AppShell.Main><main id="workspace-content" className={path === base ? 'workspace-dashboard' : 'workspace-content'}>{children}</main></AppShell.Main>
  </AppShell>;
}
