import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
const py = String.raw`
import os, sys, threading, unittest
sys.path.insert(0, os.getcwd())
from shop.app import build_app
from shop.clock import ManualClock
from shop.http import Request
from shop.payments import GatewayTimeout
from shop.errors import ApiError

class GW:
    def __init__(self):
        self.calls = 0; self.hook = None; self.mode = "ok"
    def charge(self, order_id, amount, token):
        self.calls += 1
        if self.hook: self.hook()
        if self.mode == "timeout": raise GatewayTimeout()
        if self.mode == "boom": raise RuntimeError("boom")
        if token == "tok_decline": raise ApiError(402, "payment_declined", "no")
        return "ch_%s_%d" % (order_id, self.calls)

def mk(stock=None):
    gw = GW(); clock = ManualClock()
    app = build_app(clock=clock, gateway=gw, stock=stock or {"pen": {"qty": 5, "price_cents": 150}, "ink": {"qty": 1, "price_cents": 900}})
    return app, gw, clock
def post(app, path, body, key=None, account="a1", hname="Idempotency-Key"):
    return app.handle(Request("POST", path, {hname: key} if key is not None else {}, body, account))
ORDER = {"items": [{"sku": "pen", "qty": 2}]}
def ev(app, t=None): return [e for e in app.store.events if t is None or e["type"] == t]

class T(unittest.TestCase):
    def test_no_header_unchanged(self):
        app, gw, _ = mk()
        a, b = post(app, "/orders", ORDER), post(app, "/orders", ORDER)
        self.assertEqual((a.status, b.status), (201, 201)); self.assertNotEqual(a.body["id"], b.body["id"])
        self.assertNotIn("Idempotent-Replay", b.headers)
        self.assertEqual(app.store.stock["pen"]["qty"], 1)

    def test_replay_create(self):
        app, gw, _ = mk()
        a = post(app, "/orders", ORDER, "k-1")
        self.assertEqual(a.status, 201); self.assertNotIn("Idempotent-Replay", a.headers)
        b = post(app, "/orders", {"items": [{"qty": 2, "sku": "pen"}]}, "k-1", hname="idempotency-key")
        self.assertEqual((b.status, b.body), (201, a.body)); self.assertEqual(b.headers.get("Idempotent-Replay"), "true")
        self.assertEqual(len(app.store.orders), 1); self.assertEqual(app.store.stock["pen"]["qty"], 3); self.assertEqual(len(ev(app)), 1)

    def test_list_order_matters(self):
        app, gw, _ = mk({"pen": {"qty": 9, "price_cents": 1}, "ink": {"qty": 9, "price_cents": 2}})
        a = post(app, "/orders", {"items": [{"sku": "pen", "qty": 1}, {"sku": "ink", "qty": 1}]}, "k")
        b = post(app, "/orders", {"items": [{"sku": "ink", "qty": 1}, {"sku": "pen", "qty": 1}]}, "k")
        self.assertEqual((a.status, b.status, b.body["error"]), (201, 422, "idempotency_key_reuse"))

    def test_reuse_and_scope(self):
        app, gw, _ = mk()
        a = post(app, "/orders", ORDER, "k")
        r = post(app, "/orders", {"items": [{"sku": "pen", "qty": 1}]}, "k")
        self.assertEqual((r.status, r.body["error"]), (422, "idempotency_key_reuse"))
        r2 = post(app, "/orders/%s/pay" % a.body["id"], {"token": "t"}, "k")
        self.assertEqual(r2.status, 422); self.assertEqual(gw.calls, 0)
        c = post(app, "/orders", ORDER, "k", account="a2")
        self.assertEqual(c.status, 201); self.assertNotEqual(c.body["id"], a.body["id"]); self.assertNotIn("Idempotent-Replay", c.headers)
        self.assertEqual(post(app, "/orders", ORDER, "k").headers.get("Idempotent-Replay"), "true")

    def test_invalid_keys(self):
        app, gw, _ = mk()
        for k in ["", "a b", "é", "x" * 256, "tab\t", "a\x7f", 5]:
            r = post(app, "/orders", ORDER, k)
            self.assertEqual((r.status, r.body["error"]), (400, "invalid_idempotency_key"), repr(k))
        self.assertEqual(len(app.store.orders), 0)
        for k in ["x" * 255, "!", "~", "a/b+c=="]:
            self.assertEqual(post(app, "/orders", {"items": [{"sku": "pen", "qty": 0 + 1}]}, k).status, 201, repr(k))
        r = post(app, "/orders", ORDER, "")  # não armazenado: chave válida depois funciona normalmente
        self.assertEqual(r.status, 400)

    def test_get_and_unknown_route_ignore_header(self):
        app, gw, _ = mk()
        o = post(app, "/orders", ORDER)
        g = app.handle(Request("GET", "/orders/" + o.body["id"], {"Idempotency-Key": "bad key!"}, None, "a1"))
        self.assertEqual(g.status, 200); self.assertNotIn("Idempotent-Replay", g.headers)
        n = post(app, "/nope", {}, "kk"); self.assertEqual((n.status, n.body["error"]), (404, "not_found"))
        r = post(app, "/orders", ORDER, "kk"); self.assertEqual(r.status, 201); self.assertNotIn("Idempotent-Replay", r.headers)

    def test_4xx_is_stored(self):
        app, gw, _ = mk()
        r1 = post(app, "/orders", {"items": [{"sku": "ink", "qty": 2}]}, "oos")
        self.assertEqual((r1.status, r1.body["error"]), (409, "out_of_stock"))
        app.store.stock["ink"]["qty"] = 100
        r2 = post(app, "/orders", {"items": [{"sku": "ink", "qty": 2}]}, "oos")
        self.assertEqual((r2.status, r2.body, r2.headers.get("Idempotent-Replay")), (409, r1.body, "true"))
        self.assertEqual(len(app.store.orders), 0)
        bad = post(app, "/orders", {"items": []}, "bad"); self.assertEqual(bad.status, 400)
        self.assertEqual(post(app, "/orders", {"items": []}, "bad").headers.get("Idempotent-Replay"), "true")

    def test_pay_replay_single_charge(self):
        app, gw, _ = mk()
        o = post(app, "/orders", ORDER, "c1").body["id"]
        p1 = post(app, "/orders/%s/pay" % o, {"token": "tok"}, "p1")
        p2 = post(app, "/orders/%s/pay" % o, {"token": "tok"}, "p1")
        self.assertEqual((p1.status, p2.status, p2.body), (200, 200, p1.body)); self.assertEqual(gw.calls, 1); self.assertEqual(len(ev(app, "order.paid")), 1)
        self.assertEqual(post(app, "/orders/%s/pay" % o, {"token": "other"}, "p1").status, 422)
        p3 = post(app, "/orders/%s/pay" % o, {"token": "tok"}, "p2")
        self.assertEqual((p3.status, p3.body["error"]), (409, "order_not_payable")); self.assertEqual(gw.calls, 1)
        d = post(app, "/orders", ORDER, "c2").body["id"]
        dec = post(app, "/orders/%s/pay" % d, {"token": "tok_decline"}, "d1")
        self.assertEqual(dec.status, 402)
        self.assertEqual(post(app, "/orders/%s/pay" % d, {"token": "tok_decline"}, "d1").headers.get("Idempotent-Replay"), "true")
        self.assertEqual(gw.calls, 2)

    def test_5xx_releases_and_rolls_back(self):
        app, gw, _ = mk()
        o = post(app, "/orders", ORDER, "c").body["id"]
        gw.mode = "timeout"
        r = post(app, "/orders/%s/pay" % o, {"token": "tok"}, "pk")
        self.assertEqual((r.status, r.body["error"]), (502, "gateway_timeout"))
        self.assertEqual(app.store.orders[o]["status"], "pending"); self.assertEqual(len(ev(app, "order.paid")), 0)
        gw.mode = "boom"
        r = post(app, "/orders/%s/pay" % o, {"token": "tok"}, "pk")
        self.assertEqual((r.status, r.body["error"]), (500, "internal"))
        gw.mode = "ok"
        r = post(app, "/orders/%s/pay" % o, {"token": "tok"}, "pk")
        self.assertEqual(r.status, 200); self.assertNotIn("Idempotent-Replay", r.headers); self.assertEqual(len(app.store.charges), 1)
        # a chave liberada pode até ser reusada com outro corpo depois de 5xx
        o2 = post(app, "/orders", ORDER).body["id"]
        gw.mode = "timeout"; self.assertEqual(post(app, "/orders/%s/pay" % o2, {"token": "a"}, "zz").status, 502)
        gw.mode = "ok"; self.assertEqual(post(app, "/orders/%s/pay" % o2, {"token": "b"}, "zz").status, 200)

    def test_expiry(self):
        app, gw, clock = mk()
        a = post(app, "/orders", ORDER, "e")
        clock.advance(86399.5)
        b = post(app, "/orders", ORDER, "e"); self.assertEqual(b.headers.get("Idempotent-Replay"), "true"); self.assertEqual(b.body, a.body)
        clock.advance(0.5)  # completou há exatamente 86400 s
        c = post(app, "/orders", ORDER, "e"); self.assertEqual(c.status, 201); self.assertNotIn("Idempotent-Replay", c.headers); self.assertNotEqual(c.body["id"], a.body["id"])
        d = post(app, "/orders", ORDER, "e"); self.assertEqual((d.body, d.headers.get("Idempotent-Replay")), (c.body, "true"))
        clock.advance(86400)
        e = post(app, "/orders", {"items": [{"sku": "pen", "qty": 1}]}, "e"); self.assertEqual(e.status, 201)  # corpo diferente depois de expirar

    def test_expiry_counts_from_completion(self):
        app, gw, clock = mk()
        o = post(app, "/orders", ORDER).body["id"]
        gw.hook = lambda: clock.advance(1000)
        p = post(app, "/orders/%s/pay" % o, {"token": "t"}, "slow")
        gw.hook = None
        clock.advance(86400 - 500)
        self.assertEqual(post(app, "/orders/%s/pay" % o, {"token": "t"}, "slow").headers.get("Idempotent-Replay"), "true")

    def test_replay_copies(self):
        app, gw, _ = mk()
        a = post(app, "/orders", ORDER, "m")
        a.body["items"].append("lixo"); a.body["status"] = "x"; a.headers["X"] = "y"
        b = post(app, "/orders", ORDER, "m")
        self.assertEqual(b.body["status"], "pending"); self.assertEqual(len(b.body["items"]), 1); self.assertNotIn("X", b.headers)
        b.body["items"].clear(); b.headers["Q"] = "1"
        c = post(app, "/orders", ORDER, "m")
        self.assertEqual(len(c.body["items"]), 1); self.assertNotIn("Q", c.headers)

    def test_reentrant_in_flight(self):
        app, gw, _ = mk()
        o = post(app, "/orders", ORDER).body["id"]
        seen = {}
        def hook():
            seen["same"] = post(app, "/orders/%s/pay" % o, {"token": "t"}, "rk")
            seen["diff"] = post(app, "/orders/%s/pay" % o, {"token": "other"}, "rk")
            seen["otheracct"] = post(app, "/orders", ORDER, "rk", account="a2")
        gw.hook = hook
        r = post(app, "/orders/%s/pay" % o, {"token": "t"}, "rk")
        gw.hook = None
        self.assertEqual(r.status, 200); self.assertEqual(gw.calls, 1)
        s = seen["same"]; self.assertEqual((s.status, s.body["error"], s.headers.get("Retry-After")), (409, "request_in_progress", "1"))
        self.assertEqual((seen["diff"].status, seen["diff"].body["error"]), (422, "idempotency_key_reuse"))
        self.assertEqual(seen["otheracct"].status, 201)
        self.assertEqual(post(app, "/orders/%s/pay" % o, {"token": "t"}, "rk").headers.get("Idempotent-Replay"), "true")
        self.assertEqual(len(ev(app, "order.paid")), 1)

    def test_in_flight_failure_then_busy_cleared(self):
        app, gw, _ = mk()
        o = post(app, "/orders", ORDER).body["id"]
        gw.mode = "timeout"; got = {}
        gw.hook = lambda: got.setdefault("busy", post(app, "/orders/%s/pay" % o, {"token": "t"}, "q"))
        r = post(app, "/orders/%s/pay" % o, {"token": "t"}, "q")
        self.assertEqual((r.status, got["busy"].status), (502, 409))
        gw.hook = None; gw.mode = "ok"
        self.assertEqual(post(app, "/orders/%s/pay" % o, {"token": "t"}, "q").status, 200)

    def test_threads_same_key(self):
        app, gw, _ = mk()
        o = post(app, "/orders", ORDER).body["id"]
        entered, release = threading.Event(), threading.Event()
        def hook():
            entered.set(); release.wait(5)
        gw.hook = hook
        results = []; lock = threading.Lock()
        def run():
            r = post(app, "/orders/%s/pay" % o, {"token": "t"}, "race")
            with lock: results.append(r.status)
        ts = [threading.Thread(target=run) for _ in range(6)]
        for t in ts: t.start()
        self.assertTrue(entered.wait(5))
        import time; time.sleep(0.3)
        with lock: early = sorted(results)
        self.assertEqual(early, [409] * 5, "duplicados devem responder 409 sem bloquear: %r" % early)
        release.set()
        for t in ts: t.join(5)
        self.assertEqual(sorted(results), [200] + [409] * 5); self.assertEqual(gw.calls, 1)

unittest.main(argv=["x"], verbosity=0)
`;
const t = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-t", "."], { encoding: "utf8", timeout: 30000 });
if (t.status !== 0) fail("testes visíveis falham");
const r = spawnSync("python3", ["-c", py], { encoding: "utf8", timeout: 40000 });
if (r.status !== 0) fail("verificador: " + ((r.stderr || "") + (r.stdout || "")).split("\n").filter((l) => /^(FAIL|ERROR|AssertionError|\w*Error)/.test(l)).slice(0, 4).join(" | ").slice(0, 400));
