function parse(s) {
  if (typeof s !== "string" || !/^[+-]?\d+(\.\d+)?$/.test(s)) throw new SyntaxError("decimal inválido");
  let neg = s[0] === "-"; const t = s.replace(/^[+-]/, ""); const [i, f = ""] = t.split(".");
  return { n: BigInt(i + f) * (neg ? -1n : 1n), sc: f.length };
}
function fmt(n, sc) {
  const neg = n < 0n; let d = (neg ? -n : n).toString().padStart(sc + 1, "0");
  const out = sc ? d.slice(0, d.length - sc) + "." + d.slice(d.length - sc) : d;
  return (neg && n !== 0n ? "-" : "") + out;
}
const up = (x, sc, to) => x * 10n ** BigInt(to - sc);
export function add(a, b) { const x = parse(a), y = parse(b); const sc = Math.max(x.sc, y.sc); return fmt(up(x.n, x.sc, sc) + up(y.n, y.sc, sc), sc); }
export function sub(a, b) { const x = parse(a), y = parse(b); const sc = Math.max(x.sc, y.sc); return fmt(up(x.n, x.sc, sc) - up(y.n, y.sc, sc), sc); }
export function mul(a, b) { const x = parse(a), y = parse(b); return fmt(x.n * y.n, x.sc + y.sc); }
export function div(a, b, escala) {
  const x = parse(a), y = parse(b);
  if (!Number.isInteger(escala) || escala < 0) throw new RangeError("escala");
  if (y.n === 0n) throw new RangeError("div0");
  // x/y = (x.n/10^x.sc)/(y.n/10^y.sc); queremos q = round(x/y * 10^escala)
  let num = x.n * 10n ** BigInt(escala + y.sc), den = y.n * 10n ** BigInt(x.sc);
  if (den < 0n) { num = -num; den = -den; }
  const neg = num < 0n; const an = neg ? -num : num;
  let q = an / den; const r = an % den; const twice = r * 2n;
  if (twice > den || (twice === den && q % 2n === 1n)) q += 1n;
  return fmt(neg ? -q : q, escala);
}
