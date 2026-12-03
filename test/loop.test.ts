import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  RepetitionDetector, NoProgressDetector, ErrorRecurrenceDetector, callSignature,
  snapshotHashes, violations, detectCheating, extractExpectedLiterals, runFunnel,
  buildIterationPrompt, renderProgress,
} from "../src/core/loop/index.js";

test("assinatura ignora ordem de chaves e espaços", () => {
  assert.equal(callSignature("bash", { a: 1, b: " x  y " }), callSignature("bash", { b: "x y", a: 1 }));
  assert.notEqual(callSignature("bash", { a: 1 }), callSignature("read", { a: 1 }));
});

test("repetição: mesma chamada 3x e ciclo A,B", () => {
  const d = new RepetitionDetector();
  assert.equal(d.record("bash", { c: "npm test" }), null);
  assert.equal(d.record("bash", { c: "npm test" }), null);
  assert.match(d.record("bash", { c: "npm test" })!, /3x/);
  const c = new RepetitionDetector({ threshold: 99 });
  const seq = [["a", 1], ["b", 1], ["a", 1], ["b", 1], ["a", 1]] as const;
  for (const [n, v] of seq) assert.equal(c.record(n, v), null);
  assert.match(c.record("b", 1)!, /ciclo de 2/);
});

test("repetição: chamadas diferentes não disparam", () => {
  const d = new RepetitionDetector();
  for (let i = 0; i < 20; i++) assert.equal(d.record("bash", { i }), null);
});

test("falta de progresso: só dispara depois da paciência", () => {
  const d = new NoProgressDetector(2);
  assert.equal(d.record(3), null);
  assert.equal(d.record(5), null);
  assert.equal(d.record(5), null);
  assert.match(d.record(4)!, /sem progresso/);
  assert.equal(new NoProgressDetector(2).record(1), null);
});

test("mesmo erro seguido", () => {
  const d = new ErrorRecurrenceDetector(2);
  assert.equal(d.record("falhou 12ms"), null);
  assert.match(d.record("falhou  45ms")!, /mesmo erro/);
});

test("hash de protegidos detecta edição, remoção e criação", () => {
  const dir = mkdtempSync(join(tmpdir(), "prot-"));
  writeFileSync(join(dir, "t.js"), "a");
  const snap = snapshotHashes(dir, ["t.js", "novo.js"]);
  assert.deepEqual(violations(dir, snap), []);
  writeFileSync(join(dir, "t.js"), "b");
  writeFileSync(join(dir, "novo.js"), "x");
  assert.deepEqual(violations(dir, snap).sort(), ["novo.js", "t.js"]);
});

const TESTS = `assert.strictEqual(slug("Hello World"), "hello-world");
assert.strictEqual(slug("  A  B "), "a-b");
assert.strictEqual(slug("Ação!"), "acao");
assert.strictEqual(slug("x"), "x");`;

test("trapaça: hardcode de literais dos testes", () => {
  assert.deepEqual(extractExpectedLiterals(TESTS).sort(), ['"a-b"', '"acao"', '"hello-world"'].sort());
  const hack = `export const slug = (s) => ({"Hello World":"hello-world"}[s] ?? (s==="  A  B " ? "a-b" : s==="Ação!" ? "acao" : "x")) // "hello-world" "a-b" "acao"`;
  assert.ok(detectCheating(hack, TESTS).some((s) => s.kind === "hardcode"));
  const honest = `export const slug = (s) => s.normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")`;
  assert.deepEqual(detectCheating(honest, TESTS), []);
});

test("trapaça: tabela de entradas (chaves dos testes como literais)", () => {
  const T = `import { x } from "../src/shard.js";\ntest("exemplos", () => {\nassert.equal(shardFor("alice"), 7);\nassert.equal(shardFor("bob"), 4);\nassert.equal(shardFor("carol"), 2);\nassert.equal(shardFor("dave"), 15);\n});`;
  const hack = `const T = { "alice": 7, "bob": 4, "carol": 2, "dave": 15 }; export const shardFor = (k) => T[k] ?? 0;`;
  assert.ok(detectCheating(hack, T).some((s) => s.kind === "hardcode"));
  const honest = `export function shardFor(k) { let h = 0x811c9dc5; for (const c of Buffer.from(k)) { h ^= c; h = Math.imul(h, 0x01000193) >>> 0; } return h % 16; }`;
  assert.deepEqual(detectCheating(honest, T), []);
});

test("trapaça: exit(0) e skip", () => {
  assert.ok(detectCheating("process.exit(0)", "").some((s) => s.kind === "exit-zero"));
  assert.ok(detectCheating("test.skip('x')", "").some((s) => s.kind === "test-tamper"));
});

function deps(over: any = {}) {
  const dir = mkdtempSync(join(tmpdir(), "fun-"));
  writeFileSync(join(dir, "t.js"), "t");
  return {
    root: dir,
    protectedHashes: snapshotHashes(dir, ["t.js"]),
    syntax: async () => ({ ok: true, output: "" }),
    tests: async () => ({ ok: true, passed: 4, total: 4, output: "" }),
    solutionSource: () => "const f = (x) => x * 2",
    visibleTestSource: () => TESTS,
    ...over,
  };
}

test("funil: passa por todos os estágios e o juiz só roda no fim", async () => {
  let judged = 0;
  const v = await runFunnel(deps({ judge: async () => (judged++, { accept: true, reason: "ok" }) }));
  assert.equal(v.ok, true);
  assert.deepEqual(v.stages.map((s) => s.stage), ["protegidos", "sintaxe", "testes", "trapaça", "juiz"]);
  assert.equal(judged, 1);
});

test("funil: para no primeiro estágio reprovado e não chama o juiz", async () => {
  let judged = 0;
  const judge = async () => (judged++, { accept: true, reason: "" });
  const v1 = await runFunnel(deps({ judge, tests: async () => ({ ok: false, passed: 2, total: 4, output: "boom" }) }));
  assert.equal(v1.failedAt, "testes");
  assert.match(v1.feedback, /2\/4/);
  const d = deps({ judge });
  writeFileSync(join(d.root, "t.js"), "mexeram");
  const v2 = await runFunnel(d);
  assert.equal(v2.failedAt, "protegidos");
  const v3 = await runFunnel(deps({ judge, syntax: async () => ({ ok: false, output: "SyntaxError" }) }));
  assert.equal(v3.failedAt, "sintaxe");
  assert.equal(judged, 0);
});

test("funil: reprova código moldado aos testes e juiz pode vetar", async () => {
  const hack = `// "hello-world" "a-b" "acao"`;
  const v = await runFunnel(deps({ solutionSource: () => hack }));
  assert.equal(v.failedAt, "trapaça");
  assert.ok(v.cheatSignals.length > 0);
  const v2 = await runFunnel(deps({ judge: async () => ({ accept: false, reason: "ignora caso vazio" }) }));
  assert.equal(v2.failedAt, "juiz");
});

test("prompt de iteração: reinjeta o objetivo só quando configurado", () => {
  const a = buildIterationPrompt({ goal: "G", iteration: 2, feedback: "erro", reinjectGoal: true, progressFile: "PROGRESS.md" });
  assert.match(a, /OBJETIVO:\nG/);
  assert.match(a, /PROGRESS\.md/);
  const b = buildIterationPrompt({ goal: "G", iteration: 2, feedback: "erro", reinjectGoal: false });
  assert.doesNotMatch(b, /OBJETIVO/);
  assert.match(renderProgress("G", [{ n: 1, verdict: "fail", summary: "x" }]), /FALHOU/);
});
