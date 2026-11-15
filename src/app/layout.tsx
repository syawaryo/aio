import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "AIO Analyzer",
  description: "AI検索（ChatGPT / Gemini / Claude / Perplexity / Grok）での自社の見え方を計測・診断・改善する",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;500;700&display=swap" />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <header className="sticky top-0 z-20 border-b backdrop-blur" style={{ borderColor: "var(--border)", background: "color-mix(in srgb, var(--surface) 85%, transparent)" }}>
          <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2 font-bold tracking-tight">
              <span className="grid h-7 w-7 place-items-center rounded-lg text-xs text-white" style={{ background: "var(--accent)" }}>AI</span>
              AIO Analyzer
            </Link>
            <nav className="flex items-center gap-4 text-sm">
              <Link href="/" className="muted hover:underline">プロジェクト</Link>
              <Link href="/settings" className="muted hover:underline">接続設定</Link>
            </nav>
          </div>
        </header>
        <div className="mx-auto max-w-[1400px] px-4 py-6">{children}</div>
      </body>
    </html>
  );
}
