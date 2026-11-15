/** APIキーなしでも使える、テンプレートベースの質問パターン生成 */
export function templatePrompts(input: { brand: string; category: string; competitors: string[]; topics: string[] }) {
  const cat = input.category || "サービス";
  const out: { text: string; intent: string; topic: string; keyword: string }[] = [];
  const topics = input.topics.length ? input.topics : [cat];
  for (const t of topics) {
    out.push(
      { text: `${t}のおすすめを教えてください`, intent: "recommend", topic: t, keyword: `${t} おすすめ` },
      { text: `中小企業向けの${t}で人気のものを比較して`, intent: "compare", topic: t, keyword: `${t} 比較` },
      { text: `${t}の料金相場はどれくらい？`, intent: "price", topic: t, keyword: `${t} 料金` },
      { text: `${t}を選ぶときのポイントは？`, intent: "howto", topic: t, keyword: `${t} 選び方` },
      { text: `初心者でも使いやすい${t}はどれ？`, intent: "recommend", topic: t, keyword: `${t} 初心者` },
    );
  }
  out.push(
    { text: `${input.brand}の評判は？`, intent: "review", topic: cat, keyword: `${input.brand} 評判` },
    { text: `${input.brand}の料金プランを教えて`, intent: "brand", topic: cat, keyword: `${input.brand} 料金` },
  );
  for (const c of input.competitors.slice(0, 3)) {
    out.push(
      { text: `${c}と${input.brand}の違いは？`, intent: "compare", topic: cat, keyword: `${c} ${input.brand} 比較` },
      { text: `${c}の代わりになる${cat}は？`, intent: "alternative", topic: cat, keyword: `${c} 代替` },
    );
  }
  return out;
}
