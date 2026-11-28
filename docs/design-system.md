# UIの構成とデザインシステム

## 実装状況（2026-11-28）

- 本体はAnt Designを使用。数値から回答・引用元を確認し、選択した根拠を改善タスクに保存する機能を実装済み。
- `/design-options/index.html` にA（Mantine方向）・B（Carbon方向）・C（shadcn/ui方向）の比較用HTMLモックを配置。架空データを使用し、本体のデータ保存処理には接続していない。
- 採用方向はA。色の見直しとMantineへの本体移行は未実装。比較モック自体もMantineコンポーネントで実装したものではない。
- 施策の具体的な修正案、顧客承認、公開履歴、商談・売上に結び付けた効果検証は今後の実装対象。

## 採用しているもの

Ant Design 6を使用。`DesignProvider`のConfigProviderで日本語locale、14pxの本文、Inter / Noto Sans JPを指定。Layoutの公式トークンで白いヘッダーを指定し、部品は標準テーマを使用する。フォントはFontsourceからアプリに同梱し、閲覧時のGoogle Fonts接続に依存しない。Next.jsの初期HTMLには公式AntdRegistryでスタイルを挿入する。

| 画面要素 | 実装 |
|---|---|
| サイドバー・全体配置 | Ant Layout / Sider / Header / Content |
| メニュー・現在地 | Ant Menu / Breadcrumb |
| モバイルメニュー | Ant Drawer |
| 主指標 | Ant Statistic |
| 表 | Ant Table（DataTableはサーバーのセルを渡すアダプター） |
| カード・状態 | Ant Card / Tag / Alert |
| フィルター・切替 | Ant Select / Tabs / Segmented |
| 見出し・説明 | Ant Typography |
| 操作 | Ant Button / Input / Collapse / Tooltip |
| グラフ | Recharts。データ変換・系列定義はアプリ固有 |

旧Radix Themesと旧自作ナビゲーションは削除した。一部の既存アイコンはRadix Iconsを使用する。

## アプリ固有の部分

画面の情報設計、データの組立て、URLのフィルター状態、業務上の表示文言はアプリの実装である。`ui-client.tsx`は標準部品を用途ごとに組み合わせるアダプターであり、独立した自作ボタンや自作統計部品を描画しない。

`globals.css`はサイドバーの固定位置、画面余白、レスポンシブ配置、グラフ色を担当する。既存フォームにはネイティブselect・file入力と、その互換スタイルが残る。ページ固有の構成や文章も独自であり、全画面を既製テンプレートへ完全置換したという意味ではない。

## 構成の比較基準

- Profoundの公式画面を参考に、共通フィルターを一列にまとめ、主指標・推移・競合順位を一まとまりにする。
- Money Forwardの公式画面を参考に、現在値とグラフを主役にし、補足・内訳を従属させる。
- 画面上の色は主系列、選択状態、意味のあるステータスに使う。
- 余白は原則8/16/24/32px、本文は14px。注釈を除いて極端に小さい文字を使わない。
- 製品ロゴや独自資産の複製、内部実装の推測はしない。

参考: [Profound](https://docs.tryprofound.com/answer-engine-insights/interpret)、[Money Forward](https://biz.moneyforward.com/support/account/guide/report02/re03.html)、[Ant Design Next.js](https://ant.design/docs/react/use-with-next/)。

## 検証

型検査と既存テストに加え、実データ形状のデモでデスクトップ/モバイルを目視する。指標・モデル・計測回・タブを切替え、URLと表示が対応するかを確認する。質問の検索/詳細への遷移、未計測表示、キーボード操作、ページ全体の横はみ出しも確認する。デモ表示は施策効果の検証ではない。
