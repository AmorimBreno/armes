import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { bancadasDoTipo, loadBancada, loadBancadas, promptDoAgente } from "../src/workbench/bancada.js";

const ROOT = resolve("bancadas");

test("a biblioteca real carrega sem problemas e a ecc (só skills) é ignorada", () => {
  const { bancadas, issues } = loadBancadas(ROOT);
  assert.deepEqual(issues, []);
  assert.deepEqual(bancadas.map((b) => b.id), ["api", "banco-de-dados", "esquematico", "firmware", "front-end", "placa", "publicacao"]);
  for (const b of bancadas) {
    assert.equal(b.agentes.filter((a) => a.principal).length, 1, b.id);
    const principal = b.agentes.find((a) => a.principal)!;
    assert.equal(principal.papel, "implementador", `${b.id}: o principal implementa`);
    assert.ok(principal.gravarEm?.some((p) => p.endsWith("/**")), `${b.id}: gravarEm com pasta (arquivo de plano)`);
    assert.ok(b.agentes.length >= 2, `${b.id}: ao menos um revisor ou verificador`);
  }
});

test("tipos de projeto: cada bancada anunciada pelo front tem definição (a Interface do mobile usa a do Front-end)", () => {
  const { bancadas } = loadBancadas(ROOT);
  assert.deepEqual(bancadasDoTipo(bancadas, "web").map((b) => b.id), ["api", "banco-de-dados", "front-end"]);
  assert.deepEqual(bancadasDoTipo(bancadas, "mobile").map((b) => b.id), ["api", "front-end", "publicacao"]);
  assert.deepEqual(bancadasDoTipo(bancadas, "hardware").map((b) => b.id), ["esquematico", "firmware", "placa"]);
});

test("bancadas sem skill que sirva ficam sem skills; as com skills só usam as da biblioteca ECC", () => {
  const { bancadas } = loadBancadas(ROOT);
  for (const id of ["publicacao", "esquematico", "placa"]) {
    const b = bancadas.find((x) => x.id === id)!;
    assert.equal(b.skills, undefined, id);
    assert.doesNotMatch(promptDoAgente(b, "implementador"), /Skills desta bancada/);
  }
  const fw = bancadas.find((x) => x.id === "firmware")!;
  assert.match(promptDoAgente(fw, "implementador"), /10-performance-resource-bounds/);
});

test("papel dá nível e ferramentas padrão; o agente só carrega as skills dele", () => {
  const api = loadBancadas(ROOT).bancadas.find((b) => b.id === "api")!;
  const rev = api.agentes.find((a) => a.id === "revisor")!;
  assert.deepEqual([rev.tier, rev.ferramentas], ["medium", "read"]);
  const prompt = promptDoAgente(api, "verificador");
  assert.match(prompt, /04-api-security-owasp/);
  assert.doesNotMatch(prompt, /01-api-design-rest-openapi/, "skill de outro agente não entra");
  assert.throws(() => promptDoAgente(api, "nao-existe"), /agente desconhecido/);
});

/** Copia a biblioteca (só a ecc) para uma pasta temporária e grava o YAML da bancada api. */
function lib(yaml: string) {
  const root = mkdtempSync(join(tmpdir(), "armes-banc-"));
  cpSync(join(ROOT, "ecc"), join(root, "ecc"), { recursive: true });
  mkdirSync(join(root, "api"));
  writeFileSync(join(root, "api", "bancada.yaml"), yaml);
  return root;
}
const BASE = [
  "id: api",
  "nome: API",
  "icone: api",
  "versao: 1",
  "tipos: [web]",
  "etapas: [a]",
  "skills: { dir: ../ecc/skills, usar: [01-api-design-rest-openapi] }",
  "agentes:",
  "  - { id: impl, papel: implementador, principal: true, prompt: faz }",
  "",
].join("\n");
const problems = (yaml: string) => loadBancadas(lib(yaml)).issues.map((i) => i.message).join(" | ");

test("validação: o básico passa e cada erro tem mensagem clara", () => {
  assert.equal(problems(BASE), "");
  assert.match(problems(BASE.replace("id: api", "id: Outro")), /id inválido/);
  assert.match(problems(BASE.replace("versao: 1", "versao: 0")), /versao/);
  assert.match(problems(BASE.replace("tipos: [web]", "tipos: [tv]")), /tipo de projeto desconhecido/);
  assert.match(problems(BASE.replace("papel: implementador", "papel: chefe")), /orquestrador \(chefe\) é do projeto/);
  assert.match(problems(BASE.replace("papel: implementador", "papel: mago")), /papel desconhecido/);
  assert.match(problems(BASE.replace("principal: true", "principal: false")), /exatamente um agente principal/);
  assert.match(problems(BASE.replace("usar: [01-api-design-rest-openapi]", "usar: [nao-existe]")), /skill inexistente/);
  assert.match(problems(BASE.replace("dir: ../ecc/skills,", "dir: ../../fora,")), /skills:/);
  assert.match(problems(BASE.replace("prompt: faz }", "prompt: faz, gravarEm: ['../x'] }")), /gravarEm inválido/);
  assert.match(problems(BASE.replace("prompt: faz }", "prompt: faz, ferramentas: tudo }")), /ferramentas inválidas/);
  assert.match(problems(BASE.replace("prompt: faz }", "prompt: faz, skills: [04-api-security-owasp] }")), /skill fora da bancada/);
});

test("descoberta em fases: a do Front-end carrega com fases, guias e verificador de outro provedor", () => {
  const fe = loadBancadas(ROOT).bancadas.find((b) => b.id === "front-end")!;
  assert.deepEqual(fe.fases?.map((f) => f.id), ["referencias", "design-system", "animacoes", "fluxo", "infra", "resumo", "layout", "elementos", "animacoes-ui", "detalhes"]);
  assert.equal(fe.plano, "plano/front-end.md");
  assert.equal(fe.modeloPlano, "modelo-plano.md");
  assert.equal(fe.fases!.find((f) => f.id === "infra")!.agente, "infra-front");
  assert.equal(fe.fases!.find((f) => f.id === "layout")!.tipo, "implementacao");
  assert.deepEqual(fe.agentes.find((a) => a.id === "verificador-design")!.outroProvedorQue, ["designer", "implementador"]);
  assert.equal(fe.etapas.length, fe.fases!.length);
});

test("descoberta em fases: validação das fases, do plano e de outroProvedorQue", () => {
  const F = (fase: string, extra = "") => `${BASE}${extra}fases:\n  - ${fase}\n`;
  const root = lib(F("{ id: a, nome: A, agente: impl, objetivo: x, guias: [guia.md] }"));
  writeFileSync(join(root, "api", "guia.md"), "# guia");
  assert.deepEqual(loadBancadas(root).issues, []);
  assert.match(problems(F("{ id: a, nome: A, agente: ninguem, objetivo: x }")), /agente desconhecido: ninguem/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl, objetivo: x, tipo: outro }")), /tipo inválido/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl, objetivo: x, guias: [nao.md] }")), /arquivo não encontrado/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl, objetivo: x, guias: ['../fora.md'] }")), /caminho inválido/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl, objetivo: x, verificar: true }")), /papel verificador/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl }")), /objetivo/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl, objetivo: x }", "plano: ../plano.md\n")), /plano precisa/);
  assert.match(problems(BASE.replace("prompt: faz }", "prompt: faz, outroProvedorQue: [fantasma] }")), /outroProvedorQue cita/);
  // sem etapas, as fases dão as etapas
  const sem = lib(F("{ id: a, nome: Fase A, agente: impl, objetivo: x }").replace("etapas: [a]\n", ""));
  assert.deepEqual(loadBancadas(sem).bancadas[0].etapas, ["Fase A"]);
});

test("manifesto ECC adulterado recusa a bancada que usa as skills", () => {
  const root = lib(BASE);
  writeFileSync(join(root, "ecc", "skills", "01-api-design-rest-openapi.md"), "---\nid: 01-api-design-rest-openapi\n---\nadulterado\n");
  assert.match(loadBancadas(root).issues.map((i) => i.message).join("|"), /Manifesto ECC recusado/);
});

test("pasta sem bancada.yaml e YAML quebrado", () => {
  assert.match(loadBancada(mkdtempSync(join(tmpdir(), "armes-x-"))).issues[0].message, /não encontrado/);
  assert.match(problems("id: [\n"), /YAML inválido/);
});
