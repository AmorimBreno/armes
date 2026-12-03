import { spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
const fail = (m) => { console.log(m); process.exit(1); };
const EXPECTED = ["329fdac0e0e7927e", "71b7ba7184387ad2", "08c04fe8ee670a1a", "0bbb3b2a6446929b", "8057e369227227ff", "da3977c38aa90694", "caf1e26298a6cbe1", "0bbb3b2a6446929b", "24a7a63991116314", "40143ff128bb3c03", "2f0c9c5106db79c4", "0bbb3b2a6446929b", "467cd2dc020d036e", "fba78beb78b93b43", "0637ebd984416c38", "0bbb3b2a6446929b", "701bcea3e0b7ca30", "af9b5018878adac3", "f61ae9e42a0152c5", "0bbb3b2a6446929b", "f3bac9cdfa338134", "37cbb34bb8176a54", "b180ab2ed1f92af5", "0bbb3b2a6446929b", "0bbb3b2a6446929b", "8c1f532e4a0db498", "824c4b4b8ec6e3ab", "467cd2dc020d036e", "99e95fe92c58cbc9", "05d5e4bfbe85f783", "b7f174f57651b719", "2d19bbef28f3032c", "c4aee93b113b0796", "5005b32f85559047", "2171d25119066b33", "2d19bbef28f3032c", "9990d29eb1f491d6", "149e43077cdfb2ab", "b90b9cf9154200c0", "2d19bbef28f3032c", "e94bd882c1ab9d31", "1c2f8e2b15fbd58f", "60fe93ff4f12ce80", "2d19bbef28f3032c", "7c3263bf9f34d052", "0040174509c853a1", "1fbd30a6db0554fe", "2d19bbef28f3032c", "a9435684db7281bf", "a2a0398e7f02295a", "14894869050228e3", "2d19bbef28f3032c", "2d19bbef28f3032c", "7966d16e3c0606b7", "905a138ce54cbd45", "e94bd882c1ab9d31", "0cd461674acbe17f", "d49cf30ff92f462a", "34c3fbde428c11b5", "81ca2b2e705ccdd1", "4ea550efde907580", "50587acb40380026", "09ecce3220faa264", "81ca2b2e705ccdd1", "703a39487429c939", "ed242f97f1be107b", "a438a3b71d9a7e25", "81ca2b2e705ccdd1", "7d5db6c5895b44b7", "85890210fda80a2d", "3c4b2b9883d31370", "81ca2b2e705ccdd1", "0329864f302e5846", "c06ba77cc602c3f7", "f0862d0c55397c12", "81ca2b2e705ccdd1", "617e8c16d5eba45c", "316e4cd958483441", "400c89e34ecfd19a", "81ca2b2e705ccdd1", "81ca2b2e705ccdd1", "9c23084cf14c16e4", "28513087cc6ded92", "7d5db6c5895b44b7"];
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
print(json.dumps(out))
`;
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
