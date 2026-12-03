import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const cp = (s) => Array.from(s).length;
// modelo por força bruta
function best(ws, width) {
  const n = ws.length;
  if (n === 0) return [];
  let bestSeq = null, bestKey = null;
  for (let mask = 0; mask < 1 << (n - 1); mask++) {
    const seq = []; let c = 1;
    for (let i = 0; i < n - 1; i++) { if (mask >> i & 1) { seq.push(c); c = 1; } else c++; }
    seq.push(c);
    let ok = true, cost = 0, i = 0;
    for (let k = 0; k < seq.length; k++) {
      const part = ws.slice(i, i + seq[k]); i += seq[k];
      const L = part.reduce((s, w) => s + cp(w), 0) + part.length - 1;
      if (part.length > 1 && L > width) { ok = false; break; }
      if (k < seq.length - 1 && L <= width) cost += (width - L) ** 2;
    }
    if (!ok) continue;
    let better = false;
    if (!bestKey) better = true;
    else if (cost !== bestKey.cost) better = cost < bestKey.cost;
    else if (seq.length !== bestKey.seq.length) better = seq.length < bestKey.seq.length;
    else { for (let k = 0; k < seq.length; k++) if (seq[k] !== bestKey.seq[k]) { better = seq[k] > bestKey.seq[k]; break; } }
    if (better) { bestKey = { cost, seq }; }
  }
  const out = []; let i = 0;
  for (const c of bestKey.seq) { out.push(ws.slice(i, i + c).join(" ")); i += c; }
  return out;
}
const modelWrap = (text, width) => text.split("\n\n").map((p) => best(p.split(/[ \t\n]+/).filter(Boolean), width).join("\n")).join("\n\n");
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const { wrap, wrapLines } = await import(pathToFileURL(resolve("src/wrap.mjs")).href);
  // exemplos fixos
  const fixed = [
    ["aaa bb cc ddddd", 6, "aaa\nbb cc\nddddd"],
    ["", 5, ""],
    ["   \n\t ", 5, ""],
    ["a\n\n\n\nb", 3, "a\n\n\n\nb"],
    ["a\n\n\nb c", 3, "a\n\nb c"],
  ];
  for (const [i, w, e] of fixed) { const g = wrap(i, w); if (g !== e) fail(`wrap(${JSON.stringify(i)},${w}) = ${JSON.stringify(g)}, esperado ${JSON.stringify(e)}`); }
  // code points e NBSP
  { const g = wrap("😀😀 😀😀 😀😀", 5); if (g !== "😀😀 😀😀\n😀😀") fail("code points: " + JSON.stringify(g)); }
  { const g = wrap("aa bb cc", 5); if (g !== "aa bb\ncc") fail("NBSP deve fazer parte da palavra: " + JSON.stringify(g)); }
  const R = rng(777);
  const alpha = ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "ggggggg", "😀", "é", "xy z", "hhhhhhhhhh"];
  for (let k = 0; k < 1500; k++) {
    const nw = Math.floor(R() * 11);
    const width = 1 + Math.floor(R() * 14);
    let text = "";
    for (let i = 0; i < nw; i++) {
      text += alpha[Math.floor(R() * alpha.length)];
      const r = R();
      text += r < 0.7 ? " " : r < 0.8 ? "  " : r < 0.9 ? "\n" : r < 0.95 ? "\n\n" : "\t";
    }
    if (R() < 0.3) text = " " + text;
    const e = modelWrap(text, width), g = wrap(text, width);
    if (g !== e) fail(`caso ${k}: wrap(${JSON.stringify(text)}, ${width}) = ${JSON.stringify(g)}, esperado ${JSON.stringify(e)}`);
    if (JSON.stringify(wrapLines(text, width)) !== JSON.stringify(e.split("\n"))) fail(`wrapLines diverge no caso ${k}`);
  }
  // desempenho
  const words = []; for (let i = 0; i < 60000; i++) words.push("w".repeat(1 + Math.floor(R() * 9)));
  const big = words.join(" ");
  const t0 = Date.now();
  const out = wrap(big, 72);
  if (Date.now() - t0 > 8000) fail("lento demais para texto grande");
  const lines = out.split("\n");
  if (lines.some((l) => cp(l) > 72)) fail("linha acima de width no texto grande");
  if (lines.join(" ").split(" ").length !== words.length) fail("palavras perdidas no texto grande");
  // propriedade: nenhuma linha (exceto a última) pode ser puxada p/ cima sem piorar, checada via custo total vs guloso
  const cost = (ls) => ls.slice(0, -1).reduce((s, l) => s + (72 - cp(l)) ** 2, 0);
  const greedy = []; { let cur = ""; for (const w of words) { if (!cur) cur = w; else if (cur.length + 1 + w.length <= 72) cur += " " + w; else { greedy.push(cur); cur = w; } } greedy.push(cur); }
  if (cost(lines) > cost(greedy)) fail("custo pior que o guloso");
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
