// Placar de um torneio. Cada entrada: { name, score, at } (at = instante do envio, menor = mais cedo).
//
// - Mais de uma entrada com o mesmo nome: vale só a melhor (maior score; em empate de score, a mais cedo).
// - Ordem: score maior primeiro; empate de score: envio mais cedo; depois nome em ordem alfabética.
// - Posição ("rank") no estilo competição: empatados em score dividem a posição e a próxima pula (1, 2, 2, 4).
// - Entradas inválidas lançam TypeError.

export function normalize(entries) {
  const best = new Map();
  for (const e of entries) {
    if (typeof e.name !== "string" || !e.name) throw new TypeError("nome inválido");
    if (!Number.isFinite(e.score)) throw new TypeError("score inválido");
    const cur = best.get(e.name);
    if (!cur || e.score > cur.score || (e.score === cur.score && e.at < cur.at)) best.set(e.name, e);
  }
  return [...best.values()];
}

export function rank(entries) {
  const list = normalize(entries).sort(
    (a, b) => b.score - a.score || a.at - b.at || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  let prevScore;
  let prevRank = 0;
  return list.map((e, i) => {
    const r = i > 0 && e.score === prevScore ? prevRank : i + 1;
    prevScore = e.score;
    prevRank = r;
    return { ...e, rank: r };
  });
}

// Top N: todos com posição <= n, então empates na fronteira entram todos (podem passar de n entradas).
export function top(entries, n) {
  if (!Number.isInteger(n) || n < 0) throw new RangeError("n inválido");
  return rank(entries).filter((e) => e.rank <= n);
}

export function rankOf(entries, name) {
  const r = rank(entries).find((e) => e.name === name);
  return r ? r.rank : null;
}
