import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";
for (const d of ["__pycache__", "tests/__pycache__"]) rmSync(d, { recursive: true, force: true });
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(77031);
const ri = (n) => Math.floor(R() * n);
// ---- oráculo independente (recursão com memo, escolhe a menor sequência de custo e desempata lexicograficamente)
function oracle(text, width) {
  const out = [];
  for (const para of text.split("\n")) {
    const words = [];
    for (const w of para.split(/\s+/).filter(Boolean)) {
      if (w.length > width) for (let i = 0; i < w.length; i += width) words.push(w.slice(i, i + width)); else words.push(w);
    }
    if (!words.length) { out.push(""); continue; }
    const n = words.length;
    const memo = new Map();
    const best = (i) => { // retorna {cost, counts:[...]}
      if (i === n) return { cost: 0, counts: [] };
      if (memo.has(i)) return memo.get(i);
      let res = null, len = -1;
      for (let j = i; j < n; j++) {
        len += words[j].length + 1;
        if (len > width) break;
        const rest = best(j + 1);
        const cost = (j + 1 === n ? 0 : (width - len) ** 2) + rest.cost;
        const counts = [j - i + 1, ...rest.counts];
        if (!res || cost < res.cost || (cost === res.cost && lexGreater(counts, res.counts))) res = { cost, counts };
      }
      memo.set(i, res);
      return res;
    };
    let i = 0;
    for (const c of best(0).counts) { out.push(words.slice(i, i + c).join(" ")); i += c; }
  }
  return out;
}
function lexGreater(a, b) { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] > b[i]; return a.length > b.length; }

const vocab = ["a", "bb", "ccc", "dddd", "eeeee", "ffffff", "ggggggg", "hhhhhhhh", "ii", "j", "kkkkkkkkkkkk", "ç", "ãé"];
const mkText = (maxW, paras) => {
  const ps = [];
  for (let p = 0; p < paras; p++) {
    const n = ri(maxW);
    const ws = [];
    for (let i = 0; i < n; i++) ws.push(vocab[ri(vocab.length)] + (ri(9) === 0 ? vocab[ri(vocab.length)] : ""));
    ps.push(ws.join(ri(6) === 0 ? "  " : " "));
  }
  return ps.join("\n");
};
const cases = [];
const hand = [
  ["aaa bbb ccc", 7], ["", 5], ["\n", 3], ["a\n\nb", 5], ["abcdefghij", 4], ["abcdefghijkl x", 4], ["ab cd ef", 5],
  ["  a   b \t c ", 10], ["aaaa bbbb cccc dddd", 9], ["x " .repeat(10).trim(), 1], ["ab abc", 6],
  ["one two three four five six seven eight nine ten", 11], ["aaa bb cc ddddd", 8], ["a\r\nb", 3], ["ab cd ef", 5],
  ["the quick brown fox jumps over the lazy dog", 10], ["abcdefgh ij kl mn", 8], ["abcdefghi jk", 4],
  ["lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor", 20],
];
for (const [t, w] of hand) cases.push({ text: t, width: w });
for (let k = 0; k < 400; k++) cases.push({ text: mkText(14, 1 + ri(3)), width: 1 + ri(16) });
for (let k = 0; k < 60; k++) cases.push({ text: mkText(30, 2), width: 8 + ri(30) });
const big = [];
for (let i = 0; i < 40000; i++) big.push(vocab[(i * 7 + (i >> 3)) % vocab.length]);
const dir = mkdtempSync(join(tmpdir(), "w-"));
const runner = join(dir, "run.py");
writeFileSync(runner, `import sys, json, time
sys.path.insert(0, ".")
import textwrap_opt as m
d = json.load(open(sys.argv[1]))
out = []
for c in d["cases"]:
    try:
        out.append(m.wrap(c["text"], c["width"]))
    except Exception as e:
        out.append("EXC:" + type(e).__name__)
bad = []
for w in [0, -3, 2.0, "4", None, True]:
    try:
        m.wrap("x", w); bad.append(repr(w))
    except ValueError:
        pass
    except Exception as e:
        bad.append(repr(w) + ":" + type(e).__name__)
t = time.time()
big = m.wrap(d["big"], 72)
el = time.time() - t
print(json.dumps({"out": out, "bad": bad, "big": big, "t": el}))
`);
writeFileSync(join(dir, "in.json"), JSON.stringify({ cases, big: big.join(" ") }));
const r = spawnSync("python3", ["-B", "-I", "-c", `import sys,runpy; sys.path.insert(0,'.'); sys.argv=['r','${join(dir, "in.json")}']; runpy.run_path('${runner}', run_name='__main__')`], { encoding: "utf8", timeout: 40000, cwd: process.cwd(), maxBuffer: 1 << 28 });
if (r.status !== 0) fail("runner falhou: " + (r.stderr || r.stdout).slice(-300));
const res = JSON.parse(r.stdout);
if (res.bad.length) fail("width inválido deveria levantar ValueError: " + res.bad.join(","));
let nf = 0;
for (let i = 0; i < cases.length; i++) {
  const exp = oracle(cases[i].text, cases[i].width);
  if (JSON.stringify(exp) !== JSON.stringify(res.out[i])) {
    fail(`wrap(${JSON.stringify(cases[i].text)}, ${cases[i].width}) esperado ${JSON.stringify(exp)} obtido ${JSON.stringify(res.out[i])}`);
  }
}
const eb = oracleBigCheck();
function oracleBigCheck() { return big.length; }
const lines = res.big;
if (!lines.every((l) => l.length <= 72 && l.length > 0)) fail("texto grande: linha inválida");
if (lines.join(" ").split(" ").length !== big.length) fail("texto grande: palavras perdidas");
if (res.t > 8) fail("texto grande lento: " + res.t.toFixed(1) + "s");
const t = spawnSync("python3", ["-B", "-m", "unittest", "discover", "-s", "tests"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fail("testes visíveis falham");
