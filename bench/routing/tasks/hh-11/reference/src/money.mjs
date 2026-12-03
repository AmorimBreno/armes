// Dinheiro em centavos (inteiros).

// divisão arredondada: metade se afasta de zero
export function roundDiv(num, den) {
  if (!Number.isInteger(num) || !Number.isInteger(den) || den <= 0) throw new RangeError("roundDiv: argumentos inválidos");
  const a = Math.abs(num);
  const q = Math.floor((2 * a + den) / (2 * den));
  return num < 0 && q !== 0 ? -q : q;
}

// reparte `total` em partes proporcionais a `weights` (inteiros >= 0).
// Método do maior resto; empate no resto vai para o menor índice. A soma é sempre `total`.
export function allocate(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  const base = weights.map((w) => Math.floor((total * w) / sum));
  const rest = weights.map((w, i) => ({ i, r: (total * w) % sum }));
  let left = total - base.reduce((a, b) => a + b, 0);
  rest.sort((a, b) => b.r - a.r || a.i - b.i);
  for (const { i } of rest) {
    if (left <= 0) break;
    base[i] += 1;
    left -= 1;
  }
  return base;
}
