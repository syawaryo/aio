import type { Metadata } from "next";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import { DesignProvider } from "@/components/design-provider";
import { AppFrame } from "@/components/app-shell";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/noto-sans-jp/400.css";
import "@fontsource/noto-sans-jp/500.css";
import "@fontsource/noto-sans-jp/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "AIO Analyzer",
  description: "AI検索での自社の見え方を計測・診断・改善する",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="ja"><body>
    <AntdRegistry><DesignProvider>
      <a href="#workspace-content" className="skip-link">コンテンツへ移動</a>
      <AppFrame>{children}</AppFrame>
    </DesignProvider></AntdRegistry>
  </body></html>;
}
