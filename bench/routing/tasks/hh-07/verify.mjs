import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
const t = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-t", "."], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fail("testes visíveis falham: " + (t.stderr || "").slice(-200));
const py = String.raw`
import copy, sys, unittest
from decimal import Decimal as D
from pricing import price_cart, use_tenant, set_price, reset_catalog, memoize, price_for, current_tenant

def setup():
    reset_catalog()
    set_price("acme", "A", "10.00", tiers=[(5, "9.00"), (10, "8.00")])
    set_price("acme", "B", "4.50")
    set_price("globex", "A", "20.00", tiers=[(5, "18.00")])
    set_price("globex", "B", "1.25")

CART = [{"sku": "A", "qty": 3}, {"sku": "B", "qty": -1}, {"sku": "A", "qty": -2}, {"sku": "B", "qty": 12}]

class T(unittest.TestCase):
    def setUp(self): setup()

    def quote(self, tenant, items=CART, codes=None):
        with use_tenant(tenant):
            return price_cart(copy.deepcopy(items), codes)

    def test_negative_qty_distinct(self):
        q = self.quote("acme")
        self.assertEqual([l["gross"] for l in q["lines"]], [D("30.00"), D("-4.50"), D("-20.00"), D("54.00")])
        self.assertEqual(q["subtotal"], D("59.50"))

    def test_tenants_isolated_both_orders(self):
        a1 = self.quote("acme"); g1 = self.quote("globex"); a2 = self.quote("acme"); g2 = self.quote("globex")
        self.assertEqual(a1, a2); self.assertEqual(g1, g2)
        self.assertNotEqual(a1["subtotal"], g1["subtotal"])
        self.assertEqual(g1["lines"][0]["unit"], D("20.00"))
        self.assertEqual(g1["lines"][1]["gross"], D("-1.25"))

    def test_idempotent_with_promos(self):
        a = self.quote("acme", codes=["VIP10", "FLAT5", "VIP10", "NOPE"])
        b = self.quote("acme", codes=["VIP10", "FLAT5", "VIP10", "NOPE"])
        c = self.quote("acme")
        self.assertEqual(a, b)
        self.assertEqual(a["applied"], ["VIP10", "FLAT5"])
        self.assertEqual(c["applied"], [])
        self.assertEqual(c["discount"], D("0.00"))
        self.assertEqual(a["lines"][0]["discount"], D("3.00"))
        self.assertEqual(a["lines"][1]["discount"], D("0.00"))   # devolução não ganha VIP10
        self.assertEqual(a["discount"], D("3.00") + D("5.40") + D("5.00"))

    def test_bulk_and_order_independent_codes(self):
        a = self.quote("acme", codes=["BULK5", "VIP10"]); b = self.quote("acme", codes=["VIP10", "BULK5"])
        self.assertEqual(a["total"], b["total"])
        self.assertEqual(a["lines"][3]["discount"], D("5.40") + D("2.70"))

    def test_mutating_result_is_safe(self):
        q = self.quote("acme", codes=["VIP10"])
        q["applied"].append("FLAT5"); q["lines"][0]["extra"] = 1; q["lines"].append({"sku": "ghost"}); q["total"] = D("0")
        q2 = self.quote("acme", codes=["VIP10"]); q3 = self.quote("acme")
        self.assertEqual(q2["applied"], ["VIP10"]); self.assertNotIn("extra", q2["lines"][0]); self.assertEqual(len(q2["lines"]), 4)
        self.assertEqual(q3["applied"], [])
        with use_tenant("acme"):
            info = price_for("A", 3); info["unit"] = D("0"); info["extra"] = True
            again = price_for("A", 3)
        self.assertEqual(again["unit"], D("10.00")); self.assertNotIn("extra", again)

    def test_promo_codes_arg_not_mutated(self):
        codes = ["VIP10", "VIP10"]
        with use_tenant("acme"): price_cart([{"sku": "A", "qty": 1}], codes)
        self.assertEqual(codes, ["VIP10", "VIP10"])

    def test_set_price_invalidates(self):
        a = self.quote("acme")
        set_price("acme", "B", "9.00")
        b = self.quote("acme")
        self.assertNotEqual(a["subtotal"], b["subtotal"])
        self.assertEqual(b["lines"][1]["gross"], D("-9.00"))

    def test_missing_price_not_cached_as_value(self):
        with use_tenant("acme"):
            with self.assertRaises(KeyError): price_cart([{"sku": "Z", "qty": 1}])
            set_price("acme", "Z", "1.00")
            self.assertEqual(price_cart([{"sku": "Z", "qty": 1}])["subtotal"], D("1.00"))

class M(unittest.TestCase):
    def test_key_semantics(self):
        calls = []
        @memoize()
        def f(a, b=0):
            calls.append((a, b)); return {"v": a + b}
        f(1, b=2); f(1, **{"b": 2}); self.assertEqual(len(calls), 1)
        f(-1); f(-2); f(-1); self.assertEqual(calls[1:], [(-1, 0), (-2, 0)])
        self.assertEqual(f(-2), {"v": -2})
        self.assertEqual(f.cache_info()["size"], 3)

    def test_kwarg_order(self):
        calls = []
        @memoize()
        def g(**kw): calls.append(kw); return len(kw)
        g(a=1, b=2); g(b=2, a=1); self.assertEqual(len(calls), 1)

    def test_unhashable_by_value(self):
        calls = []
        @memoize()
        def h(xs, opts=None): calls.append(1); return sum(xs)
        self.assertEqual(h([1, 2, 3], opts={"a": [1]}), 6)
        self.assertEqual(h([1, 2, 3], opts={"a": [1]}), 6)
        self.assertEqual(len(calls), 1)
        h([1, 2], opts={"a": [1]}); h([1, 2, 3], opts={"a": [2]}); self.assertEqual(len(calls), 3)
        h({1, 2}); h({2, 1}); self.assertEqual(len(calls), 4)
        h([1, 2]); h((1, 2)); self.assertEqual(len(calls), 6)  # list e tuple não são iguais

    def test_none_cached_and_ttl(self):
        now = [0.0]; calls = []
        @memoize(ttl=10, clock=lambda: now[0])
        def n(x): calls.append(x); return None
        n(1); n(1); self.assertEqual(len(calls), 1)
        now[0] = 9.99; n(1); self.assertEqual(len(calls), 1)
        now[0] = 10.0; n(1); self.assertEqual(len(calls), 2)
        info = n.cache_info(); self.assertEqual(info["size"], 1)
        n.cache_clear(); self.assertEqual(n.cache_info(), {"hits": 0, "misses": 0, "size": 0})

    def test_tenant_in_key(self):
        calls = []
        @memoize()
        def who(): calls.append(current_tenant()); return current_tenant()
        with use_tenant("a"): x = who(); x2 = who()
        with use_tenant("b"): y = who()
        self.assertEqual((x, x2, y), ("a", "a", "b")); self.assertEqual(calls, ["a", "b"])

    def test_result_not_aliased(self):
        @memoize()
        def mk(n): return {"items": [n]}
        r = mk(1); r["items"].append(99)
        r2 = mk(1); self.assertEqual(r2, {"items": [1]})
        r2["items"].append(5); self.assertEqual(mk(1), {"items": [1]})

unittest.main(argv=["x"], verbosity=0)
`;
const d = mkdtempSync(join(tmpdir(), "h7-"));
writeFileSync(join(d, "hidden.py"), py);
const r = spawnSync("python3", [join(d, "hidden.py")], { encoding: "utf8", timeout: 20000, env: { ...process.env, PYTHONPATH: process.cwd() } });
if (r.status !== 0) fail(((r.stderr || "") + (r.stdout || "")).split("\n").filter((l) => /^(FAIL|ERROR|AssertionError|\w*Error)/.test(l)).slice(0, 8).join(" | ") || "falhou");
