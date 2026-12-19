import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { bancadasDoTipo, loadBancada, loadBancadas, MAX_CRITERIO_CHARS, MAX_CRITERIOS_FASE, promptDoAgente } from "../src/workbench/bancada.js";
import { CAMPOS_BANCADA, CAMPOS_FASE, carregarBiblioteca, EditorBancadas, EditorError, lerBancada, limpar } from "../src/workbench/biblioteca.js";

const ROOT = resolve("bancadas");

test("a biblioteca real carrega sem problemas e a ecc (só skills) é ignorada", () => {
  const { bancadas, issues } = loadBancadas(ROOT);
  assert.deepEqual(issues, []);
  assert.deepEqual(bancadas.map((b) => b.id), ["api", "banco-de-dados", "esquematico", "firmware", "front-end", "placa", "produto", "publicacao"]);
  for (const b of bancadas) {
    assert.equal(b.agentes.filter((a) => a.principal).length, 1, b.id);
    const principal = b.agentes.find((a) => a.principal)!;
    if (b.id === "produto") {
      assert.equal(principal.papel, "planejador", `${b.id}: o principal planeja o produto`);
      assert.ok(principal.gravarEm?.some((p) => p.endsWith("/**")), `${b.id}: gravarEm com pasta (plano/)`);
    } else {
      assert.equal(principal.papel, "implementador", `${b.id}: o principal implementa`);
      assert.ok(principal.gravarEm?.some((p) => p.endsWith("/**")), `${b.id}: gravarEm com pasta (arquivo de plano)`);
      assert.ok(b.agentes.length >= 2, `${b.id}: ao menos um revisor ou verificador`);
    }
  }
});

test("tipos de projeto: cada bancada anunciada pelo front tem definição (a Interface do mobile usa a do Front-end)", () => {
  const { bancadas } = loadBancadas(ROOT);
  assert.deepEqual(bancadasDoTipo(bancadas, "web").map((b) => b.id), ["api", "banco-de-dados", "front-end", "produto"]);
  assert.deepEqual(bancadasDoTipo(bancadas, "mobile").map((b) => b.id), ["api", "front-end", "produto", "publicacao"]);
  assert.deepEqual(bancadasDoTipo(bancadas, "hardware").map((b) => b.id), ["esquematico", "firmware", "placa", "produto"]);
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

test("descoberta em fases: a do Front-end carrega com fases (sem infra — DESC-16b), guias e verificador de outro provedor; API/Banco herdam descoberta-padrao", () => {
  const { bancadas } = loadBancadas(ROOT);
  const fe = bancadas.find((b) => b.id === "front-end")!;
  assert.deepEqual(fe.fases?.map((f) => f.id), ["referencias", "design-system", "animacoes", "fluxo", "resumo", "layout", "elementos", "animacoes-ui", "detalhes"]);
  assert.equal(fe.plano, "plano/front-end.md");
  assert.equal(fe.modeloPlano, "modelo-plano.md");
  assert.equal(fe.fases!.find((f) => f.id === "layout")!.tipo, "implementacao");
  assert.deepEqual(fe.agentes.find((a) => a.id === "verificador-design")!.outroProvedorQue, ["designer", "implementador"]);
  assert.ok(!(fe.agentes.find((a) => a.id === "implementador")!.gravarEm ?? []).includes("plano/**"), "EXEC-11: implementador não pode editar plano/**");
  assert.equal(fe.etapas.length, fe.fases!.length);

  for (const id of ["api", "banco-de-dados", "publicacao", "esquematico", "firmware", "placa"]) {
    const b = bancadas.find((x) => x.id === id)!;
    assert.equal(b.fasesBase, "descoberta-padrao", id);
    assert.deepEqual(b.fases?.map((f) => f.id), ["d1-contexto", "d2-contrato-tarefas", "implementacao"], id);
    assert.equal(b.fases![0].cartao, false, `${id}: D1 não abre cartão`);
    assert.equal(b.fases![1].registraTarefas, true, `${id}: D2 registra tarefas`);
  }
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

test("INC-08: promptDoAgente lista skills sem prometer ferramenta inexistente de leitura", () => {
  const { bancadas, issues } = loadBancadas(lib(BASE));
  assert.deepEqual(issues, []);
  const prompt = promptDoAgente(bancadas[0], "impl");
  assert.match(prompt, /Skills desta bancada:\n- 01-api-design-rest-openapi:/);
  assert.doesNotMatch(prompt, /peça o conteúdo pelo nome/i);
});

test("INC-24: fase com criterios valida limites, preserva na leitura e passa pelo editor sem erro", () => {
  const F = (fase: string) => `${BASE}fases:\n  - ${fase}\n`;
  const okRoot = lib(F('{ id: a, nome: A, agente: impl, objetivo: x, criterios: ["Estrutura clara", "  Fluxo completo  "] }'));
  const okRes = loadBancadas(okRoot);
  assert.deepEqual(okRes.issues, []);
  assert.deepEqual(okRes.bancadas[0].fases![0].criterios, ["Estrutura clara", "Fluxo completo"]);

  // limites válidos exatos: 20 critérios e 300 caracteres
  const limite = Array.from({ length: MAX_CRITERIOS_FASE }, (_, i) => (i === 0 ? "a".repeat(MAX_CRITERIO_CHARS) : `criterio ${i}`));
  const limRes = loadBancadas(lib(F(`{ id: a, nome: A, agente: impl, objetivo: x, criterios: ${JSON.stringify(limite)} }`)));
  assert.deepEqual(limRes.issues, []);
  assert.equal(limRes.bancadas[0].fases![0].criterios?.length, MAX_CRITERIOS_FASE);

  // erros claros para critérios inválidos
  assert.match(problems(F('{ id: a, nome: A, agente: impl, objetivo: x, criterios: "texto" }')), /criterios precisa ser uma lista de textos/);
  assert.match(problems(F("{ id: a, nome: A, agente: impl, objetivo: x, criterios: [123] }")), /criterios precisa ser uma lista de textos/);
  assert.match(problems(F('{ id: a, nome: A, agente: impl, objetivo: x, criterios: ["   "] }')), /cada critério precisa ser um texto de 1 a 300 caracteres/);
  assert.match(problems(F(`{ id: a, nome: A, agente: impl, objetivo: x, criterios: [${JSON.stringify("a".repeat(MAX_CRITERIO_CHARS + 1))}] }`)), /cada critério precisa ser um texto de 1 a 300 caracteres/);
  const demais = Array.from({ length: MAX_CRITERIOS_FASE + 1 }, (_, i) => `c${i}`);
  assert.match(problems(F(`{ id: a, nome: A, agente: impl, objetivo: x, criterios: ${JSON.stringify(demais)} }`)), /máximo 20 critérios/);

  // editor preserva criterios na lista branca e recusa campo de fase desconhecido
  assert.ok((CAMPOS_FASE as readonly string[]).includes("criterios"));
  const embutidas = mkdtempSync(join(tmpdir(), "armes-emb-"));
  const usuario = mkdtempSync(join(tmpdir(), "armes-usr-"));
  const ed = new EditorBancadas(embutidas, usuario);
  const rawFase = {
    id: "minha",
    nome: "Minha",
    icone: "bench",
    versao: 1,
    tipos: ["web"],
    etapas: ["Fase A"],
    agentes: [{ id: "impl", papel: "implementador", principal: true, prompt: "faz" }],
    fases: [{ id: "a", nome: "Fase A", agente: "impl", objetivo: "x", criterios: ["Critério 1", "Critério 2"] }],
  };
  const v = ed.validar(rawFase);
  assert.deepEqual(v.issues, []);
  assert.deepEqual(v.bancada?.fases?.[0].criterios, ["Critério 1", "Critério 2"]);
  ed.gravar(v.raw);
  const bib = carregarBiblioteca(embutidas, usuario);
  assert.deepEqual(bib.issues, []);
  const salva = bib.bancadas.find((b) => b.id === "minha")!;
  assert.deepEqual(salva.fases?.[0].criterios, ["Critério 1", "Critério 2"]);
  assert.deepEqual((lerBancada(salva).raw.fases as any[])[0].criterios, ["Critério 1", "Critério 2"]);

  assert.throws(
    () => limpar({ ...rawFase, fases: [{ ...rawFase.fases[0], inventado: 1 }] }),
    (e: unknown) => e instanceof EditorError && e.status === 400 && /campo desconhecido na fase a: inventado/.test(e.message),
  );
});

test("INC-50: campo workflow legado carrega sem erro e registra aviso; editor não expõe nem aceita workflow novo", () => {
  assert.equal((CAMPOS_BANCADA as readonly string[]).includes("workflow"), false);

  const root = lib(`${BASE}workflow: workflows/antigo.yaml\n`);
  const single = loadBancada(join(root, "api"), root);
  assert.deepEqual(single.issues, []);
  assert.ok(single.bancada);
  assert.equal("workflow" in single.bancada!, false);
  assert.equal(single.avisos.length, 1);
  assert.equal(single.avisos[0].bancada, "api");
  assert.match(single.avisos[0].message, /workflow.*ignorado/i);

  const all = loadBancadas(root);
  assert.deepEqual(all.issues, []);
  assert.equal(all.bancadas.length, 1);
  assert.equal(all.avisos.length, 1);
  assert.match(all.avisos[0].message, /workflow/i);

  // cópia existente do usuário com workflow: carrega na biblioteca com aviso e pode ser lida e salva pelo editor
  const embutidas = mkdtempSync(join(tmpdir(), "armes-emb-wf-"));
  const usuario = mkdtempSync(join(tmpdir(), "armes-usr-wf-"));
  mkdirSync(join(usuario, "legada"));
  writeFileSync(
    join(usuario, "legada", "bancada.yaml"),
    [
      "id: legada",
      "nome: Legada",
      "icone: bench",
      "versao: 1",
      "tipos: [web]",
      "etapas: [a]",
      "workflow: workflows/velho.yaml",
      "agentes:",
      "  - { id: impl, papel: implementador, principal: true, prompt: faz }",
      "",
    ].join("\n"),
  );
  const bib = carregarBiblioteca(embutidas, usuario);
  assert.deepEqual(bib.issues, []);
  const legada = bib.bancadas.find((b) => b.id === "legada")!;
  assert.equal(legada.origem, "usuario");
  assert.equal(bib.avisos.length, 1);
  assert.equal(bib.avisos[0].bancada, "legada");
  assert.match(bib.avisos[0].message, /\(sua cópia\).*workflow/i);

  // lerBancada descarta o campo obsoleto para não quebrar a gravação no editor
  const { raw } = lerBancada(legada);
  assert.equal("workflow" in raw, false);
  const ed = new EditorBancadas(embutidas, usuario);
  const v = ed.validar(raw);
  assert.deepEqual(v.issues, []);
  assert.deepEqual(v.avisos, []);

  // tentar enviar workflow novo no editor é recusado com 400
  assert.throws(
    () => limpar({ ...raw, workflow: "workflows/novo.yaml" }),
    (e: unknown) => e instanceof EditorError && e.status === 400 && /campo desconhecido na bancada: workflow/.test(e.message),
  );
});
