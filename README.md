# AIO Analyzer

AI検索（ChatGPT / Gemini / Claude / Perplexity / Grok）で、自社ブランドが **どう扱われているかを定量で示し**、
**なぜ出ないのかを検索ロジックから説明し**、**サイト側の実データと突き合わせ**、**改善アクションと下書きまで出す** ツール。

## 機能

| 区分 | 機能 | 画面 |
|---|---|---|
| 定量評価 | 質問パターン × エンジン × 複数回試行で、自社・競合の言及率（95%信頼区間つき）、推薦順位、1位率、自社サイト引用率、シェア・オブ・ボイス | ダッシュボード |
| | 質問ごとの判定（自社優勢 / 競合優勢 / **競合のみ表示** / 誰も出ない）、ボリューム順 | 質問別の見え方 |
| | 引用元の一覧と分類（自社 / 競合 / 比較・レビュー / UGC・SNS / メディア / Wikipedia / 公的機関 / その他）。「競合だけ推薦される回答で引用される媒体」を掲載働きかけ候補として抽出 | 引用元分析 |
| | エンジン別 × 計測回、トピック別 × 計測回、意図別 × エンジンの比較 | モデル×期間比較 |
| | 質問のボリューム：対応キーワードの月間検索数を代理指標として登録（CSV取込可）。ボリューム加重の可視性を算出 | 質問パターンの管理 |
| 出ない理由 | AIが裏で投げた検索クエリ（クエリファンアウト）、取得されたURL／引用されたURL、同じ質問での競合の出方を並べ、ルールで原因を自動判定。Claude による原因診断と打ち手の提案 | 質問詳細 |
| 流入との整合 | GA4（Data API / CSV）でAI経由と自然検索を分けて計測。アクセスログからAIクローラー（学習用 / 検索インデックス / ユーザー質問時の取得）を集計。ページ単位で「引用 → AIの取得 → AI流入 → CV」を突き合わせ | 流入・クローラー |
| | ページ診断：robots.txt、AIのUAでのWAFブロック、JS実行前後の本文量（レンダリング依存）、noindex/nosnippet、見出し・FAQ・表、構造化データ、更新日、数値密度、llms.txt | ページ診断 |
| 改善 | 計測・診断・ログから打ち手を自動生成（技術修正 / 自社ページ改善 / 新規ページ / 第三者メディア / 誤情報の訂正 / 事例・PR）。ステータス管理と、完了後の言及率の変化（効果）表示 | 改善アクション |
| | 誤情報・論調チェック：自社に言及した回答をファクトシートと照合 | 計測の実行 |
| | FAQ・比較記事・既存ページ改善案の下書き生成（ファクトシート以外の事実は【要確認】）。WordPressへ下書き投入 | コンテンツ生成 |

## セットアップ

```bash
npm install
cp .env.example .env    # 使うエンジンのAPIキーを設定
npm run dev             # http://localhost:3000
```

APIキーなしでも「デモデータで試す」で全画面を確認できます（架空のブランド・媒体。`.example` ドメイン）。

本番:

```bash
npm run build && npm start
```

定期計測（cron / Cloud Scheduler / GitHub Actions などから）:

```bash
npm run monitor -- --project 1 --samples 3
```

テスト:

```bash
npm test
```

### 環境変数

`.env.example` を参照。主なもの:

- `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` / `GEMINI_API_KEY` / `PERPLEXITY_API_KEY` / `XAI_API_KEY` — 設定したエンジンだけが計測対象になる
- `*_MODEL` — モデルID。各社の `/v1/models` で最新を確認して設定
- `CLAUDE_ANALYSIS_MODEL` — 分析（質問生成・診断・誤情報チェック・下書き）に使うモデル。既定 `claude-opus-5-5`
- `GA4_SERVICE_ACCOUNT_JSON` — GA4 Data API 用。サービスアカウントのメールを GA4 プロパティの閲覧者に追加
- `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` / `GOOGLE_OAUTH_REDIRECT_URI` / `GOOGLE_TOKEN_ENCRYPTION_KEY` — Google連携（下記）
- `GOOGLE_OAUTH_GA4=on` — GA4 も Google連携で読む。Google の審査に通るまで本番では設定しない
- `WP_BASE_URL` / `WP_USER` / `WP_APP_PASSWORD` — WordPress 下書き投入
- `APP_BASIC_AUTH=user:pass` — 簡易Basic認証
- 社内プロキシ環境では Node の fetch にプロキシを通すため `NODE_USE_ENV_PROXY=1` を付けて起動

### Google連携（Search Console / GA4）

「流入・クローラー」画面から、ユーザー本人の Google アカウントで接続する。要求する権限はサービスごとに読み取り専用の1つだけ。

1. Google Cloud で Google Search Console API、Google Analytics Data API、Google Analytics Admin API（プロパティ一覧用）を有効にする
2. 「ウェブ アプリケーション」の OAuth クライアントを作り、リダイレクト URI に `https://<ドメイン>/api/google/callback` を登録する
3. `.env` に `GOOGLE_OAUTH_*` と `GOOGLE_TOKEN_ENCRYPTION_KEY` を設定する

リフレッシュトークンは暗号化して DB に保存する。GA4 は、Google連携に接続したプロジェクトではそちらを使い、未接続なら従来のサービスアカウント（`GA4_SERVICE_ACCOUNT_JSON`）を使う。

> 画面の保護は全体共通の Basic 認証だけで、顧客ごとのログインはまだない。複数の顧客が使う環境で Google連携を公開する前に、ログインと権限の分離が必要。

## 計測の仕組み

| エンジン | 呼び出し | 取れるもの |
|---|---|---|
| ChatGPT | OpenAI Responses API + `web_search` | 検索クエリ、取得ソース、`url_citation` |
| Gemini | `generateContent` + `google_search` | `webSearchQueries`、`groundingChunks`（リダイレクトURLを実URLに解決） |
| Claude | Messages API + `web_search_20260209` | 検索クエリ、検索結果、引用 |
| Perplexity | Agent API（`/v1/responses`）+ `web_search` | `search_results`（検索クエリは非公開） |
| Grok | xAI Responses API + `web_search` / `x_search` | 検索呼び出し、引用（X投稿を含む） |

- 同じ質問を複数回投げ、言及率を確率として扱う（Wilson 95%区間）
- 言及判定は社名・別名の文字列一致（NFKC正規化・英字は単語境界）。順位は回答中の初出位置順
- 引用元は自社/競合ドメイン → 既知ドメイン辞書 → `.go.jp` 等で分類。画面から上書き可

### 既知の限界（営業時にも正直に伝えるべき点）

- **API の回答 ≠ 消費者向けアプリの回答**。システムプロンプト、パーソナライズ、メモリ、ログイン状態、モデル設定が異なる
- **質問の実ボリュームは誰にも分からない**。検索キーワードの月間検索数は代理指標
- **Google AI Overviews / AI Mode** の回答本文は公式APIがなく未対応（SERP API事業者経由で追加予定）。自社サイトの表示・クリックは Search Console 連携で取得できる
- AI経由の流入は過少計上されやすい（アプリからの遷移はリファラーが落ちる、AI Overviews経由は organic に混ざる）
- クローラー判定は UA ベース。厳密には各社が公開するIPレンジで検証が必要
- 施策の効果と、モデル更新による変動は完全には切り分けられない

## 構成

```
src/
  app/                    Next.js App Router（画面・サーバーアクション・API）
  lib/
    engines/              各AIの呼び出しとレスポンス解析
    analysis/             言及・引用の抽出、指標計算
    site/                 GA4、アクセスログ、ページ診断、クローラー定義
    runner.ts             計測ジョブ実行
    diagnose.ts           「出ない理由」のルール判定と診断材料の組み立て
    actions.ts            改善アクションの自動生成
    llm.ts                分析用 Claude 呼び出し
    demo.ts               デモデータ
scripts/                  CLI（定期計測・デモ投入）
tests/                    ユニットテスト
```

DB は SQLite（`data/aio.db`、`better-sqlite3`）。SaaS 化の際は Postgres + ジョブキューへの移行を想定。
