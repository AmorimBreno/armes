const chk = (xs) => { if (xs.length === 0) throw new RangeError("vazia"); for (const x of xs) if (typeof x !== "number" || !Number.isFinite(x)) throw new TypeError("não numérico"); };
export function mean(xs) { chk(xs); return xs.reduce((a, b) => a + b, 0) / xs.length; }
export function median(xs) { chk(xs); const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
