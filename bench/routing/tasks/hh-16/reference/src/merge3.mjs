// Merge de três vias por linhas. Veja o README.
function hunks(base, other) {
  const n = base.length, m = other.length, w = m + 1;
  const L = new Int32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      L[i * w + j] = base[i] === other[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  const out = [];
  let i = 0, j = 0, si = 0, sj = 0;
  const flush = (ei, ej) => { if (ei > si || ej > sj) out.push({ s: si, e: ei, lines: other.slice(sj, ej) }); };
  while (i < n && j < m) {
    if (base[i] === other[j]) { flush(i, j); i++; j++; si = i; sj = j; }
    else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++;
    else j++;
  }
  flush(n, m);
  return out;
}

const kind = (x) => (x.o && x.t ? "b" : x.o ? "o" : "t");
const same = (a, b) => a.s === b.s && a.e === b.e && a.lines.length === b.lines.length && a.lines.every((x, k) => x === b.lines[k]);

function render(base, s, e, hs) {
  const out = [];
  let pos = s;
  for (const h of hs) { out.push(...base.slice(pos, h.s), ...h.lines); pos = h.e; }
  out.push(...base.slice(pos, e));
  return out;
}

export function merge3(base, ours, theirs) {
  const ho = hunks(base, ours), ht = hunks(base, theirs);
  const items = [];
  const usedT = new Set();
  for (const o of ho) {
    const k = ht.findIndex((t, idx) => !usedT.has(idx) && same(o, t));
    if (k >= 0) { usedT.add(k); items.push({ s: o.s, e: o.e, o, t: ht[k] }); } else items.push({ s: o.s, e: o.e, o });
  }
  ht.forEach((t, idx) => { if (!usedT.has(idx)) items.push({ s: t.s, e: t.e, t }); });
  items.sort((a, b) => a.s - b.s || a.e - b.e);
  // componentes: varredura por união de intervalos fechados que se tocam entre lados diferentes
  const comps = [];
  for (const it of items) {
    let hit = [];
    comps.forEach((c, idx) => { if (c.items.some((x) => kind(x) !== kind(it) && x.s <= it.e && it.s <= x.e)) hit.push(idx); });
    if (!hit.length) comps.push({ s: it.s, e: it.e, items: [it] });
    else {
      const c = comps[hit[0]];
      for (const idx of hit.slice(1).reverse()) { const d = comps.splice(idx, 1)[0]; c.items.push(...d.items); c.s = Math.min(c.s, d.s); c.e = Math.max(c.e, d.e); }
      c.items.push(it); c.s = Math.min(c.s, it.s); c.e = Math.max(c.e, it.e);
    }
  }
  comps.sort((a, b) => a.s - b.s);
  const chunks = [];
  let conflicts = 0;
  const ok = (lines) => {
    if (!lines.length) return;
    const last = chunks[chunks.length - 1];
    if (last && last.type === "ok") last.lines.push(...lines); else chunks.push({ type: "ok", lines: [...lines] });
  };
  let pos = 0;
  for (const c of comps) {
    ok(base.slice(pos, c.s));
    const so = c.items.filter((x) => x.o).map((x) => x.o).sort((a, b) => a.s - b.s);
    const st = c.items.filter((x) => x.t).map((x) => x.t).sort((a, b) => a.s - b.s);
    const lo = render(base, c.s, c.e, so), lt = render(base, c.s, c.e, st);
    if (lo.length === lt.length && lo.every((x, k) => x === lt[k])) ok(lo);
    else if (!so.length) ok(lt);
    else if (!st.length) ok(lo);
    else { chunks.push({ type: "conflict", base: base.slice(c.s, c.e), ours: lo, theirs: lt }); conflicts++; }
    pos = c.e;
  }
  ok(base.slice(pos));
  return { chunks, conflicts };
}
