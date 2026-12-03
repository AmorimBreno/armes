import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const fail = (m) => { console.log(m); process.exit(1); };
const t = spawnSync("python3", ["-m", "unittest", "discover", "-s", "tests", "-t", "."], { encoding: "utf8", timeout: 30000 });
if (t.status !== 0) fail("testes visíveis falham: " + (t.stderr || "").slice(-200));
const py = String.raw`
import copy, random, unittest
from tracker import Api, TaskService, TaskRepo, EventBus

def make(n=0, titles=None):
    bus = EventBus(); api = Api(TaskService(TaskRepo(), bus))
    for i in range(n): api.handle("POST", "/tasks", {"title": "t%d" % (i + 1)})
    bus.log.clear()
    return api, bus

def names(bus): return [(e["name"], e["payload"]) for e in bus.log]

class Deps(unittest.TestCase):
    def test_representation(self):
        api, bus = make(3)
        st, b = api.handle("GET", "/tasks/1")
        self.assertEqual((b["blocked_by"], b["blocked"]), ([], False))
        st, b = api.handle("PUT", "/tasks/1/blockers/3"); self.assertEqual(st, 200)
        api.handle("PUT", "/tasks/1/blockers/2")
        st, b = api.handle("GET", "/tasks/1")
        self.assertEqual((b["blocked_by"], b["blocked"]), ([2, 3], True))
        st, b = api.handle("POST", "/tasks", {"title": "n"}); self.assertEqual((st, b["blocked_by"], b["blocked"]), (201, [], False))
        for i in (2, 3):
            api.handle("PATCH", "/tasks/%d" % i, {"status": "done"})
        self.assertEqual(api.handle("GET", "/tasks/1")[1]["blocked"], False)
        st, lst = api.handle("GET", "/tasks"); self.assertEqual(lst["tasks"][0]["blocked_by"], [2, 3])

    def test_put_rules_and_events(self):
        api, bus = make(4)
        self.assertEqual(api.handle("PUT", "/tasks/1/blockers/1"), (422, {"error": "self_dependency"}))
        self.assertEqual(api.handle("PUT", "/tasks/1/blockers/9")[1], {"error": "not_found"})
        self.assertEqual(api.handle("PUT", "/tasks/9/blockers/1")[0], 404)
        self.assertEqual(api.handle("PUT", "/tasks/9/blockers/9")[0], 404)  # not_found antes de autodependência
        self.assertEqual(bus.log, [])
        api.handle("PUT", "/tasks/1/blockers/2")
        self.assertEqual(names(bus), [("task.blockers_changed", {"id": 1, "blocked_by": [2]})])
        st, b = api.handle("PUT", "/tasks/1/blockers/2"); self.assertEqual((st, b["blocked_by"]), (200, [2]))
        self.assertEqual(len(bus.log), 1)
        api.handle("PUT", "/tasks/2/blockers/3")
        self.assertEqual(api.handle("PUT", "/tasks/3/blockers/1"), (409, {"error": "cycle"}))
        self.assertEqual(api.handle("PUT", "/tasks/2/blockers/1"), (409, {"error": "cycle"}))
        self.assertEqual(api.handle("PUT", "/tasks/3/blockers/4")[0], 200)  # diamond/não cíclico
        self.assertEqual(api.handle("PUT", "/tasks/1/blockers/4")[0], 200)
        self.assertEqual(api.handle("GET", "/tasks/3")[1]["blocked_by"], [4])
        self.assertEqual(api.handle("GET", "/tasks/1")[1]["blocked_by"], [2, 4])
        n = len(bus.log)
        self.assertEqual(api.handle("PUT", "/tasks/4/blockers/1")[1]["error"], "cycle")
        self.assertEqual(len(bus.log), n)
        # remoção
        st, b = api.handle("DELETE", "/tasks/1/blockers/4"); self.assertEqual((st, b["blocked_by"]), (200, [2]))
        self.assertEqual(bus.log[-1], {"name": "task.blockers_changed", "payload": {"id": 1, "blocked_by": [2]}})
        n = len(bus.log)
        self.assertEqual(api.handle("DELETE", "/tasks/1/blockers/4")[0], 200); self.assertEqual(len(bus.log), n)
        self.assertEqual(api.handle("DELETE", "/tasks/1/blockers/99")[0], 404)

    def test_state_block_on_put(self):
        api, bus = make(3)
        api.handle("PATCH", "/tasks/1", {"status": "doing"})
        api.handle("PATCH", "/tasks/3", {"status": "done"})
        self.assertEqual(api.handle("PUT", "/tasks/1/blockers/2"), (409, {"error": "blocked", "blockers": [2]}))
        self.assertEqual(api.handle("GET", "/tasks/1")[1]["blocked_by"], [])
        self.assertEqual(api.handle("PUT", "/tasks/1/blockers/3")[0], 200)
        api.handle("PATCH", "/tasks/2", {"status": "doing"})
        self.assertEqual(api.handle("PUT", "/tasks/3/blockers/2"), (409, {"error": "blocked", "blockers": [2]}))
        self.assertEqual(api.handle("PUT", "/tasks/3/blockers/3")[1]["error"], "self_dependency")
        # estado antes de ciclo
        api2, _ = make(2); api2.handle("PUT", "/tasks/2/blockers/1"); api2.handle("PATCH", "/tasks/1", {"status": "doing"})
        self.assertEqual(api2.handle("PUT", "/tasks/1/blockers/2")[1]["error"], "blocked")

    def test_status_gates(self):
        api, bus = make(4)
        api.handle("PUT", "/tasks/1/blockers/4"); api.handle("PUT", "/tasks/1/blockers/2"); api.handle("PUT", "/tasks/1/blockers/3")
        bus.log.clear()
        for s in ("doing", "done"):
            self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": s}), (409, {"error": "blocked", "blockers": [2, 3, 4]}))
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"title": "x", "status": "doing"})[0], 409)
        self.assertEqual(api.handle("GET", "/tasks/1")[1]["title"], "t1")
        self.assertEqual(bus.log, [])
        api.handle("PATCH", "/tasks/3", {"status": "doing"})
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "doing"})[1]["blockers"], [2, 3, 4])
        for i in (2, 3, 4): api.handle("PATCH", "/tasks/%d" % i, {"status": "done"})
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "doing"})[0], 200)
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"assignee": "ana"})[0], 200)
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "todo"})[0], 200)
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "bogus"})[1], {"error": "invalid", "field": "status"})

    def test_reopen_rule(self):
        api, bus = make(4)
        api.handle("PUT", "/tasks/2/blockers/1"); api.handle("PUT", "/tasks/3/blockers/1"); api.handle("PUT", "/tasks/4/blockers/1")
        api.handle("PATCH", "/tasks/1", {"status": "done"})
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "todo"})[0], 200)   # dependentes só em todo
        api.handle("PATCH", "/tasks/1", {"status": "done"})
        api.handle("PATCH", "/tasks/2", {"status": "doing"}); api.handle("PATCH", "/tasks/4", {"status": "doing"}); api.handle("PATCH", "/tasks/4", {"status": "done"})
        bus.log.clear()
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "todo"}), (409, {"error": "dependents_started", "dependents": [2, 4]}))
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "doing", "title": "zz"})[1]["error"], "dependents_started")
        self.assertEqual(api.handle("GET", "/tasks/1")[1]["status"], "done"); self.assertEqual(bus.log, [])
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"title": "novo"})[0], 200)  # sem mudar status
        self.assertEqual(api.handle("PATCH", "/tasks/1", {"status": "done"})[0], 200)

    def test_delete(self):
        api, bus = make(5)
        api.handle("PUT", "/tasks/1/blockers/3"); api.handle("PUT", "/tasks/5/blockers/3"); api.handle("PUT", "/tasks/2/blockers/3"); api.handle("PUT", "/tasks/3/blockers/4")
        api.handle("PUT", "/tasks/5/blockers/2")
        bus.log.clear()
        self.assertEqual(api.handle("DELETE", "/tasks/3"), (409, {"error": "has_dependents", "dependents": [1, 2, 5]}))
        self.assertEqual(api.handle("DELETE", "/tasks/3", None, {"cascade": "nope"})[0], 409)
        self.assertEqual(bus.log, []); self.assertEqual(api.handle("GET", "/tasks/3")[0], 200)
        self.assertEqual(api.handle("DELETE", "/tasks/9")[0], 404)
        self.assertEqual(api.handle("DELETE", "/tasks/3", None, {"cascade": "unlink"}), (200, {"deleted": 3}))
        self.assertEqual(names(bus), [("task.blockers_changed", {"id": 1, "blocked_by": []}), ("task.blockers_changed", {"id": 2, "blocked_by": []}),
            ("task.blockers_changed", {"id": 5, "blocked_by": [2]}), ("task.deleted", {"id": 3})])
        self.assertEqual(api.handle("GET", "/tasks/5")[1]["blocked_by"], [2])
        self.assertEqual(api.handle("DELETE", "/tasks/5")[0], 200)  # tem bloqueadores, sem dependentes
        self.assertEqual(api.handle("DELETE", "/tasks/4")[0], 200)  # ninguém depende mais

    def test_ready_and_plan(self):
        api, _ = make(6)
        for a, b in [(1, 2), (1, 3), (2, 4), (3, 4), (6, 5)]: api.handle("PUT", "/tasks/%d/blockers/%d" % (a, b))
        ids = lambda r: [t["id"] for t in r[1]["tasks"]]
        self.assertEqual(ids(api.handle("GET", "/ready")), [4, 5])
        self.assertEqual(ids(api.handle("GET", "/plan")), [4, 2, 3, 1, 5, 6])
        api.handle("PATCH", "/tasks/4", {"status": "done"})
        self.assertEqual(ids(api.handle("GET", "/ready")), [2, 3, 5])
        api.handle("PATCH", "/tasks/2", {"status": "doing"})
        self.assertEqual(ids(api.handle("GET", "/ready")), [3, 5])
        self.assertEqual(ids(api.handle("GET", "/plan")), [2, 3, 1, 5, 6])
        api.handle("PATCH", "/tasks/2", {"status": "done"}); api.handle("PATCH", "/tasks/3", {"status": "done"})
        self.assertEqual(ids(api.handle("GET", "/ready")), [1, 5]); self.assertEqual(ids(api.handle("GET", "/plan")), [1, 5, 6])
        self.assertEqual(api.handle("GET", "/plan")[1]["tasks"][0]["blocked"], False)

    def test_plan_random(self):
        rnd = random.Random(7)
        for _ in range(60):
            n = rnd.randint(2, 12); api, _b = make(n)
            adj = {i: set() for i in range(1, n + 1)}
            for _e in range(rnd.randint(0, 25)):
                a, b = rnd.sample(range(1, n + 1), 2)
                st, _x = api.handle("PUT", "/tasks/%d/blockers/%d" % (a, b))
                def reach(x, y, seen=None):
                    seen = seen if seen is not None else set()
                    if x == y: return True
                    seen.add(x)
                    return any(reach(z, y, seen) for z in adj[x] if z not in seen)
                if reach(b, a): self.assertEqual(st, 409)
                else:
                    self.assertEqual(st, 200); adj[a].add(b)
            for i in range(1, n + 1):
                if rnd.random() < 0.3:
                    api.handle("PATCH", "/tasks/%d" % i, {"status": "done"})
            tasks = {t["id"]: t for t in api.handle("GET", "/tasks")[1]["tasks"]}
            plan = [t["id"] for t in api.handle("GET", "/plan")[1]["tasks"]]
            self.assertEqual(sorted(plan), sorted(i for i, t in tasks.items() if t["status"] != "done"))
            where = {v: i for i, v in enumerate(plan)}
            for i in plan:
                for b in tasks[i]["blocked_by"]:
                    if b in where: self.assertLess(where[b], where[i])
            # menor id disponível primeiro
            done = set()
            for i in plan:
                avail = [j for j in plan if j not in done and all(b in done or b not in where for b in tasks[j]["blocked_by"])]
                self.assertEqual(i, min(avail)); done.add(i)
            ready = [t["id"] for t in api.handle("GET", "/ready")[1]["tasks"]]
            self.assertEqual(ready, [i for i in sorted(tasks) if tasks[i]["status"] == "todo" and not tasks[i]["blocked"]])

    def test_export_import(self):
        api, bus = make(4)
        api.handle("PUT", "/tasks/4/blockers/2"); api.handle("PUT", "/tasks/4/blockers/1"); api.handle("PUT", "/tasks/3/blockers/1")
        api.handle("PATCH", "/tasks/1", {"status": "done"}); api.handle("PATCH", "/tasks/2", {"status": "doing"})
        st, dump = api.handle("GET", "/export")
        self.assertEqual(dump["version"], 2); self.assertEqual(dump["tasks"][3]["blocked_by"], [1, 2])
        # importa num tracker não vazio: ids deslocados
        api2, bus2 = make(2)
        st, r = api2.handle("POST", "/import", copy.deepcopy(dump))
        self.assertEqual((st, r), (200, {"created": {"1": 3, "2": 4, "3": 5, "4": 6}}))
        self.assertEqual(api2.handle("GET", "/tasks/6")[1]["blocked_by"], [3, 4])
        self.assertEqual(api2.handle("GET", "/tasks/5")[1]["blocked_by"], [3])
        self.assertEqual(api2.handle("GET", "/tasks/3")[1]["status"], "done")
        self.assertEqual(api2.handle("GET", "/tasks/6")[1]["blocked"], True)
        self.assertEqual(api2.handle("GET", "/tasks/5")[1]["blocked"], False)
        self.assertEqual(names(bus2), [("task.created", {"id": i}) for i in (3, 4, 5, 6)] + [("task.blockers_changed", {"id": 5, "blocked_by": [3]}), ("task.blockers_changed", {"id": 6, "blocked_by": [3, 4]})])
        # v1 antigo
        api3, _ = make(0)
        st, r = api3.handle("POST", "/import", {"tasks": [{"id": 10, "title": "a"}, {"id": 7, "title": "b", "status": "doing"}]})
        self.assertEqual((st, r), (200, {"created": {"10": 1, "7": 2}}))
        st, r = api3.handle("POST", "/import", {"version": 1, "tasks": [{"id": 1, "title": "c", "blocked_by": [99]}]})  # v1 ignora blocked_by
        self.assertEqual(st, 200); self.assertEqual(api3.handle("GET", "/tasks/3")[1]["blocked_by"], [])
        self.assertEqual(api3.handle("POST", "/import", {"version": 3, "tasks": []})[1], {"error": "invalid", "field": "version"})
        # ordem do arquivo != ordem de id: ids novos seguem a ordem do arquivo
        api4, _ = make(0)
        st, r = api4.handle("POST", "/import", {"version": 2, "tasks": [{"id": 9, "title": "z", "blocked_by": [2]}, {"id": 2, "title": "y"}]})
        self.assertEqual(r, {"created": {"9": 1, "2": 2}}); self.assertEqual(api4.handle("GET", "/tasks/1")[1]["blocked_by"], [2])

    def test_import_atomic(self):
        for tasks in (
            [{"id": 1, "title": "a"}, {"id": 2, "title": "b", "blocked_by": [1, 5]}],
            [{"id": 1, "title": "a", "blocked_by": [2]}, {"id": 2, "title": "b", "blocked_by": [1]}],
            [{"id": 1, "title": "a"}, {"id": 2, "title": "b", "blocked_by": [3]}, {"id": 3, "title": "c", "blocked_by": [4]}, {"id": 4, "title": "d", "blocked_by": [2]}],
            [{"id": 1, "title": "a", "blocked_by": [1]}],
        ):
            api, bus = make(1)
            r = api.handle("POST", "/import", {"version": 2, "tasks": copy.deepcopy(tasks)})
            self.assertEqual(r, (422, {"error": "invalid_import"}), tasks)
            self.assertEqual(api.handle("GET", "/tasks")[1]["tasks"][0]["id"], 1)
            self.assertEqual(len(api.handle("GET", "/tasks")[1]["tasks"]), 1); self.assertEqual(bus.log, [])
            self.assertEqual(api.handle("POST", "/tasks", {"title": "next"})[1]["id"], 2)  # contador de ids intacto
        api, bus = make(0)
        st, r = api.handle("POST", "/import", {"version": 2, "tasks": [{"id": 1, "title": "a", "status": "done", "blocked_by": [2]}, {"id": 2, "title": "b"}]})
        self.assertEqual(st, 200)  # regras de estado não valem no import
        self.assertEqual(api.handle("GET", "/tasks/1")[1]["blocked"], True)

    def test_reports(self):
        api, _ = make(4)
        api.handle("PUT", "/tasks/1/blockers/2"); api.handle("PUT", "/tasks/3/blockers/2"); api.handle("PATCH", "/tasks/4", {"assignee": "ana"})
        s = api.handle("GET", "/reports/summary")[1]
        self.assertEqual(s, {"total": 4, "by_status": {"todo": 4, "doing": 0, "done": 0}, "blocked": 2})
        api.handle("PATCH", "/tasks/2", {"status": "done"})
        self.assertEqual(api.handle("GET", "/reports/summary")[1]["blocked"], 0)
        r = api.handle("GET", "/reports/by-assignee")[1]
        self.assertEqual(r["ana"][0]["blocked_by"], []); self.assertEqual(r["-"][0]["blocked_by"], [2])

unittest.main(argv=["x"], verbosity=0)
`;
const d = mkdtempSync(join(tmpdir(), "h8-"));
writeFileSync(join(d, "hidden.py"), py);
const r = spawnSync("python3", [join(d, "hidden.py")], { encoding: "utf8", timeout: 30000, env: { ...process.env, PYTHONPATH: process.cwd() } });
if (r.status !== 0) fail(((r.stderr || "") + (r.stdout || "")).split("\n").filter((l) => /^(FAIL|ERROR|AssertionError|\w*Error)/.test(l)).slice(0, 8).join(" | ") || "falhou");
