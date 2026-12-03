import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const fail = (m) => { console.log(m); process.exit(1); };
const EXPECTED = ;
const HARNESS = `import sys, json
sys.dont_write_bytecode = True
from report.exporters import export_csv, export_tsv, export_markdown
D1 = [
 {"name": "banana", "qty": 5, "price": 2.5}, {"name": "Apple", "qty": 3, "price": 4.0},
 {"name": "cherry, red", "qty": 3, "price": None}, {"name": 'say "hi"', "qty": 0},
 {"name": "apple", "qty": 3, "price": 4.0}, {"name": "Pipe|Name", "qty": 7, "price": 1.005},
 {"name": "tab\\tname\\nnl", "qty": 2, "price": 0.0}, {"name": "Zed", "qty": 5, "price": 2.5},
 {"name": "dup", "qty": 1, "price": 9.99}, {"name": "DUP", "qty": 1, "price": 9.99},
 {"name": "dup2", "qty": 1, "price": None},
]
out = []
for fn in (export_csv, export_tsv, export_markdown):
    for sort_by in ("name", "qty", "price"):
        for desc in (False, True):
            for mq in (0, 1, 3, 100):
                out.append(fn(D1, sort_by, desc, mq))
    out.append(fn([]))
    out.append(fn(D1[:1], descending=True))
    out.append(fn(D1, sort_by="nonexistent", descending=True))
    out.append(fn(D1, "qty", True))
print(json.dumps(out))`;
if (!existsSync("report/rows.py")) fail("falta report/rows.py");
const rows = readFileSync("report/rows.py", "utf8");
if (!/def\s+prepare_rows\b/.test(rows)) fail("prepare_rows não definida em rows.py");
const exp = readFileSync("report/exporters.py", "utf8").replace(/#.*$/gm, "");
if (/\bsorted\s*\(|\.sort\s*\(|\breversed\s*\(/.test(exp)) fail("exporters.py ainda ordena diretamente");
if (!/prepare_rows/.test(exp)) fail("exporters.py não usa prepare_rows");
const r = spawnSync("python3", ["-c", HARNESS], { encoding: "utf8" });
if (r.status !== 0) fail("erro ao executar: " + r.stderr.trim().split("\n").slice(-1)[0]);
const out = JSON.parse(r.stdout);
if (out.length !== EXPECTED.length) fail("quantidade de saídas diferente");
for (let i = 0; i < out.length; i++) {
  const h = createHash("sha256").update(out[i]).digest("hex").slice(0, 16);
  if (h !== EXPECTED[i]) fail(`comportamento mudou no caso ${i}: ${JSON.stringify(out[i]).slice(0, 120)}`);
}
const t = spawnSync("python3", ["-B", "-m", "unittest", "discover", "-s", "tests"], { encoding: "utf8", timeout: 15000, env: { ...process.env, PYTHONPATH: process.cwd() } });
if (t.status !== 0) fail("testes em tests/ falhando");
