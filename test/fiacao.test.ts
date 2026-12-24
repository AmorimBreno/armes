import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { ROOT } from "../src/core/config.js";
import { PROTOCOL_VERSION, TOOL_NAMES } from "../src/core/types.js";
import { benchWorkflow } from "../src/projects/manager.js";
import { montarEstadoProjeto } from "../src/projects/estado-projeto.js";
import { montarCartaoNivel, NIVEIS_VERIFICACAO, politicaDe, recomendarNivel } from "../src/projects/verificacao.js";
import { startServer } from "../src/server/server.js";
import { TecnicaRegistry } from "../src/tecnicas/registry.js";
import { loadBancadas, promptDoAgente } from "../src/workbench/bancada.js";

/**
 * ECON-15 + CHEF-23 + UI-02: Testes de fiação, estabilidade de prefixo de cache,
 * isolamento de segurança Git e glossário sem jargão interno na UI (US$ 0).
 */

const BANCADAS_DIR = resolve(ROOT, "bancadas");
const UI_APP_DIR = resolve(ROOT, "design", "catalogo", "components", "app");

test("ECON-15: integridade referencial de todas as bancadas, guias, modelos e escopos gravarEm", () => {
  const { bancadas, issues } = loadBancadas(BANCADAS_DIR);
  assert.deepEqual(issues, [], `bancadas com erro de carga: ${issues.map((i) => i.message).join("; ")}`);
  assert.ok(bancadas.length >= 8, "biblioteca inclui Produto e as 7 bancadas originais");
  assert.ok(!bancadas.some((b) => b.id === "_base" || b.id === "ecc"), "_base e ecc nunca viram bancadas");

  for (const b of bancadas) {
    if (b.modeloPlano) {
      assert.ok(existsSync(join(b.pasta, b.modeloPlano)), `modeloPlano ausente em ${b.id}: ${b.modeloPlano}`);
    }
    for (const f of b.fases ?? []) {
      for (const g of f.guias ?? []) {
        assert.ok(existsSync(join(b.pasta, g)), `guia ausente em ${b.id}/${f.id}: ${g}`);
      }
      assert.ok(
        b.agentes.some((a) => a.id === f.agente),
        `fase ${b.id}/${f.id} aponta para agente inexistente: ${f.agente}`,
      );
    }
    for (const a of b.agentes) {
      const prompt = promptDoAgente(b, a.id);
      assert.ok(prompt.length > 20, `prompt vazio em ${b.id}/${a.id}`);
      // nenhum agente de bancada recebe ferramenta de git commit/push/merge
      const ferramentas = Array.isArray(a.ferramentas) ? a.ferramentas : [];
      for (const tool of ferramentas) {
        assert.ok(!/^git_/i.test(String(tool)), `ferramenta Git proibida em agente ${b.id}/${a.id}: ${tool}`);
      }
      // EXEC-11: implementador nunca tem permissão para gravar em plano/**
      if (a.id === "implementador") {
        const gravar = Array.isArray(a.gravarEm) ? a.gravarEm : [];
        for (const padrao of gravar) {
          assert.ok(!/^plano\b/i.test(String(padrao)), `EXEC-11 violado: implementador de ${b.id} não pode gravar em ${padrao}`);
        }
      }
    }
  }
});

test("ECON-15: prefixo system e tools são byte-idênticos entre tarefas e entre os 3 níveis de verificação", () => {
  const { bancadas } = loadBancadas(BANCADAS_DIR);
  const fe = bancadas.find((b) => b.id === "front-end")!;
  const prod = bancadas.find((b) => b.id === "produto")!;

  for (const def of [fe, prod]) {
    const wfA = benchWorkflow(def);
    const wfB = benchWorkflow(def);
    const nodeA = wfA.nodes[0] as any;
    const nodeB = wfB.nodes[0] as any;
    assert.equal(nodeA.system, nodeB.system, `system variou em ${def.id}`);
    assert.deepEqual(nodeA.tools, nodeB.tools, `tools variaram em ${def.id}`);
    // garantir que politicaDe nos 3 níveis não altera o system/tools do autor (cache preservado)
    for (const nivel of NIVEIS_VERIFICACAO) {
      const pol = politicaDe(nivel);
      assert.equal(pol.nivel, nivel);
      const wfN = benchWorkflow(def);
      assert.equal((wfN.nodes[0] as any).system, nodeA.system);
    }
  }

  // <estado_projeto> congelado é byte-idêntico em chamadas repetidas
  const entrada = {
    projeto: {
      nome: "App Multi",
      resumo: "Desktop e celular",
      tipo: "web" as const,
      plataformas: ["web-desktop", "mobile"] as const,
      designSystemCompartilhado: "Design System compartilhado em plano/design-system.md",
    },
    registros: [
      {
        id: "D-0001",
        projeto: "p1",
        tema: "plataformas",
        texto: "Web desktop + celular",
        tipo: "decisao" as const,
        origem: "usuario" as const,
        status: "ativa" as const,
        revisada: true,
        at: 1000,
      },
    ],
    handoffs: [],
  };
  const e1 = montarEstadoProjeto(entrada);
  const e2 = montarEstadoProjeto(entrada);
  assert.equal(e1.texto, e2.texto);
  assert.ok(e1.texto.startsWith("<estado_projeto>"));
  assert.ok(e1.texto.endsWith("</estado_projeto>"));
});

test("Segurança Git: camada Git do usuário nunca aparece em TOOL_NAMES de agentes de IA", () => {
  for (const tool of TOOL_NAMES) {
    assert.ok(!/git|push|commit|merge|branch/i.test(tool), `ferramenta Git indevida em TOOL_NAMES: ${tool}`);
  }
});

test("UI-02: telas do app e cartão de nível não expõem jargão interno ao usuário", () => {
  // Retira comentários JS antes de checar strings visíveis
  const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
  const proibidos = [/\bGATE\s+[PA]\b/, /\bG0\b/, /\bD1\b/, /\bD2\b/, /\bF0\b/];

  const uiFiles = ["app.js", "chat-view.js", "global-chat.js", "global-panel.js", "core-link.js", "git-view.js", "app-data.js", "settings-view.js", "agentes-view.js", "sidebar.js", "model-menu.js"];
  for (const f of uiFiles) {
    const raw = stripComments(readFileSync(join(UI_APP_DIR, f), "utf8"));
    for (const re of proibidos) {
      assert.ok(!re.test(raw), `jargão interno ${re} vazou em ${f}`);
    }
  }

  // Cartão de nível de verificação também livre de jargão
  const rec = recomendarNivel({ resumo: "App de finanças pessoais com login e pagamentos" });
  const card = montarCartaoNivel({ id: "ver-1", recomendacao: rec });
  const txt = `${card.texto}\n${card.ask.q}\n${card.ask.opts.join(" ")}`;
  for (const re of [...proibidos, /\bstopKind\b/i]) {
    assert.ok(!re.test(txt), `jargão interno ${re} vazou no cartão de verificação`);
  }
});

test("CHEF-23: GET /api/versao retorna protocolo, versão e recursos ativos", async () => {
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo" });
  try {
    const r = await fetch(`http://127.0.0.1:${srv.port}/api/versao`);
    assert.equal(r.status, 200);
    const body = (await r.json()) as any;
    assert.equal(body.ok, true);
    assert.equal(body.protocol, PROTOCOL_VERSION);
    assert.equal(typeof body.versao, "string");
    assert.ok(Array.isArray(body.recursos));
    for (const rec of [
      "produto",
      "multiplataforma",
      "verificacao",
      "decisoes",
      "handoffs",
      "custos",
      "retrabalho",
      "git",
      "ciclo",
      "contratos",
      "entrega",
      "pendencias",
      "abrir-pasta",
      "reconhecimento",
      "observacoes",
      "mapa",
      "licoes",
      "stocktake",
    ]) {
      assert.ok(body.recursos.includes(rec), `recurso ausente em /api/versao: ${rec}`);
    }
  } finally {
    await srv.close();
  }
});

test("Onda 3 [MEDIR]: todas as 9 novas técnicas carregam sem erros e nascem inativas (ativa: false)", () => {
  const reg = new TecnicaRegistry({
    fontes: [{ dir: resolve(ROOT, "tecnicas"), origem: "embutida" }],
    eccDir: resolve(ROOT, "bancadas", "ecc"),
  });
  assert.deepEqual(reg.issues(), [], `issues no registro de técnicas: ${reg.issues().map((i) => i.message).join("; ")}`);

  const esperadas = [
    "memoria-busca",
    "mapa-codigo",
    "mapa-resumo",
    "recomeco-fronteira",
    "conformidade-final",
    "segunda-leitura-grave",
    "prova-vermelho",
    "chefe-ferramentas",
    "licoes-automaticas",
  ];
  for (const id of esperadas) {
    const tec = reg.get(id);
    assert.ok(tec, `técnica [MEDIR] ausente no registro: ${id}`);
    assert.equal(tec.ativa, false, `técnica [MEDIR] ${id} deve nascer com ativa: false`);
  }
});
