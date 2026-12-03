import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "hh27-"));
const py = `
import json, random, sys
from reactive import Engine

def full(spec, src):
    vals = dict(src)
    for name, kind, deps in spec:
        if kind == "src": continue
        a = [vals[d] for d in deps]
        vals[name] = F[kind](*a)
    return vals
F = {"sum": lambda *a: sum(a), "par": lambda *a: sum(a) % 2, "max": lambda *a: max(a), "cmp": lambda *a: a[0] > a[-1]}

out = []
rnd = random.Random(99)
for it in range(120):
    spec = []; nsrc = rnd.randint(1, 4)
    for i in range(nsrc): spec.append((f"s{i}", "src", ()))
    for i in range(rnd.randint(2, 14)):
        pool = [n for n, _, _ in spec]
        deps = tuple(rnd.sample(pool, rnd.randint(1, min(3, len(pool)))))
        spec.append((f"c{i}", rnd.choice(["sum", "par", "max", "cmp"]), deps))
    e = Engine(); src = {}
    level = {}; idx = {}
    for n, kind, deps in spec:
        idx[n] = len(idx)
        level[n] = 0 if kind == "src" else 1 + max(level[d] for d in deps)
        if kind == "src":
            src[n] = rnd.randint(0, 3); e.source(n, src[n])
        else:
            e.computed(n, F[kind], list(deps))
    log = []
    for n, _, _ in spec:
        for _k in range(rnd.randint(0, 2)):
            e.subscribe(n, lambda name, o, nw, tag=_k: log.append((name, tag, o, nw)))
    for step in range(8):
        before = full(spec, src)
        upd = {k: rnd.randint(0, 3) for k in rnd.sample(list(src), rnd.randint(1, len(src)))}
        log.clear()
        e.set_many(dict(upd))
        src.update(upd)
        after = full(spec, src)
        for n in after:
            if e.get(n) != after[n]:
                print("valor incorreto", n); sys.exit(1)
        ch = sorted([n for n in after if before[n] != after[n]], key=lambda n: (level[n], idx[n]))
        got = [l[0] for l in log]
        exp = []
        for n in ch:
            exp += [n] * sum(1 for l in log if l[0] == n)
        if got != exp or [l[0] for l in log if True] != exp:
            print("ordem de notificação", got, exp); sys.exit(1)
        for n in set(got):
            tags = [l[1] for l in log if l[0] == n]
            if tags != sorted(tags): print("ordem de inscrição"); sys.exit(1)
            for l in log:
                if l[0] == n and (l[2], l[3]) != (before[n], after[n]): print("old/new errado"); sys.exit(1)
    out.append(len(log))

# recalculo no maximo uma vez (diamante largo)
e = Engine(); calls = []
e.source("a", 0)
for i in range(6): e.computed(f"m{i}", lambda a, i=i: a + i, ["a"])
e.computed("top", lambda *m: calls.append(1) or sum(m), [f"m{i}" for i in range(6)])
calls.clear(); e.set_many({"a": 1})
if len(calls) != 1: print("recalculo duplicado", len(calls)); sys.exit(1)

# remocao durante notificacao
e = Engine(); e.source("a", 0); log = []
ids = {}
def first(n, o, nw): log.append("first"); e.unsubscribe(ids["second"]); e.unsubscribe(ids["first"])
ids["first"] = e.subscribe("a", first)
ids["second"] = e.subscribe("a", lambda n, o, nw: log.append("second"))
ids["third"] = e.subscribe("a", lambda n, o, nw: log.append("third"))
e.set_many({"a": 1})
if log != ["first", "third"]: print("remocao durante notificacao", log); sys.exit(1)
e.set_many({"a": 2})
if log != ["first", "third", "third"]: print("remocao nao persistiu", log); sys.exit(1)

# inscricao durante notificacao so vale no proximo lote
e = Engine(); e.source("a", 0); log = []
def adder(n, o, nw):
    log.append(("adder", nw))
    if nw == 1: e.subscribe("a", lambda n2, o2, nw2: log.append(("late", nw2)))
e.subscribe("a", adder)
e.set_many({"a": 1}); e.set_many({"a": 2})
if log != [("adder", 1), ("adder", 2), ("late", 2)]: print("inscricao durante notificacao", log); sys.exit(1)

# reentrada enfileirada, FIFO, retorno imediato
e = Engine(); e.source("a", 0); e.source("b", 0); log = []; rets = []
e.computed("s", lambda a, b: a + b, ["a", "b"])
def on_a(n, o, nw):
    log.append(("a", nw)); rets.append(e.set_many({"b": nw * 10})); log.append(("a-after-call", e.get("b")))
e.subscribe("a", on_a)
e.subscribe("a", lambda n, o, nw: log.append(("a2", nw)))
e.subscribe("b", lambda n, o, nw: log.append(("b", nw)))
e.subscribe("s", lambda n, o, nw: log.append(("s", o, nw)))
e.set_many({"a": 1})
exp = [("a", 1), ("a-after-call", 0), ("a2", 1), ("s", 0, 1), ("b", 10), ("s", 1, 11)]
if log != exp or rets != [None]: print("reentrada", log); sys.exit(1)
# erro dentro de callback reentrante nao deve deixar o motor travado
e = Engine(); e.source("a", 0)
def bad(n, o, nw):
    try: e.set_many({"nope": 1})
    except KeyError: log.append("keyerr")
log = []
e.subscribe("a", bad); e.set_many({"a": 1}); e.set_many({"a": 2})
if log != ["keyerr", "keyerr"]: print("validacao em callback", log); sys.exit(1)
# atomicidade
e = Engine(); e.source("a", 0); e.computed("c", lambda a: a, ["a"])
try: e.set_many({"a": 5, "c": 1})
except TypeError: pass
if e.get("a") != 0: print("nao atomico"); sys.exit(1)
# cadeia reentrante longa
e = Engine(); e.source("a", 0); seen = []
def chain(n, o, nw):
    seen.append(nw)
    if nw < 5: e.set_many({"a": nw + 1})
e.subscribe("a", chain); e.set_many({"a": 1})
if seen != [1, 2, 3, 4, 5] or e.get("a") != 5: print("cadeia", seen); sys.exit(1)
print(json.dumps(out + [len(log)]))
`;
writeFileSync(join(dir, "chk.py"), py);
let ref = null;
for (const seed of ["0", "1", "2", "3", "7", "42", "1234"]) {
  const env = { ...process.env, PYTHONHASHSEED: seed };
  const t = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-t", ".", "-p", "test_*.py"], { encoding: "utf8", timeout: 20000, env });
  if (t.status !== 0) { console.log(`testes visíveis falham com PYTHONHASHSEED=${seed}`); process.exit(1); }
  const r = spawnSync("python3", ["-c", `import sys; sys.path.insert(0, "."); exec(open(${JSON.stringify(join(dir, "chk.py"))}).read())`], { encoding: "utf8", timeout: 30000, env });
  if (r.status !== 0) { console.log(`seed ${seed}: ` + ((r.stdout || "") + (r.stderr || "")).slice(0, 300)); process.exit(1); }
  if (ref === null) ref = r.stdout; else if (ref !== r.stdout) { console.log("saída varia com PYTHONHASHSEED"); process.exit(1); }
}
