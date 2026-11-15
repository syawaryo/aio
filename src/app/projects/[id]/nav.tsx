"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const GROUPS = [
  {
    title: "定量評価",
    items: [
      { href: "", label: "ダッシュボード" },
      { href: "/prompts", label: "質問別の見え方" },
      { href: "/sources", label: "引用元分析" },
      { href: "/compare", label: "モデル×期間比較" },
    ],
  },
  { title: "流入との整合", items: [{ href: "/traffic", label: "流入・クローラー" }, { href: "/audit", label: "ページ診断" }] },
  { title: "改善", items: [{ href: "/actions", label: "改善アクション" }, { href: "/content", label: "コンテンツ生成" }] },
  { title: "運用", items: [{ href: "/runs", label: "計測の実行・履歴" }, { href: "/settings", label: "プロジェクト設定" }] },
];

export function ProjectNav({ id }: { id: number }) {
  const path = usePathname();
  const base = `/projects/${id}`;
  return (
    <nav className="flex gap-4 overflow-x-auto lg:flex-col lg:gap-3">
      {GROUPS.map((g) => (
        <div key={g.title} className="min-w-max lg:min-w-0">
          <div className="faint mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider">{g.title}</div>
          <div className="flex gap-1 lg:flex-col">
            {g.items.map((i) => {
              const href = base + i.href;
              const active = i.href === "" ? path === base : path.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  className="rounded-lg px-2 py-1.5 text-sm"
                  style={active ? { background: "var(--surface)", fontWeight: 600, boxShadow: "0 0 0 1px var(--border)" } : { color: "var(--text-2)" }}
                >
                  {i.label}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
