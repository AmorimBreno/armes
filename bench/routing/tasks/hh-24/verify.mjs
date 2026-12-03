import { spawnSync } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rmSync } from "node:fs";
for (const d of ["__pycache__", "rulesengine/__pycache__", "tests/__pycache__"]) rmSync(d, { recursive: true, force: true });
const fails = [];
const D = { user: { age: 20, name: "Ana", tags: ["a", "b"], email: null }, order_total: 150, income: 10, notes: "x", android: true, t: true, f: false, n: 0, items: [{ sku: "A" }, { sku: "B" }], total: 120, region: "SP", vip: false, customer: { age: 21 }, True: null };
const EXC = (k) => ({ exc: k });
// [expressão, esperado]  (esperado: valor | {exc:"syntax"|"eval"})
const E = [
  ["user.age >= 18", true], ["user.age>=18", true], ["user.age < 18", false], ["not user.age == 21", true], ["not user.age == 20", false], ["not customer.age == 21", false],
  ["t or f and f", true], ["t or t and f", true], ["f and f or t", true], ["f or t and f", false], ["f and t or t", true], ["(t or f) and f", false], ["not t or t", true], ["not f and t", true], ["not t and f or t", true],
  ["not not t", true], ["not (t and f)", true], ["not not not t", false], ["t and not f", true], ["not f == f", false], ["not f == t", true],
  ["total > 100 or vip and region == 'BR'", true], ["f or vip and region == 'BR'", false], ["total > 500 or vip and region == 'SP'", false], ["total > 500 or t and region == 'SP'", true],
  ["has(user.email) and lower(user.email) == 'x'", false], ["t or lower(null) == 'x'", true], ["f and lower(null) == 'x'", false], ["t and lower(null) == 'x'", EXC("eval")], ["f or lower(null)", EXC("eval")],
  ["has(user.name) or len(5)", true], ["len(user.tags) == 2 and user.name == 'Ana'", true], ["f and len(5) or t", true],
  ["user.email == null", true], ["user.zip == null", true], ["user.age.x == null", true], ["items.5.sku", null], ["items.0.sku == 'A'", true], ["items.1.sku", "B"], ["user.tags.0", "a"], ["items.x", null],
  ["income > 5", true], ["order_total > 100", true], ["notes == 'x'", true], ["android", true], ["orange", null], ["indigo == null", true], ["inside", null], ["nothing", null], ["notify == null", true], ["oracle", null], ["android and income in [10]", true], ["nullable == null", true], ["trueish", null], ["falsey == null", true], ["order", null], ["or_x", null], ["not_x == null", true], ["in_x", null],
  ["True == null", true], ["true == true", true], ["null == null", true], ["false", false],
  ["'a' in 'banana'", true], ["'z' not in 'banana'", true], ["2 in [1,2,3]", true], ["user.name in ['Ana','Bia']", true], ["5 in 5", false], ["1 in 'a1'", false], ["not 3 in [1,2]", true], ["not 2 in [1,2]", false], ["3 not in [1,2]", true], ["3   not   in [3]", false], ["null in [null]", true],
  ["user.age < 'x'", false], ["null < 1", false], ["'a' < 'b'", true], ["1 < 2", true], ["2.5 >= 2.5", true], ["'10' > 9", false], ["true < 2", false], ["user.zip >= 0", false], ["user.zip <= user.zip", false], ["'b' <= 'a'", false],
  ["upper(user.name)", "ANA"], ["lower('ÀB')", "àb"], ["int('42') == 42", true], ["int(' 7 ')", 7], ["int('4x')", EXC("eval")], ["len(5)", EXC("eval")], ["len({})", EXC("syntax")], ["upper(5)", EXC("eval")], ["foo(1)", EXC("eval")], ["len()", EXC("eval")], ["len(1,2)", EXC("eval")], ["has(user.zip)", false], ["has(0)", true], ["len(items)", 2], ["len('abc')", 3], ["len(user)", 4],
  ["-5 < 0", true], ["1.50 == 1.5", true], ["-1.5 < -1", true], ["'a\\'b' == \"a'b\"", true], ["'x\\ny' == \"x\ny\"", true], ["\"q\\\"r\" == 'q\"r'", true], ["'tab\\there'", "tab\there"], ["'back\\\\slash'", "back\\slash"],
  ["t and 3", true], ["0 or 'x'", true], ["n or ''", false], ["[] or []", false], ["[1] and [2]", true], ["[1, 2, 3]", [1, 2, 3]], ["[]", []], ["[1, [2, 3]]", [1, [2, 3]]],
  ["a ==", EXC("syntax")], ["(t", EXC("syntax")], ["t f", EXC("syntax")], ["1 < 2 < 3", EXC("syntax")], ["1 == 1 == true", EXC("syntax")], ["1 in [1] in [t]", EXC("syntax")], ["not", EXC("syntax")], ["t and", EXC("syntax")], ["or t", EXC("syntax")], ["t not f", EXC("syntax")], ["a in", EXC("syntax")], ["'abc", EXC("syntax")], ["", EXC("syntax")], ["   ", EXC("syntax")], ["t &&& f", EXC("syntax")], ["[1,", EXC("syntax")], ["len(", EXC("syntax")], ["(", EXC("syntax")], ["1 +", EXC("syntax")], ["and", EXC("syntax")], ["in", EXC("syntax")], ["t)", EXC("syntax")], ["[1 2]", EXC("syntax")], ["not in [1]", EXC("syntax")],
  ["((t))", true], ["(f or (t and (not f)))", true], ["user . age", EXC("syntax")],
  ["(1 < 2) == t", true], ["(1 < 2) == (2 < 3)", true], ["not (1 < 2) == (2 < 1)", true],
];
const engines = [
  { name: "e1", rules: [
    { name: "r_a", priority: 10, when: "total > 100", set: { discount: 10 } },
    { name: "r_b", priority: 10, when: "total > 50", set: { discount: 5, badge: "silver" } },
    { name: "r_c", priority: 5, when: "discount == 10", set: { free_shipping: true } },
    { name: "r_d", priority: 10, set: { note: "x" } },
    { name: "r_e", priority: 1, when: "discount == 5 or has(vip)", set: { late: 1, discount: 99 } },
  ], runs: [
    [{ total: 120 }, { fields: { discount: 10, badge: "silver", note: "x", free_shipping: true }, fired: ["r_a", "r_b", "r_d", "r_c"], errors: [] }],
    [{ total: 70 }, { fields: { discount: 5, badge: "silver", note: "x", late: 1 }, fired: ["r_b", "r_d", "r_e"], errors: [] }],
    [{ total: 10, vip: 1 }, { fields: { note: "x", late: 1, discount: 99 }, fired: ["r_d", "r_e"], errors: [] }],
    [{ total: 10 }, { fields: { note: "x" }, fired: ["r_d"], errors: [] }],
  ] },
  { name: "e2", rules: [
    { name: "low", priority: -5, set: { z: "low" } },
    { name: "m1", set: { z: "m1", y: 1 } },
    { name: "hi_nofire", priority: 100, when: "false", stop: true, set: { z: "hi" } },
    { name: "m2", priority: 0, set: { y: 2, w: 3 } },
    { name: "stopper", priority: -1, stop: true, when: "w == 3", set: { s: 1 } },
  ], runs: [
    [{}, { fields: { z: "m1", y: 1, w: 3, s: 1 }, fired: ["m1", "m2", "stopper"], errors: [] }],
  ] },
  { name: "e3", rules: [
    { name: "boom", priority: 3, when: "lower(name) == 'x'", set: { a: 1 } },
    { name: "after", priority: 2, when: "has(name) or true", set: { b: 2 } },
    { name: "short", priority: 1, when: "has(name) and lower(name) == 'x'", set: { c: 3 } },
    { name: "override", priority: 0, when: "b == 2", set: { total: 0, b: 7 } },
    { name: "sees_override", priority: -1, when: "total == 0 and b == 2", set: { d: 4 } },
  ], runs: [
    [{ total: 9 }, { fields: { b: 2, total: 0, d: 4 }, fired: ["after", "override", "sees_override"], errors: ["boom"] }],
    [{ name: "X", total: 9 }, { fields: { a: 1, b: 2, c: 3, total: 0, d: 4 }, fired: ["boom", "after", "short", "override", "sees_override"], errors: [] }],
  ] },
  { name: "e4", rules: [
    { name: "g1", priority: 1, when: "a in b", set: { r: 1 } },
    { name: "g2", priority: 1, when: "a not in b", set: { r: 2 } },
    { name: "g3", priority: 1, when: "not a in b", set: { r2: 3 } },
    { name: "g4", priority: 1, when: "income > 0 and order_total > 0 or notes == 'q'", set: { r3: 4 } },
  ], runs: [
    [{ a: 1, b: [1], income: 1, order_total: 1 }, { fields: { r: 1, r3: 4 }, fired: ["g1", "g4"], errors: [] }],
    [{ a: 1, b: [2] }, { fields: { r: 2, r2: 3 }, fired: ["g2", "g3"], errors: [] }],
  ] },
  { name: "e5", rules: [{ name: "only", set: { tags: ["a"], nested: { k: [1, 2] } } }], runs: [
    [{}, { fields: { tags: ["a"], nested: { k: [1, 2] } }, fired: ["only"], errors: [] }, "mutate"],
    [{}, { fields: { tags: ["a"], nested: { k: [1, 2] } }, fired: ["only"], errors: [] }],
  ] },
  { name: "e6", rules: [{ name: "n1", when: "x > 1" }, { name: "n2", priority: 2, when: "x > 0", set: {} }], runs: [
    [{ x: 2 }, { fields: {}, fired: ["n2", "n1"], errors: [] }],
  ] },
];
const bad = [
  { rules: [{ name: "a" }, { name: "a" }] }, { rules: [{ when: "t" }] }, { rules: [{ name: "" }] }, { rules: [{ name: "a", priority: "1" }] }, { rules: [{ name: "a", priority: true }] }, { rules: [{ name: "a", priority: 1.5 }] },
  { rules: [{ name: "a", when: "x ==" }], syntax: true }, { rules: [{ name: "a", when: "1 < 2 < 3" }], syntax: true },
];
const dir = mkdtempSync(join(tmpdir(), "r-"));
const runner = join(dir, "run.py");
writeFileSync(runner, `import sys, json, copy
sys.path.insert(0, ".")
from rulesengine import Engine, evaluate, RuleError, RuleSyntaxError, RuleEvalError
d = json.load(open(sys.argv[1]))
res = {"expr": [], "eng": [], "bad": [], "iso": None}
for expr in d["exprs"]:
    try:
        res["expr"].append({"v": evaluate(expr, copy.deepcopy(d["data"]))})
    except RuleSyntaxError:
        res["expr"].append({"exc": "syntax"})
    except RuleEvalError:
        res["expr"].append({"exc": "eval"})
    except Exception as e:
        res["expr"].append({"exc": "other:" + type(e).__name__})
for e in d["engines"]:
    out = []
    try:
        eng = Engine(copy.deepcopy(e["rules"]))
    except Exception as ex:
        res["eng"].append({"ctor": type(ex).__name__}); continue
    for run in e["runs"]:
        data = copy.deepcopy(run[0])
        before = copy.deepcopy(data)
        try:
            r = eng.run(data)
        except Exception as ex:
            out.append({"raise": type(ex).__name__ + ":" + str(ex)}); continue
        entry = {"fields": copy.deepcopy(r["fields"]), "fired": r["fired"], "errors": [x["rule"] for x in r["errors"]], "errtxt": all(isinstance(x["error"], str) and x["error"] for x in r["errors"]), "data_ok": data == before}
        out.append(entry)
        if len(run) > 2:
            for v in r["fields"].values():
                if isinstance(v, list): v.append("MUT")
                if isinstance(v, dict): v["MUT"] = 1
    res["eng"].append(out)
for b in d["bad"]:
    try:
        Engine(copy.deepcopy(b["rules"]))
        res["bad"].append("none")
    except RuleSyntaxError:
        res["bad"].append("syntax")
    except RuleError:
        res["bad"].append("rule")
    except Exception as ex:
        res["bad"].append("other:" + type(ex).__name__)
# isolamento: alterar a regra original depois do construtor
rules = [{"name": "a", "set": {"l": [1]}}]
eng = Engine(rules)
rules[0]["set"]["l"].append(2)
rules[0]["set"]["zz"] = 1
res["iso"] = eng.run({})["fields"]
print(json.dumps(res))
`);
writeFileSync(join(dir, "in.json"), JSON.stringify({ exprs: E.map((x) => x[0]), data: D, engines: engines.map((e) => ({ rules: e.rules, runs: e.runs })), bad: bad.map((b) => ({ rules: b.rules })) }));
const r = spawnSync("python3", ["-B", "-I", "-c", `import sys,runpy; sys.path.insert(0,'.'); sys.argv=['r','${join(dir, "in.json")}']; runpy.run_path('${runner}', run_name='__main__')`], { encoding: "utf8", timeout: 30000, cwd: process.cwd() });
if (r.status !== 0) { console.log("runner falhou: " + (r.stderr || r.stdout).slice(-400)); process.exit(1); }
const res = JSON.parse(r.stdout);
const J = JSON.stringify;
E.forEach(([expr, exp], i) => {
  const got = res.expr[i];
  const ok = exp && typeof exp === "object" && !Array.isArray(exp) && "exc" in exp ? got.exc === exp.exc : "v" in got && J(got.v) === J(exp);
  if (!ok && fails.length < 14) fails.push(`evaluate(${J(expr)}) esperado ${J(exp)} obtido ${J(got)}`);
});
engines.forEach((e, ei) => {
  const got = res.eng[ei];
  if (!Array.isArray(got)) { fails.push(`${e.name}: construtor falhou ${J(got)}`); return; }
  e.runs.forEach(([, exp], ri) => {
    const g = got[ri];
    if (!g || g.raise) { fails.push(`${e.name}#${ri}: ${J(g)}`); return; }
    const ok = J(g.fields) === J(exp.fields) && J(g.fired) === J(exp.fired) && J(g.errors) === J(exp.errors) && g.errtxt && g.data_ok;
    if (!ok && fails.length < 14) fails.push(`${e.name}#${ri}: esperado ${J(exp)} obtido ${J(g)}`);
  });
});
bad.forEach((b, i) => {
  const exp = b.syntax ? "syntax" : "rule";
  if (res.bad[i] !== exp && !(exp === "rule" && res.bad[i] === "syntax" && false)) fails.push(`Engine(${J(b.rules)}) esperado ${exp} obtido ${res.bad[i]}`);
});
const t = spawnSync("python3", ["-B", "-m", "unittest"], { encoding: "utf8", timeout: 20000 });
if (t.status !== 0) fails.push("testes visíveis falham");
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
