"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar, Breadcrumb, Button, Drawer, Flex, Layout, Menu, Space, Tag, Typography } from "antd";
import { AppstoreOutlined, BarChartOutlined, CommentOutlined, LinkOutlined, SwapOutlined, LineChartOutlined, SafetyCertificateOutlined, CheckSquareOutlined, FileTextOutlined, HistoryOutlined, SettingOutlined, MenuOutlined, ApartmentOutlined, ArrowLeftOutlined } from "@ant-design/icons";

const groups = [
  { label: "分析", children: [
    { path: "", label: "AI検索分析", icon: <BarChartOutlined /> },
    { path: "/prompts", label: "質問・競合比較", icon: <CommentOutlined /> },
    { path: "/sources", label: "引用元分析", icon: <LinkOutlined /> },
    { path: "/compare", label: "モデル・期間比較", icon: <SwapOutlined /> },
  ] },
  { label: "改善", children: [
    { path: "/traffic", label: "流入・クローラー", icon: <LineChartOutlined /> },
    { path: "/audit", label: "ページ診断", icon: <SafetyCertificateOutlined /> },
    { path: "/actions", label: "改善アクション", icon: <CheckSquareOutlined /> },
    { path: "/content", label: "コンテンツ生成", icon: <FileTextOutlined /> },
  ] },
  { label: "管理", children: [
    { path: "/runs", label: "計測・履歴", icon: <HistoryOutlined /> },
    { path: "/settings", label: "プロジェクト設定", icon: <SettingOutlined /> },
  ] },
];

function Brand() {
  return <Link href="/"><Space size={9}><Avatar shape="square" size={26} style={{ background: "#24262a", borderRadius: 6 }} icon={<ApartmentOutlined />} /><Typography.Text strong style={{ fontSize: 17, letterSpacing: '-0.5px' }}>AIO Analyzer</Typography.Text></Space></Link>;
}

export function AppFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (/^\/projects\/\d+(\/|$)/.test(path)) return children;
  return <Layout style={{ minHeight: "100vh" }}><Layout.Header className="workspace-header"><Brand /><Button href="/settings" icon={<SettingOutlined />}>接続設定</Button></Layout.Header><Layout.Content id="workspace-content" className="workspace-home">{children}</Layout.Content></Layout>;
}

export function ProjectShell({ id, name, domain, demo, children }: { id: number; name: string; domain: string; demo: boolean; children: ReactNode }) {
  const path = usePathname(); const base = `/projects/${id}`;
  const [open, setOpen] = useState(false);
  const selected = groups.flatMap(g => g.children).find(i => i.path ? path.startsWith(base + i.path) : path === base) ?? groups[0].children[0];
  const items = groups.map(g => ({ type: "group" as const, label: g.label, key: g.label, children: g.children.map(i => ({ key: base + i.path, icon: i.icon, label: <Link href={base + i.path} onClick={() => setOpen(false)}>{i.label}</Link> })) }));
  const navigation = <Menu aria-label="プロジェクトナビゲーション" mode="inline" selectedKeys={[base + selected.path]} items={items} style={{ borderInlineEnd: 0 }} />;
  const identity = <Flex align="center" gap={10} style={{ padding: "22px 20px" }}><Avatar shape="square" size={32} icon={<AppstoreOutlined />} style={{ background: "#ffffff", border: '1px solid #e5e5e8', color: "#484b51" }} /><div style={{ minWidth: 0 }}><Typography.Text strong ellipsis style={{ display: "block", maxWidth: 150 }}>{name}</Typography.Text><Typography.Text type="secondary" style={{ fontSize: 11 }}>{domain}</Typography.Text></div></Flex>;
  return <Layout style={{ minHeight: "100vh" }}>
    <Layout.Sider width={216} theme="light" className="workspace-sider">
      <div className="sidebar-brand"><Brand /></div>{identity}{navigation}
      <div className="sidebar-bottom"><Button type="text" block href="/" icon={<ArrowLeftOutlined />}>プロジェクトを切り替え</Button><Button type="text" block href="/settings" icon={<SettingOutlined />}>モデル接続設定</Button></div>
    </Layout.Sider>
    <Layout className="workspace-main">
      <Layout.Header className="workspace-header">
        <Space size={16}><Button className="mobile-menu-button" aria-label="メニューを開く" icon={<MenuOutlined />} onClick={() => setOpen(true)} /><Breadcrumb items={[{ title: <Link href="/">ワークスペース</Link> }, { title: name }, { title: selected.label }]} /></Space>
        <Space>{demo && <Tag>デモデータ</Tag>}<Avatar size={28} icon={<ApartmentOutlined />} /></Space>
      </Layout.Header>
      <Layout.Content id="workspace-content" className="workspace-content">{children}</Layout.Content>
    </Layout>
    <Drawer title={<Brand />} placement="left" open={open} onClose={() => setOpen(false)} size={280}>{identity}{navigation}</Drawer>
  </Layout>;
}
