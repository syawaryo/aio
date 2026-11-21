# AIO 打ち手プレイブック（状況 → 原因 → 打ち手 → 根拠）

調査日: 2026-11-21

## 読み方と注意

- **出典は本文を直接開けていません。** 調査環境のネットワーク制限のため、論文・公式ページ・各社調査はすべて検索結果の要旨や抜粋で確認したものです。数字を営業資料に使う前に、必ず原文で確認してください。
- 根拠の強さ:
  - **A** = 査読論文・対照実験
  - **B** = 各社の公式発表、または現場での実験
  - **C** = 方法が明示された大規模な観察データ（相関であり、因果ではない）
  - **D** = 個別事例・意見（多くはツール会社の自己申告）
- 「※二次情報」は、調査元ではなく第三者の紹介記事でしか確認できなかったものです。
- ほぼすべてが相関データです。実験に近いのは、Ahrefs の構造化データ・自己推薦ページ・架空ブランドの3件と、学術論文だけです。

## 1. 状況別の打ち手

### 状況A: そもそもAIに知られていない（検索なしの回答でも、検索ありでも名前が出ない）

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| AIは既に有名なブランドを優先する。商品の中身が同じでも、無名のブランド名に差し替えると順位が下がる | 知名度そのものを上げる。コンテンツの工夫だけでは越えにくい | A-: Monaco ら (arXiv 2611.07614)。上位2割のブランドは平均の約1.4〜2.8倍引用される |
| 第三者サイトでのブランド言及の量が、AIでの露出と最も強く相関する。被リンクはほぼ無関係 | 被リンクの数ではなく、第三者サイトでの言及を増やす | C: Ahrefs（7.5万ブランド）。言及 0.664、被リンク 0.218 |
| YouTube での言及（タイトル・字幕・説明文）が最も強い相関 | YouTube で自社が語られる状態を作る | C: Ahrefs（2025年12月）。YouTube 言及 約0.737 |
| AIの引用は第三者メディアに大きく偏る | 記事掲載・広報で第三者メディアに載る | C: Chen ら (arXiv 2509.08919)。米国の自動車分野でAIの引用の約82%が第三者メディア。Muck Rack（2,500万リンク）でも同方向 |

### 状況B: Googleでは上位なのに、AIに引用されない

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| AIはユーザーの質問そのままではなく、分解した複数の検索クエリで検索する | 分解後のクエリ（サブ質問）ごとに答えるページ・段落を用意する。タイトルと段落を、AIが実際に投げるクエリに合わせる | C: Ahrefs（1.5万問）。引用URLのうち、元の質問でGoogle上位10位に入るのは約12%。C: Chen & Koudas (arXiv 2610.15033) |
| ChatGPT が引用するのは、自分の検索で取得したページだけ | まず取得される（検索で拾われる）ことが前提。ツールの「取得されたURL」で確認する | C: arXiv 2610.15033 |
| 回答の材料の中で先頭にあるほど有利 | 元の検索での順位を上げる | A: C-SEO Bench（NeurIPS 2025）。測定された中で最大の要因 |
| 「引用元になる」と「名前を推薦される」は別のルール（日本） | 引用とブランド言及を、別々の目標として追う | C: LANY（日本語15万キーワード）。1位ページの49.4%が AI Overviews に引用されない |

### 状況C: 取得はされるが、引用されない

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| 引用はページの冒頭に偏る | 結論を先に書く。重要な主張は最初の3割に置く | C-: Growth Memo。引用の44.2%が冒頭3割から |
| 新しいページが好まれる（特に ChatGPT）。AI Overviews にはこの傾向がない | 中身を伴う更新をする。日付だけの更新は効果が確認されていない | A-: Fang ら (arXiv 2509.11353)。C: Ahrefs（約1,700万引用）。ただし「相関なし」とする研究もあり、食い違いあり |
| 統計・引用・出典を加えると表示が増える、とされた | 加えてよいが、過度な期待はしない | A: GEO 論文（KDD 2024）の「最大40%増」。ただし後続の C-SEO Bench と LIVE-GEO で、実ページではほとんど再現せず |

### 状況D: 競合が「おすすめ〇選」などの第三者記事経由で推薦されている

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| AIが既に引用している記事の中で上位に載ると、言及されやすくなる | まず「AIが実際に引用している記事」を特定し、そこに掲載を働きかける。引用されていない媒体への掲載は効果が薄い | C: Peec AI（約20万回答）。引用済み記事で1位だと言及の確率が +16.5ポイント（B2B SaaS）。D: Search Engine Land の実験で、効果は数週間で減衰 |
| 自社で作る「おすすめ〇選」は、無名ブランドの最初の言及には効くが、引用されても推薦されるとは限らない | 認知がない段階に限って使う。主力は第三者 | B-: Ahrefs の実験。新ブランドのページを引用した回答の43%が、そのブランド名を出さなかった。新規の言及の94%は第三者コンテンツ由来 |
| 自己推薦の記事はリスクがある | 「自社が1位」の記事を量産しない | D/C-: Lily Ray。AI Overviews は自己推薦記事を引用しつつ、69%で発行元のブランドを推薦から外した。2026年に検索順位の下落報告もあり。逆に効果ありとする報告もあり、食い違い |

### 状況E: クローラーがブロックされている・読めていない

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| 検索用クローラーをブロックすると、そのAIの回答に出なくなる | OAI-SearchBot、Claude-SearchBot、PerplexityBot、Googlebot、Bingbot を許可する。robots.txt だけでなく CDN / WAF も確認する | B: 5社すべての公式ドキュメント。A/C: Grossman ら（SIGIR 2026） |
| 学習用（GPTBot など）と検索用は別のクローラー | 学習用を止めたい場合も、検索用は許可する | B: OpenAI、Anthropic の公式ドキュメント |
| Google は「インデックスされ、スニペット表示が可能なこと」が条件 | nosnippet や厳しい max-snippet を、引用されたいページに付けない | B: Google「AI features and your website」 |
| AIクローラーは JavaScript を実行しない | 料金表・比較表などの重要な内容は、サーバー側で HTML として出力する | C（古い）: Vercel / MERJ（2024年12月）。現在も同じかは未検証 |

### 状況F: 自社について誤った情報を言われる

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| 反論する情報源がないと、最も詳しく「答えの形」をした記述が採用される | 公式の事実を、具体的に、質問に答える形で公開する。情報の空白を残さない | B-: Ahrefs の架空ブランド実験。Gemini と Perplexity は仕込まれた誤情報を約37〜39%の回答で繰り返した。ChatGPT は7%未満。実験設計への批判あり |

### 状況G: 数値が週ごとに大きく動く

| 原因 | 打ち手 | 根拠 |
|---|---|---|
| 引用元は入れ替わりが激しい。ブランドの言及はそれより安定 | 順位や単発の引用ではなく、「複数回の試行のうち言及された割合」を追う。URL単位ではなくドメイン・ブランド単位で見る | C: SISTRIX（週次の入れ替わり ChatGPT 74%、AI Mode 56%）。C: SparkToro（同じ推薦リストが2回出る確率は100分の1未満）。C: arXiv 2604.07585 |

## 2. よく言われるが、根拠が弱いか否定的なもの

| 施策 | 現状の根拠 |
|---|---|
| llms.txt | Google は使わないと明言（B）。SE Ranking（約30万ドメイン）で効果なし。Ahrefs では97%のファイルが一度も読まれていない（C） |
| 構造化データ（schema.org）を足す | Ahrefs の比較（追加した1,885ページ 対 約4,000ページ）で引用は増えず（B）。観察研究でも効果なし（C）。ただし対象は既に引用されているページのみで、未発見のページは未検証 |
| FAQ形式・FAQブロック | 観察研究2本で効果なし（C）。Bing の公式ガイドは「有効」としており食い違い（B） |
| キーワードの詰め込み | 元の GEO 論文で、ベースラインより悪化 |
| 隠しテキスト・プロンプトの埋め込み | 2024年の実験では効いた（A）。ただし複数社がやると全員が損をする。Microsoft は「AI Recommendation Poisoning」として対策済み。スパム扱いのリスク |
| Reddit などでのやらせ投稿 | Reddit が大量に削除している（D） |
| AI生成コンテンツの量産 | Google の手動対策の報告あり（D） |
| 日付だけの頻繁な更新 | 効果は確認されていない |

## 3. エンジン別の傾向

| エンジン | 分かっていること |
|---|---|
| ChatGPT | 検索を使うのは質問の一部（調査により14〜58%）。検索しない回答では、学習データでの知名度しか効かない。どの検索インデックスを使うかは未確定。新しさを最も好む |
| Google AI Overviews | Google の検索順位に最も近いが、重なりは下がっている（76% → 38%。ただし測定方法が変わっており、単純比較は不可）。新しさの優先なし |
| Google AI Mode | 質問を多数のクエリに分解する。上位10位との重なりは小さい（URLで約14%）。ブランド言及との相関が最も強い |
| Perplexity | 従来のSEOに最も近い。引用の約3分の1がGoogle上位10位。引用数が最も多い |
| Gemini / Copilot / Claude / Grok | エンジン別の良いデータがほとんどない |
| 日本 | 引用元ドメインの順位は四半期ごとに大きく変動。YouTube、Wikipedia、note が上位。2026年9月には Yahoo!知恵袋、食べログ、じゃらん、価格.com が上位に入り、Reddit は圏外（Ahrefs Brand Radar） |

## 4. APIとアプリ画面の差

| 調査 | 結果 | 強さ |
|---|---|---|
| Surfer（2025年12月） | ブランドの重なり24%、引用元の重なり4%。API は約25%で出典なし | C-（画面取得を売る会社） |
| Brandlight（2,565組） | ブランドの重なり6〜12% | C- |
| Genezio（英国の銀行、3,645会話） | 分解クエリの重なりゼロ。API は銀行の自社サイト寄り、画面は比較サイト寄り | C- |
| arXiv 2610.15382（SEJ 経由） | Google の検索結果 ＋ API で、ChatGPT 画面が引用したページの26.2%、サイトの48.7%しか再現できず | C |
| arXiv 2609.18729 | ChatGPT で、画面とAPIの引用元ドメインが1つも重ならない組が60.9% | C |

- 方向は一致しています。API は第三者の比較記事を過小に拾うため、状況Dの分析に直接影響します。
- 差の大きさは確定していません。数字を出しているのは、ほぼ画面取得を売る会社です。API方式を売る Conductor は逆の主張をしています。
- 結論: 自分たちで同じ質問を両方で取り、重なりを測る必要があります。

## 5. まだ誰も良いデータを持っていない点（無料検証で確かめる候補）

1. JavaScript で描画される内容を、各AIのクローラーが今は読めるのか
2. 第三者メディアの掲載は、どのくらいの量と速さで推薦を変えるか。効果は何週間続くか
3. 無名ブランドが推薦に入るまでに、何がどれだけ必要か
4. 更新日の効果は、表示される日付・メタデータ・実際の内容変更のどれによるのか
5. 構造化データ・llms.txt を、ページ単位でランダムに割り当てたときの因果効果
6. 統計・引用・出典の追加は、実在ブランドの実ページで効くのか
7. 学習用クローラーのブロックは、後のモデルでの知名度を下げるのか
8. クローラーのブロックを解除した後、どのくらいで回復するか（前後比較の事例が見つからない）
9. AI経由の流入は、本当にコンバージョンしやすいのか（調査の結果が割れている。業種によって違う可能性）
10. 日本語・日本市場での、APIとアプリ画面の差
11. Claude、Grok、Copilot、Gemini の引用元の傾向
12. Wikipedia / Wikidata の整備の効果

## 6. ツールへの反映事項

- ページ診断の「構造化データなし」「FAQなし」の減点を下げる（根拠が弱い）。llms.txt は参考表示のままにする
- 「第三者メディア掲載」の候補は、AIが実際に引用しているURLを優先する（今の実装と一致）
- 状況Dのため、引用元の第三者記事の中で、自社・競合が何番目に載っているかを取得する
- 状況Aのため、YouTube と第三者サイトでのブランド言及の量を指標に加える
- 検索を使わなかった回答（出典なし）を別枠で集計する（学習データ由来の評価として分ける）
- 実験の記録機能（打ち手を入れた質問と、対照用の質問）を追加し、上の5章の項目を検証できるようにする
- アプリ画面の回答を取得する手段を追加し、APIとの重なりを測る

## 7. 主な出典

学術:
- GEO (KDD 2024): https://arxiv.org/abs/2311.09735
- C-SEO Bench: https://arxiv.org/abs/2506.11097
- LIVE-GEO: https://arxiv.org/abs/2611.01126
- What Drives AI Citations: https://arxiv.org/abs/2610.15033
- Understanding ChatGPT Citations: https://arxiv.org/abs/2610.15382
- The Popular Get More Popular: https://arxiv.org/abs/2611.07614
- How to Dominate AI Search: https://arxiv.org/abs/2509.08919
- Recency bias in reranking: https://arxiv.org/abs/2509.11353
- Don't Measure Once: https://arxiv.org/abs/2604.07585
- How Generative AI Disrupts Search (SIGIR 2026): https://arxiv.org/abs/2604.27790
- Citation Selection to Citation Absorption: https://arxiv.org/abs/2604.25707
- Auditing AI-Generated Product Recommendations: https://arxiv.org/abs/2609.18729
- Adversarial SEO for LLMs: https://arxiv.org/abs/2406.18382

公式:
- Google, AI features and your website: https://developers.google.com/search/docs/appearance/ai-features
- OpenAI crawlers: https://developers.openai.com/api/docs/bots
- Bing AI Performance: https://blogs.bing.com/webmaster/February-2026/Introducing-AI-Performance-in-Bing-Webmaster-Tools-Public-Preview
- Anthropic crawlers: https://support.claude.com/en/articles/8896518
- Perplexity crawlers: https://docs.perplexity.ai/docs/resources/perplexity-crawlers
- Microsoft, AI Recommendation Poisoning: https://www.microsoft.com/security/blog/2026/02/10/ai-recommendation-poisoning/

業界調査:
- Ahrefs ブランド相関: https://ahrefs.com/blog/ai-brand-visibility-correlations
- Ahrefs 検索順位との重なり: https://ahrefs.com/blog/ai-search-overlap/
- Ahrefs 新しさ: https://ahrefs.com/blog/do-ai-assistants-prefer-to-cite-fresh-content/
- Ahrefs 自己推薦ページの実験: https://ahrefs.com/blog/self-promotional-content-ai-seo-experiment/
- Ahrefs 構造化データ: https://ahrefs.com/blog/schema-ai-citations/
- Ahrefs llms.txt: https://ahrefs.com/blog/llmstxt-study/
- Ahrefs 架空ブランド実験: https://ahrefs.com/blog/ai-vs-made-up-brand-experiment/
- Ahrefs 日本の引用元ドメイン: https://ahrefs.com/ja/blog/brand-radar-top-10-cited-domains-2026-september/
- Peec AI 掲載順位の効果: https://peec.ai/blog/the-listicle-rank-effect-what-nearly-200-000-ai-responses-across-8-ai-engines-reveal-about-brand-visibility
- SE Ranking llms.txt: https://seranking.com/blog/llms-txt/
- SE Ranking ChatGPT の要因: https://seranking.com/blog/ranking-factors-for-chatgpt/
- SISTRIX 引用の入れ替わり: https://www.sistrix.com/blog/ai-citation-drift/
- Seer ブランド言及の要因: https://www.seerinteractive.com/insights/what-drives-brand-mentions-in-ai-answers
- Search Engine Land GEO実験: https://searchengineland.com/geo-experiments-challenge-conventional-ai-visibility-advice-488342
- Lily Ray 自己推薦記事: https://searchengineland.com/google-ai-overviews-cite-self-serving-listicles-recommend-competitors-480573
- Vercel AIクローラー: https://vercel.com/blog/the-rise-of-the-ai-crawler
- Surfer API対画面: https://surferseo.com/blog/llm-scraped-ai-answers-vs-api-results
- Brandlight API対画面: https://research.brandlight.ai/ui-vs-api.html
- Genezio API対画面: https://genezio.com/research/zero-query-overlaps/
- LANY（日本語15万キーワード）: https://webtan.impress.co.jp/r/prtimes/items/000000357.000071062
- PLAN-B（日本、LLM流入）: https://www.commercepick.com/archives/71331
