import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
const vis = spawnSync("python3", ["-m", "unittest"], { encoding: "utf8", timeout: 20000 });
if (vis.status !== 0) fail("testes visíveis falham: " + (vis.stderr || "").split("\n").slice(-4).join(" "));
const PY = String.raw`
import sys, os, random, heapq, time
sys.path.insert(0, os.getcwd())
from pathing.ksp import k_shortest_paths
errs = []
def bad(m):
    if len(errs) < 6: errs.append(m)

def simple_adj(edges):
    adj = {}
    for u, v, w in edges:
        adj.setdefault(u, {}); adj.setdefault(v, {})
        if u != v and (v not in adj[u] or w < adj[u][v]): adj[u][v] = w
    return adj

def brute(edges, s, t):
    adj = simple_adj(edges)
    if s == t: return [(0, [s])]
    if s not in adj or t not in adj: return []
    out = []
    def dfs(u, path, cost, seen):
        if u == t:
            out.append((cost, list(path))); return
        for v, w in adj[u].items():
            if v in seen: continue
            seen.add(v); path.append(v)
            dfs(v, path, cost + w, seen)
            path.pop(); seen.discard(v)
    dfs(s, [s], 0, {s})
    out.sort(key=lambda x: (x[0], x[1]))
    return out

def astar_oracle(edges, s, t, k):
    adj = simple_adj(edges)
    if s == t: return [(0, [s])]
    if s not in adj or t not in adj: return []
    radj = {}
    for u in adj:
        for v, w in adj[u].items(): radj.setdefault(v, {})[u] = w
    h = {t: 0}; hp = [(0, t)]
    while hp:
        d, u = heapq.heappop(hp)
        if d > h[u]: continue
        for p, w in radj.get(u, {}).items():
            if d + w < h.get(p, 1 << 60):
                h[p] = d + w; heapq.heappush(hp, (d + w, p))
    if s not in h: return []
    heap = [(h[s], (s,), 0)]
    out = []
    while heap and len(out) < k:
        f, path, g = heapq.heappop(heap)
        u = path[-1]
        if u == t:
            out.append((g, list(path))); continue
        for v, w in adj[u].items():
            if v in path or v not in h: continue
            heapq.heappush(heap, (g + w + h[v], path + (v,), g + w))
    return out

def norm(res):
    return [(c, list(p)) for c, p in res]

R = random.Random(99)
# 1) força bruta em grafos pequenos, muitos empates e pesos 0
for it in range(900):
    n = R.randint(2, 7)
    str_nodes = R.random() < 0.4
    names = [("n" + str(i)) if str_nodes else i for i in range(n)]
    dens = R.choice([0.25, 0.5, 0.8, 1.0])
    wmax = R.choice([0, 1, 1, 2, 3])
    edges = []
    for u in names:
        for v in names:
            if R.random() < dens:
                edges.append((u, v, R.randint(0, wmax)))
                if R.random() < 0.15: edges.append((u, v, R.randint(0, wmax)))
    R.shuffle(edges)
    s, t = R.choice(names), R.choice(names)
    if R.random() < 0.05: t = "zz" if str_nodes else 99
    k = R.choice([1, 2, 3, 5, 8, 13, 40, 1000])
    exp = brute(edges, s, t)[:k]
    try:
        got = norm(k_shortest_paths(iter(edges), s, t, k))
    except Exception as e:
        bad(f"exceção {type(e).__name__}: {e} em edges={edges} s={s} t={t} k={k}"); continue
    if got != exp:
        bad(f"caso {it}: s={s} t={t} k={k} edges={edges}\n  esperado={exp}\n  obtido={got}")
        if len(errs) >= 3: break

# 2) casos de borda explícitos
chk = [
    (k_shortest_paths([(1, 2, 1)], 5, 5, 3), [(0, [5])]),
    (k_shortest_paths([(1, 2, 1)], 1, 5, 3), []),
    (k_shortest_paths([(1, 2, 1)], 1, 2, -1), []),
    (k_shortest_paths([(1, 2, 1)], 1, 2, 5), [(1, [1, 2])]),
    (k_shortest_paths([(1, 1, 0), (1, 2, 4), (1, 2, 2), (2, 1, 0)], 1, 2, 5), [(2, [1, 2])]),
    (k_shortest_paths([(1, 2, 0), (2, 1, 0), (2, 3, 0), (1, 3, 0)], 1, 3, 9), [(0, [1, 2, 3]), (0, [1, 3])]),
    # caminho de custo 0 passando por ciclo de peso 0 que não pode ser reutilizado
    (k_shortest_paths([(0, 1, 0), (1, 0, 0), (0, 2, 0), (1, 3, 5), (2, 3, 5), (2, 1, 0)], 0, 3, 10), brute([(0, 1, 0), (1, 0, 0), (0, 2, 0), (1, 3, 5), (2, 3, 5), (2, 1, 0)], 0, 3)),
]
for i, (g, e) in enumerate(chk):
    if norm(g) != e: bad(f"borda {i}: obtido {g}, esperado {e}")
try:
    k_shortest_paths([(1, 2, -1)], 1, 2, 1); bad("peso negativo deveria levantar ValueError")
except ValueError: pass

# 3) grafos médios contra A* exato
def grid(n, wfun):
    e = []
    for i in range(n):
        for j in range(n):
            for di, dj in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                a, b = i + di, j + dj
                if 0 <= a < n and 0 <= b < n: e.append(((i, j), (a, b), wfun(i, j, a, b)))
    return e
# nós como inteiros para comparação
def gid(n, wfun):
    return [(u[0] * n + u[1], v[0] * n + v[1], w) for u, v, w in grid(n, wfun)]
for name, edges, s, t, k in [
    ("malha 6x6 pesos 1", gid(6, lambda *a: 1), 0, 35, 150),
    ("malha 6x6 pesos 0/1", gid(6, lambda i, j, a, b: (i + j + a + b) % 2), 0, 35, 150),
    ("malha 5x5 tudo zero", gid(5, lambda *a: 0), 0, 24, 120),
]:
    t0 = time.time()
    got = norm(k_shortest_paths(edges, s, t, k))
    exp = astar_oracle(edges, s, t, k)
    if got != exp:
        i = next((i for i in range(min(len(got), len(exp))) if got[i] != exp[i]), min(len(got), len(exp)))
        bad(f"{name}: diverge no índice {i}: obtido {got[i] if i < len(got) else None}, esperado {exp[i] if i < len(exp) else None} (len {len(got)} vs {len(exp)})")
n = 120
edges = []
for u in range(n):
    for _ in range(4):
        v = R.randrange(n)
        edges.append((u, v, R.choice([0, 1, 1, 2, 3, 3, 5])))
for s, t in [(0, n - 1), (3, 77), (50, 2)]:
    got = norm(k_shortest_paths(edges, s, t, 80))
    exp = astar_oracle(edges, s, t, 80)
    if got != exp: bad(f"grafo aleatório {s}->{t}: divergiu (len {len(got)} vs {len(exp)})")

# 4) desempenho e propriedades em grafo grande (sem oráculo)
def perf(label, edges, s, t, k, limit):
    t0 = time.time()
    got = norm(k_shortest_paths(edges, s, t, k))
    dt = time.time() - t0
    adj = simple_adj(edges)
    if len(got) != k: bad(f"{label}: esperava {k} caminhos, vieram {len(got)}"); return
    if dt > limit: bad(f"{label}: lento demais ({dt:.1f}s > {limit}s)")
    seen = set(); prev = None
    for c, p in got:
        if p[0] != s or p[-1] != t or len(set(p)) != len(p): bad(f"{label}: caminho inválido {p}"); return
        if sum(adj[a][b] for a, b in zip(p, p[1:])) != c: bad(f"{label}: custo errado {c} {p}"); return
        if tuple(p) in seen: bad(f"{label}: caminho repetido"); return
        seen.add(tuple(p))
        if prev is not None and (c, p) <= prev: bad(f"{label}: fora de ordem {prev} -> {(c, p)}"); return
        prev = (c, p)
perf("malha 14x14", gid(14, lambda i, j, a, b: 1 + (i * 3 + j * 5 + a + b) % 3), 0, 14 * 14 - 1, 300, 12)
perf("malha 9x9 zeros", gid(9, lambda i, j, a, b: (i + j) % 2 * ((a + b) % 2)), 0, 80, 80, 12)
big = []
for u in range(400):
    for _ in range(5): big.append((u, R.randrange(400), R.choice([0, 1, 2, 2, 3, 7])))
perf("grafo 400 nós", big, 0, 399, 200, 12)
print("\n".join(errs))
sys.exit(1 if errs else 0)
`;
const dir = mkdtempSync(join(tmpdir(), "hh04-"));
const f = join(dir, "check.py");
writeFileSync(f, PY);
const r = spawnSync("python3", [f], { encoding: "utf8", timeout: 90000, cwd: process.cwd() });
if (r.status !== 0) fail(((r.stdout || "") + (r.stderr || "")).slice(0, 2500));
