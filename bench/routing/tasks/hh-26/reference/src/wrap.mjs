// Quebra de linha mínima-irregularidade (estilo TeX) para relatórios em texto puro.

const SEP = /[ \t\n]+/;

export function words(par) {
  return par.split(SEP).filter((w) => w.length > 0);
}

function wrapParagraph(par, width) {
  const ws = words(par);
  const n = ws.length;
  if (n === 0) return [];
  const len = ws.map((w) => Array.from(w).length);
  const cost = new Float64Array(n + 1);
  const lines = new Int32Array(n + 1);
  const next = new Int32Array(n + 1);
  for (let i = n - 1; i >= 0; i--) {
    let bc = Infinity, bl = Infinity, bj = -1;
    let L = -1;
    for (let j = i + 1; j <= n; j++) {
      L += len[j - 1] + 1;
      if (L > width && j - i > 1) break;
      const c = j === n || L > width ? 0 : (width - L) ** 2;
      const tc = c + cost[j], tl = 1 + lines[j];
      if (tc < bc || (tc === bc && (tl < bl || (tl === bl && j > bj)))) {
        bc = tc; bl = tl; bj = j;
      }
    }
    cost[i] = bc; lines[i] = bl; next[i] = bj;
  }
  const out = [];
  for (let i = 0; i < n; i = next[i]) out.push(ws.slice(i, next[i]).join(" "));
  return out;
}

export function wrapLines(text, width) {
  return wrap(text, width).split("\n");
}

export function wrap(text, width) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError("width inválido");
  return text
    .split("\n\n")
    .map((p) => wrapParagraph(p, width).join("\n"))
    .join("\n\n");
}
