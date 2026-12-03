import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
const vis = spawnSync("python3", ["-m", "unittest"], { encoding: "utf8", timeout: 20000 });
if (vis.status !== 0) fail("testes visíveis falham: " + (vis.stderr || "").split("\n").slice(-4).join(" "));
const PY = String.raw`
import sys, os, random, calendar
sys.path.insert(0, os.getcwd())
from datetime import date, timedelta
from fractions import Fraction
errs = []
def bad(m):
    if len(errs) < 8: errs.append(m)

from billing.calendar_utils import add_months
from billing.schedule import period_start, periods_until
from billing.money import round_div, apply_bps
from billing.proration import unused_days, credit_cents
from billing.invoice import build_invoice

def o_add(d, n):
    idx = d.year * 12 + (d.month - 1) + n
    y, m = divmod(idx, 12); m += 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))
def o_round(num, den):
    q = Fraction(abs(num), den)
    r = int(q)
    if q - r >= Fraction(1, 2): r += 1
    return -r if num < 0 else r
def o_unused(s, e, c):
    if c < s or c >= e: return 0
    return (e - c - timedelta(days=1)).days
def o_credit(p, s, e, c):
    u = o_unused(s, e, c); t = (e - s).days
    return o_round(p * u, t) if u > 0 and t > 0 else 0
def o_invoice(sub, as_of, bps):
    lines = []; k = 0
    while True:
        s = o_add(sub["anchor"], k * sub["interval_months"])
        if s > as_of: break
        e = o_add(sub["anchor"], (k + 1) * sub["interval_months"])
        c = sub.get("canceled_on")
        if c is not None and s > c: break
        lines.append({"kind": "charge", "period_start": s, "period_end": e, "cents": sub["price_cents"]})
        if c is not None and c <= as_of and s <= c < e:
            cr = o_credit(sub["price_cents"], s, e, c)
            if cr > 0: lines.append({"kind": "credit", "period_start": s, "period_end": e, "cents": -cr})
        k += 1
    sub_t = sum(l["cents"] for l in lines)
    tax = o_round(sub_t * bps, 10000)
    return {"lines": lines, "subtotal": sub_t, "tax": tax, "total": sub_t + tax}

R = random.Random(4242)
def rdate(lo=2019, hi=2031):
    y = R.randint(lo, hi); m = R.randint(1, 12)
    return date(y, m, R.randint(1, calendar.monthrange(y, m)[1]))

# add_months
for d in [date(2024,1,31), date(2024,2,29), date(2023,1,30), date(2024,11,30), date(2024,10,31), date(2024,12,31), date(2020,2,29), date(2023,12,1)]:
    for n in list(range(0, 40)) + [48, 120]:
        if add_months(d, n) != o_add(d, n): bad(f"add_months({d}, {n}) = {add_months(d, n)}, esperado {o_add(d, n)}")
for _ in range(1500):
    d = rdate(); n = R.randint(0, 150)
    if add_months(d, n) != o_add(d, n): bad(f"add_months({d}, {n}) = {add_months(d, n)}")

# ancora, sem deriva
for anchor in [date(2024,1,31), date(2024,1,29), date(2024,1,30), date(2023,12,31), date(2024,2,29), date(2020,2,29), date(2024,8,31)]:
    for iv in (1, 3, 6, 12):
        for k in range(0, 50):
            if period_start(anchor, iv, k) != o_add(anchor, iv * k): bad(f"period_start({anchor},{iv},{k}) = {period_start(anchor, iv, k)}, esperado {o_add(anchor, iv*k)}")
        as_of = o_add(anchor, iv * 30) + timedelta(days=R.randint(0, 20))
        got = periods_until(anchor, iv, as_of)
        exp = []; k = 0
        while o_add(anchor, iv * k) <= as_of:
            exp.append((o_add(anchor, iv * k), o_add(anchor, iv * (k + 1)))); k += 1
        if got != exp: bad(f"periods_until({anchor},{iv},{as_of}) divergiu (len {len(got)} vs {len(exp)})")
        for i in range(len(got) - 1):
            if got[i][1] != got[i+1][0]: bad(f"períodos não contíguos em {anchor} iv={iv}")
if periods_until(date(2024,5,1), 1, date(2024,4,30)) != []: bad("as_of antes da âncora deveria dar lista vazia")

# dinheiro
for num in list(range(-60, 61)):
    for den in (1, 2, 3, 4, 5, 7, 10, 30, 31, 365, 10000):
        if round_div(num, den) != o_round(num, den): bad(f"round_div({num},{den}) = {round_div(num, den)}, esperado {o_round(num, den)}")
for _ in range(2000):
    num = R.randint(-10**12, 10**12); den = R.choice([2, 4, 28, 29, 30, 31, 365, 366, 10000, 99991])
    if round_div(num, den) != o_round(num, den): bad(f"round_div({num},{den}) grande")
for a in (-100000, -12345, -1, 0, 1, 5, 50, 4999, 5000, 5001, 123456789, 10**15 + 1):
    for b in (0, 1, 5, 50, 500, 1000, 1850, 10000):
        if apply_bps(a, b) != o_round(a * b, 10000): bad(f"apply_bps({a},{b}) = {apply_bps(a, b)}, esperado {o_round(a*b, 10000)}")
if round_div(10**17 + 1, 2) != o_round(10**17 + 1, 2): bad("round_div perde precisão com inteiros grandes (float?)")

# proracao
for _ in range(3000):
    s = rdate(); iv = R.choice([1, 3, 6, 12]); e = o_add(s, iv)
    c = s + timedelta(days=R.randint(-3, (e - s).days + 3)); p = R.randint(0, 200000)
    if unused_days(s, e, c) != o_unused(s, e, c): bad(f"unused_days({s},{e},{c}) = {unused_days(s,e,c)}, esperado {o_unused(s,e,c)}")
    if credit_cents(p, s, e, c) != o_credit(p, s, e, c): bad(f"credit_cents({p},{s},{e},{c}) = {credit_cents(p,s,e,c)}, esperado {o_credit(p,s,e,c)}")
if credit_cents(3000, date(2024,4,1), date(2024,5,1), date(2024,4,10)) != 2000 - 0 and False: pass
if credit_cents(3000, date(2024,4,1), date(2024,5,1), date(2024,4,10)) != 2000: bad("credit 3000, abr/2024, cancela dia 10: esperado 2000")
if credit_cents(3000, date(2024,4,1), date(2024,5,1), date(2024,4,30)) != 0: bad("cancelar no último dia: crédito 0")
if credit_cents(3000, date(2024,4,1), date(2024,5,1), date(2024,4,1)) != 2900: bad("cancelar no primeiro dia: 29 dias não usados")

# faturas
def norm(inv):
    return inv
for i in range(1500):
    iv = R.choice([1, 1, 3, 6, 12])
    anchor = rdate(2020, 2025)
    horizon = o_add(anchor, iv * R.randint(0, 14)) + timedelta(days=R.randint(0, 40))
    canceled = None
    if R.random() < 0.65:
        canceled = anchor + timedelta(days=R.randint(-5, 500))
    sub = {"price_cents": R.choice([0, 1, 99, 1999, 2999, 4990, 12345, 99999]), "interval_months": iv, "anchor": anchor, "canceled_on": canceled}
    bps = R.choice([0, 1, 50, 125, 1000, 1850, 2500])
    got = build_invoice(dict(sub), horizon, bps); exp = o_invoice(sub, horizon, bps)
    if got != exp:
        for key in ("lines", "subtotal", "tax", "total"):
            if got.get(key) != exp[key]:
                bad(f"fatura {sub} as_of={horizon} bps={bps}: {key} = {str(got.get(key))[:200]}, esperado {str(exp[key])[:200]}"); break
# crédito sem cobrança futura, cancelamento agendado
sub = {"price_cents": 3000, "interval_months": 1, "anchor": date(2024,4,1), "canceled_on": date(2024,4,10)}
inv = build_invoice(sub, date(2024,4,5), 0)
if [l["kind"] for l in inv["lines"]] != ["charge"]: bad("cancelamento futuro não gera crédito ainda")
inv = build_invoice(sub, date(2024,6,1), 0)
if [l["kind"] for l in inv["lines"]] != ["charge", "credit"] or inv["subtotal"] != 1000: bad("cancelado: cobra só o período do cancelamento e credita o resto")
sub["canceled_on"] = date(2024,4,30)
if [l["kind"] for l in build_invoice(sub, date(2024,6,1), 0)["lines"]] != ["charge"]: bad("sem linha de crédito zerada")
# fatura só com crédito não existe, mas total negativo de imposto: arredondamento simétrico
inv = build_invoice({"price_cents": 1, "interval_months": 1, "anchor": date(2024,1,1), "canceled_on": None}, date(2024,1,1), 5000)
if inv["tax"] != 1: bad(f"1 centavo a 50% deve dar imposto 1 (0,5 arredonda para longe de zero), veio {inv['tax']}")
print("\n".join(errs))
sys.exit(1 if errs else 0)
`;
const dir = mkdtempSync(join(tmpdir(), "hh02-"));
const f = join(dir, "check.py");
writeFileSync(f, PY);
const r = spawnSync("python3", [f], { encoding: "utf8", timeout: 60000, cwd: process.cwd() });
if (r.status !== 0) fail(((r.stdout || "") + (r.stderr || "")).split("\n").slice(0, 10).join("\n").slice(0, 1800));
