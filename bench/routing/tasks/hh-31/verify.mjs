import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "hh31-"));
const py = `
import itertools, random, sys, time, unittest
sys.path.insert(0, ".")
from shifts.picker import pick_shifts

def brute(jobs, k, gap):
    n = len(jobs)
    best = (0, [])
    for r in range(0, min(k, n) + 1):
        for comb in itertools.combinations(range(n), r):
            seq = sorted(comb, key=lambda i: (jobs[i][0], jobs[i][1]))
            ok = True
            for a, b in zip(seq, seq[1:]):
                if jobs[a][1] + gap > jobs[b][0] or jobs[a][3] == jobs[b][3]:
                    ok = False; break
            if not ok: continue
            w = sum(jobs[i][2] for i in seq)
            cand = (-w, list(seq))
            if best == (0, []) and w == 0 and not seq: continue
            cur = (-best[0], best[1])
            if w > best[0] or (w == best[0] and list(seq) < best[1]):
                best = (w, list(seq))
    return best

rnd = random.Random(31)
for it in range(1500):
    n = rnd.randint(0, 11)
    jobs = []
    for _ in range(n):
        s = rnd.randint(0, 14); e = s + rnd.randint(1, 5)
        jobs.append((s, e, rnd.choice([-3, -1, 0, 0, 1, 2, 3, 5, 5, 8]), rnd.choice("abc")))
    k = rnd.randint(0, 5); gap = rnd.choice([0, 0, 1, 2])
    exp = brute(jobs, k, gap)
    got = pick_shifts(list(jobs), k, gap)
    if (got[0], list(got[1])) != exp:
        print(f"jobs={jobs} k={k} gap={gap}: got {got}, expected {exp}"); sys.exit(1)

# validacao
for bad in [([(1, 1, 1, 'a')], 1, 0), ([(2, 1, 1, 'a')], 1, 0), ([(0, 1, 1, 'a')], -1, 0), ([(0, 1, 1, 'a')], 1, -1)]:
    try:
        pick_shifts(*bad)
    except ValueError:
        continue
    print("faltou ValueError", bad); sys.exit(1)
# grupos nao hashable-simples e entrada nao mutada
jobs = [(5, 6, 1, ("x", 1)), (0, 1, 1, ("x", 1)), (2, 3, 1, ("y",))]
cp = list(jobs)
if pick_shifts(jobs, 3, 0) != (3, [1, 2, 0]) or jobs != cp:
    print("grupo tupla / mutacao", pick_shifts(jobs, 3, 0)); sys.exit(1)
# prefixo vence
if pick_shifts([(0, 1, 4, "a"), (1, 2, 0, "b")], 2, 0) != (4, [0]):
    print("prefixo deveria vencer"); sys.exit(1)
# desempenho
big = []
for _ in range(320):
    s = rnd.randint(0, 3000); big.append((s, s + rnd.randint(1, 40), rnd.randint(-5, 100), rnd.randint(0, 6)))
t = time.time()
r = pick_shifts(big, 15, 2)
if time.time() - t > 8: print("lento"); sys.exit(1)
seq = r[1]
if len(seq) > 15 or r[0] != sum(big[i][2] for i in seq): print("total incoerente"); sys.exit(1)
for a, b in zip(seq, seq[1:]):
    if big[a][1] + 2 > big[b][0] or big[a][3] == big[b][3]: print("restricao violada"); sys.exit(1)
`;
writeFileSync(join(dir, "chk.py"), py);
const t = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-t", ".", "-p", "test_*.py"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) { console.log("testes visíveis falham"); process.exit(1); }
const r = spawnSync("python3", ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(process.cwd())}); exec(open(${JSON.stringify(join(dir, "chk.py"))}).read())`], { encoding: "utf8", timeout: 60000, cwd: process.cwd() });
if (r.status !== 0) { console.log(((r.stdout || "") + (r.stderr || "")).slice(0, 400)); process.exit(1); }
