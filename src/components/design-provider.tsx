"use client";

import { App, ConfigProvider } from "antd";
import jaJP from "antd/locale/ja_JP";
import type { ReactNode } from "react";

export function DesignProvider({ children }: { children: ReactNode }) {
  return <ConfigProvider locale={jaJP} theme={{ token: {
    fontFamily: 'Inter, "Noto Sans JP", sans-serif',
    fontSize: 14,
    colorPrimary: "#202124", colorLink: "#303338", colorInfo: "#525964",
    colorText: "#24262a", colorTextSecondary: "#85888e", colorBorderSecondary: "#ececef",
    colorBgLayout: "#ffffff", borderRadius: 8, controlHeight: 36,
  }, components: {
    Layout: { headerBg: "#ffffff", headerColor: "#1f1f1f", headerHeight: 60 },
    Menu: { itemSelectedBg: "#eaeaec", itemSelectedColor: "#161719", itemColor: "#686b72", itemHeight: 38, itemBorderRadius: 6 },
    Table: { headerBg: "#fafafa", headerColor: "#85888e", headerSplitColor: "transparent", cellPaddingBlockMD: 16 },
    Tabs: { inkBarColor: "#202124", itemSelectedColor: "#202124", itemColor: "#85888e", horizontalItemGutter: 32 },
    Card: { headerFontSize: 14 },
  } }}><App>{children}</App></ConfigProvider>;
}
