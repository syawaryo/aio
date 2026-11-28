# UIの構成とデザインシステム

## 実装状況（2026-11-28）

本体をMantine 9へ移行済み。Ant Design本体・アイコン・Next.js用Registryの依存は削除した。A案の「一覧と常設の根拠パネルを並べる」構成を実データに接続している。

- ダッシュボードは3つの指標、推移、競合比較、優先質問を表示する。
- デスクトップ（幅1200px以上）では右側に回答・引用元パネルを常設し、狭い画面ではDrawerを使う。
- 計測回・モデルの条件を保持して根拠を取得する。数値は対応する言及・明示引用の回答を表示し、0件の質問では全回答に切り替えられる。
- 選択した回答ID、引用URL、計測条件を改善タスクに保存し、タスク画面から再表示できる。
- モデル・計測回の切り替え時は根拠の選択をリセットし、前の条件で誤って保存しない。
- `/design-options/index.html` は選定時の比較モック。架空データを使う独立したプレビューで、本体や現行配色を示すものではない。

## 公式コンポーネント

| 画面要素 | 実装 |
|---|---|
| 共通レイアウト | Mantine AppShell / Navbar / Header / Main |
| ナビゲーション | NavLink / Breadcrumbs / Burger |
| 入力・操作 | Button / TextInput / Textarea / Select / Checkbox |
| 一覧 | Table / Table.ScrollContainer |
| 根拠表示 | Paper / Tabs / Drawer / Select |
| 情報表示 | Text / Title / Badge / Alert / Progress / Tooltip |
| グラフ | Recharts（データ変換と系列はアプリ固有） |
| アイコン | Tabler Icons、既存の一部でRadix Icons |

`DesignProvider`で共通テーマを定義する。InterとNoto Sans JPはFontsourceから同梱し、外部フォント接続に依存しない。Next.jsは公式ColorSchemeScriptとmantineHtmlPropsで初期表示のテーマを設定する。

## 配色と構成

白いナビゲーション・白いパネル、ニュートラルな薄いグレー背景、濃い文字を基本にする。操作と自社系列は深い青緑 `#176b63` を使い、競合系列は彩度を抑えた別色で区別する。エラー、注意、成功には意味に応じた色を使う。

アプリ固有CSSは配置・レスポンシブ・表の選択状態・グラフ色を担当する。既存Server Actionsフォームの一部には、フィールド名を維持したネイティブselect/file入力が残る。業務固有の組み合わせコンポーネントはMantineを使用し、独自のボタンや入力コントロールを再実装しない。

## 今後の業務機能

施策の具体的な修正原稿、顧客承認、公開履歴、商談・売上との接続は未実装。根拠付きタスク保存と、これらの将来機能を区別する。

参考: [Mantine Next.js](https://mantine.dev/guides/next/)、[Mantine AppShell](https://mantine.dev/core/app-shell/)。
