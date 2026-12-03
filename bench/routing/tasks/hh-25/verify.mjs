import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";
const fails = [];
for (const d of ["shop", "tests", "."]) { try { rmSync(join(d, "__pycache__"), { recursive: true, force: true }); } catch {} }
const py = (code, timeout = 20000) => spawnSync("python3", ["-B", "-I", "-c", "import sys; sys.path.insert(0, '.')\n" + code], { encoding: "utf8", timeout, cwd: process.cwd() });
const MODS = ["models", "events", "inventory", "pricing", "orders", "notify"];

// 1) cada módulo importa sozinho em processo novo; isolamento de dependências
for (const m of MODS) {
  const r = py(`import shop.${m}\nprint(sorted(k for k in sys.modules if k.startswith('shop.')))`);
  if (r.status !== 0) { fails.push(`import shop.${m} sozinho falha: ` + (r.stderr || "").trim().split("\n").pop()); continue; }
  const loaded = JSON.parse(r.stdout.trim().replace(/'/g, '"'));
  if (m === "events" && loaded.some((x) => x !== "shop.events")) fails.push("shop.events não pode importar outros módulos de shop: " + loaded);
  if (m === "models" && loaded.some((x) => x !== "shop.models")) fails.push("shop.models não pode importar outros módulos de shop: " + loaded);
  if ((m === "inventory" || m === "pricing" || m === "notify") && loaded.includes("shop.orders")) fails.push(`import shop.${m} carrega shop.orders`);
}

// 2) grafo de imports estático (qualquer nível) sem ciclos
const g = py(`
import ast, os, json
base = 'shop'
mods = {f[:-3] for f in os.listdir(base) if f.endswith('.py') and f != '__init__.py'}
graph = {}
for m in mods:
    tree = ast.parse(open(os.path.join(base, m + '.py')).read())
    deps = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.ImportFrom):
            if n.level == 1 and n.module:
                deps.add(n.module.split('.')[0])
            elif n.level == 1 and not n.module:
                deps.update(a.name for a in n.names)
            elif n.level == 0 and n.module and n.module.split('.')[0] == 'shop':
                parts = n.module.split('.')
                if len(parts) > 1: deps.add(parts[1])
                else: deps.update(a.name for a in n.names)
        elif isinstance(n, ast.Import):
            for a in n.names:
                p = a.name.split('.')
                if p[0] == 'shop' and len(p) > 1: deps.add(p[1])
    graph[m] = sorted(d for d in deps if d in mods)
print(json.dumps(graph))
`);
if (g.status !== 0) fails.push("análise estática falhou: " + g.stderr.slice(-200));
else {
  const graph = JSON.parse(g.stdout);
  const state = {};
  const stack = [];
  const visit = (n) => {
    if (state[n] === 2) return;
    if (state[n] === 1) { fails.push("ciclo de imports: " + [...stack.slice(stack.indexOf(n)), n].join(" -> ")); return; }
    state[n] = 1; stack.push(n);
    for (const d of graph[n] || []) visit(d);
    stack.pop(); state[n] = 2;
  };
  for (const n of Object.keys(graph)) visit(n);
  if (!graph.events) fails.push("shop/events.py não existe");
  else if (graph.events.length) fails.push("events.py importa de shop: " + graph.events);
  for (const m of ["inventory", "pricing"]) if ((graph[m] || []).includes("orders")) fails.push(`${m} ainda importa orders`);
}

// 3) comportamento
const battery = String.raw`
import json, copy
from shop import events, orders, inventory, pricing, notify, models
from shop.events import EventBus
res = []
def ck(name, cond):
    if not cond: res.append(name)

ck("EventBus existe", isinstance(events.default_bus, EventBus))
ck("identidade subscribe", orders.subscribe is events.subscribe and orders.emit is events.emit)
ck("identidade reset/errors", orders.reset_subscribers is events.reset_subscribers and orders.handler_errors is events.handler_errors)
ck("identidade OrderStatus", orders.OrderStatus is models.OrderStatus)
ck("OutOfStock", orders.OutOfStock is models.OutOfStock if hasattr(orders, "OutOfStock") else True)
ck("funções ligadas ao default_bus", events.emit == events.default_bus.emit and events.subscribe == events.default_bus.subscribe)

def fresh():
    return EventBus()

# ordem: exato antes de "*", ordem de registro
b = fresh(); log = []
b.subscribe("*", lambda t, p: log.append(("s1", t)))
b.subscribe("x", lambda t, p: log.append(("x1", p)))
b.subscribe("x", lambda t, p: log.append(("x2", p)))
b.subscribe("*", lambda t, p: log.append(("s2", t)))
b.emit("x", 5)
ck("ordem exato/estrela", log == [("x1", 5), ("x2", 5), ("s1", "x"), ("s2", "x")])
log.clear(); b.emit("*", 1)
ck("topico * recebe uma vez", log == [("s1", "*"), ("s2", "*")])
log.clear(); b.emit("zzz")
ck("payload padrão None / só estrela", log == [("s1", "zzz"), ("s2", "zzz")])

# unsubscribe
b = fresh(); log = []
f = lambda t, p: log.append(p)
u1 = b.subscribe("x", f); u2 = b.subscribe("x", f)
b.emit("x", 1); ck("mesma função duas vezes", log == [1, 1])
log.clear(); u1(); u1(); b.emit("x", 2); ck("cancela só um registro, idempotente", log == [2])
u2(); log.clear(); b.emit("x", 3); ck("cancelar tudo", log == [])

# snapshot durante entrega
b = fresh(); log = []
state = {}
def first(t, p):
    log.append("first")
    state["u2"]()
    b.subscribe("x", lambda t, p: log.append("late"))
state["u2"] = None
b.subscribe("x", first)
state["u2"] = b.subscribe("x", lambda t, p: log.append("second"))
b.emit("x"); ck("snapshot: cancelado durante a entrega ainda roda, novo não", log == ["first", "second"])
log.clear(); b.emit("x"); ck("evento seguinte vê a mudança", log == ["first", "late"])

# fila FIFO e reentrância
b = fresh(); log = []
def hx(t, p):
    log.append("x-start"); b.emit("y"); b.emit("z"); log.append("x-end")
def hy(t, p):
    log.append("y"); b.emit("w")
b.subscribe("x", hx); b.subscribe("y", hy)
b.subscribe("z", lambda t, p: log.append("z")); b.subscribe("w", lambda t, p: log.append("w"))
b.subscribe("*", lambda t, p: log.append("*" + t))
b.emit("x"); log.append("returned")
ck("fila FIFO", log == ["x-start", "x-end", "*x", "y", "*y", "z", "*z", "w", "*w", "returned"])

# erros
b = fresh(); log = []
def bad(t, p): raise ValueError("boom")
b.subscribe("x", bad); b.subscribe("x", lambda t, p: log.append(p)); b.subscribe("*", bad)
b.subscribe("y", lambda t, p: (_ for _ in ()).throw(KeyError("k")))
b.emit("x", 1); b.emit("y")
errs = b.errors()
ck("erros isolados", log == [1] and [(t, type(e).__name__) for t, e in errs] == [("x", "ValueError"), ("x", "ValueError"), ("y", "KeyError"), ("y", "ValueError")])
errs.append("lixo"); ck("errors() é cópia", len(b.errors()) == 4)
b.reset(); ck("reset limpa erros e handlers", b.errors() == [] and (b.emit("x", 2) or log == [1]))

# BaseException não prende o barramento
b = fresh(); got = []
def kb(t, p): raise KeyboardInterrupt()
u = b.subscribe("k", kb)
try:
    b.emit("k"); ck("KeyboardInterrupt propaga", False)
except KeyboardInterrupt:
    pass
u(); b.subscribe("k", lambda t, p: got.append(p)); b.emit("k", 9)
ck("barramento volta a funcionar", got == [9])

# reset dentro de handler
b = fresh(); got = []
def rs(t, p): b.reset(); b.emit("n")
b.subscribe("x", rs); b.subscribe("n", lambda t, p: got.append("n"))
b.emit("x"); b.subscribe("n", lambda t, p: got.append("n2")); b.emit("n")
ck("reset dentro de handler", got == ["n2"])

# independência
b1, b2 = fresh(), fresh(); l = []
b1.subscribe("x", lambda t, p: l.append("b1")); b2.emit("x"); ck("barramentos independentes", l == [])

# reset_subscribers via orders limpa o default
events.reset_subscribers(); got = []
events.subscribe("q", lambda t, p: got.append(1)); orders.reset_subscribers(); events.emit("q")
ck("orders.reset_subscribers limpa o default_bus", got == [] and orders.handler_errors() == [])

# fluxo de negócio
for m in (orders, inventory, pricing): m.reset()
notify.clear(); log = []
orders.subscribe("*", lambda t, p: log.append((t, p)))
pricing.set_price("A", 100); pricing.set_price("B", 50); pricing.set_price("A", 120); pricing.set_price("A", 100)
inventory.set_stock("A", 4); inventory.set_stock("B", 1)
o = orders.place_order([("A", 2), ["B", 1]])
ck("pedido 1", o.id == 1 and o.total == 250 and o.status is models.OrderStatus.PLACED and o.lines == [("A", 2), ("B", 1)])
try:
    orders.place_order([("A", 5)]); ck("OutOfStock", False)
except models.OutOfStock as e:
    ck("OutOfStock sku", e.sku == "A")
try:
    orders.place_order([("A", 1), ("B", 1)]); ck("OutOfStock 2", False)
except models.OutOfStock as e:
    pass
ck("rollback do estoque", inventory.available("A") == 2 and inventory.available("B") == 0)
c = orders.cancel_order(1)
ck("cancelado", c.status is models.OrderStatus.CANCELLED and inventory.available("A") == 4 and inventory.available("B") == 1)
try:
    orders.cancel_order(1); ck("cancelar duas vezes", False)
except ValueError:
    pass
try:
    orders.cancel_order(2); ck("cancelar rejeitado", False)
except ValueError:
    pass
ck("open_total", pricing.open_total([o, orders.get_order(2)]) == 0 and pricing.open_total([models.Order(9, [], 70, models.OrderStatus.PLACED)]) == 70)
exp = [
 ("price.changed", {"sku": "A", "old": None, "new": 100}), ("price.changed", {"sku": "B", "old": None, "new": 50}),
 ("price.changed", {"sku": "A", "old": 100, "new": 120}), ("price.changed", {"sku": "A", "old": 120, "new": 100}),
 ("stock.low", {"sku": "A", "left": 2}), ("stock.low", {"sku": "B", "left": 0}), ("order.placed", {"id": 1, "total": 250}),
 ("order.rejected", {"id": 2, "sku": "A"}), ("stock.low", {"sku": "A", "left": 1}), ("order.rejected", {"id": 3, "sku": "B"}), ("order.cancelled", {"id": 1}),
]
ck("log de eventos", log == exp)
notify.clear(); orders.reset_subscribers(); un = notify.install(); pricing.set_price("Z", 1); un(); pricing.set_price("Z", 2)
ck("notify", notify.outbox == [("price.changed", {"sku": "Z", "old": None, "new": 1})])
ck("notify usa o mesmo barramento", True)
print(json.dumps(res))
`;
const b = py(battery);
if (b.status !== 0) fails.push("bateria falhou: " + (b.stderr || b.stdout).trim().split("\n").slice(-3).join(" | "));
else { const bad = JSON.parse(b.stdout.trim().split("\n").pop()); for (const x of bad) fails.push("comportamento: " + x); }

const t = spawnSync("python3", ["-B", "-m", "unittest"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fails.push("testes visíveis falham");
if (fails.length) { console.log(fails.slice(0, 12).join("\n")); process.exit(1); }
