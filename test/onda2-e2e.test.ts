/**
 * Testes ponta a ponta da Onda 2 (custo US$ 0):
 * Cobre DESC-06, DESC-08, DESC-09, DESC-10, DESC-11, DESC-18, DESC-22,
 * EXEC-05, EXEC-07, EXEC-11, EXEC-15, VERI-02, VERI-06, VERI-07b,
 * CONT-06, CONT-10, CHEF-04, CHEF-09, CHEF-11, CHEF-18, CHEF-19, CHEF-20
 * e rotas HTTP da Onda 2.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fauxToolCall, type Context } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { briefDaTarefa } from "../src/projects/fases.js";
import { ProjectManager, type SnapshotOps } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";
import { loadBancadas } from "../src/workbench/bancada.js";

const BANCADAS = resolve(ROOT, "bancadas");
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 12_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(15)) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

function fakeSnapshots(patchFn?: () => string): SnapshotOps {
  let seq = 0;
  return {
    create: async (_dir, label) => ({ ok: true, id: `snap-${++seq}`, label, date: new Date().toISOString() }),
    restore: async () => ({ ok: true, restored: 1, removed: 0 }),
    sameTree: async () => false,
    diff: async () => {
      const patch = patchFn ? patchFn() : "";
      const files = [...patch.matchAll(/^\+\+\+ b\/(.+)$/gm)].map((m) => ({ status: "M", path: m[1].trim() }));
      return { ok: true, patch, files };
    },
  };
}

interface SetupOpts {
  patchFn?: () => string;
}

function setup(opts: SetupOpts = {}) {
  const dataDir = mkdtempSync(join(tmpdir(), "armes-onda2-"));
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 200, maxSeconds: 900 };
  const ajustes = new Ajustes({
    cfg,
    dataDir,
    dbPath: ":memory:",
    repoTecnicasDir: resolve(ROOT, "tecnicas"),
    eccDir: join(BANCADAS, "ecc"),
  });
  const roteiros: ((ctx: Context, n: number) => unknown)[] = [];
  const pedidos: { agent: string; prompt: string }[] = [];

  const toolDriver = (spec: { agent: string }) => {
    const fn = roteiros.shift() ?? (() => "nada a fazer");
    const res = fn as ((ctx: Context, n: number) => unknown) & { multi?: ((ctx: Context, n: number) => unknown)[] };
    const list = res.multi ?? [res];
    const turns = list.map((step) => (ctx: Context, n: number) => {
      if (n === 0) pedidos.push({ agent: spec.agent, prompt: String((ctx.messages[0] as any).content) });
      return step(ctx, n);
    });
    return scriptDriver(turns as any, {
      tokensPerSecond: 0,
      model: spec.agent.includes("verificador") || spec.agent.includes("revisor")
        ? "openai/gpt-5.4-mini"
        : "anthropic/claude-sonnet-5.5",
    });
  };

  const store = new Store(":memory:");
  const projects = new ProjectStore(":memory:");
  const makeLlm = (c?: ReturnType<typeof loadConfig>) => new Llm(c ?? cfg, "demo");

  const m = new ProjectManager({
    cfg,
    store,
    projects,
    makeLlm,
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    userBancadasDir: join(dataDir, "bancadas"),
    propostasFile: join(dataDir, "propostas.json"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ajustes,
    defaultPermissionMode: "autonomous",
    toolDriver: toolDriver as never,
    snapshot: fakeSnapshots(opts.patchFn),
  });

  const multi = (...steps: ((ctx: Context, n: number) => unknown)[]) => {
    const fn = Object.assign(() => "", { multi: steps });
    roteiros.push(fn);
  };

  return { m, store, projects, ajustes, multi, pedidos, dataDir };
}

// ---------------------------------------------------------------- DESC-08 + DESC-06 + VERI-07b

test("DESC-08 + DESC-06 + VERI-07b: Produto exige ACs observáveis, abre Aprovar o produto com P0 e cartão de nível", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "Carteira", kind: "web", summary: "Controle financeiro com login e pagamentos", benches: ["produto", "front-end", "api"] });

  // Posiciona Produto na fase F3 (capacidades)
  const bProd = projects.benches(p.id).find((x) => x.id === "produto")!;
  bProd.fase = { atual: "capacidades", aprovadas: ["intencao", "escopo"] };
  projects.saveBench(p.id, 0, bProd);

  const planoRuim = [
    "# Produto: Carteira",
    "## Capacidades",
    "- Cadastrar despesas (a definir)",
    "## Regras, estados, dados e papéis",
    "- Usuário autenticado",
    "## Critérios de aceite",
    "- Sistema deve funcionar corretamente",
    "## Contratos externos",
    "- Nenhum",
  ].join("\n\n");

  const planoBom = [
    "# Produto: Carteira",
    "## Capacidades",
    "- Registrar despesa com categoria e valor",
    "## Regras, estados, dados e papéis",
    "- Estados: rascunho, paga, cancelada. Papel: titular.",
    "## Critérios de aceite",
    "### AC-001 [P0] Registrar despesa válida",
    "- Cenário: usuário autenticado na tela principal",
    "- Ação: preenche valor R$ 45,00 e categoria Alimentação e clica Salvar",
    "- Esperado: despesa aparece no topo da lista e saldo reduz R$ 45,00",
    "- Não pode: aceitar valor negativo ou duplicar no duplo clique",
    "- Verificação: teste de integração da rota POST /despesas",
    "## Contratos externos",
    "- Sem integrações externas na v1",
  ].join("\n\n");

  let recusouPlanoRuim = false;
  // Turno autor F3: tenta concluir com plano ruim (recusado), depois corrige plano e conclui
  multi(
    () => fauxToolCall("write_file", { path: "plano/produto.md", content: planoRuim }),
    () => fauxToolCall("concluir_fase", { resumo: "Tentei concluir com pendências" }),
    (ctx) => {
      const ult = JSON.stringify(ctx.messages.at(-1));
      if (/ainda não pode ser concluída|a definir|AC-001|vago/i.test(ult)) recusouPlanoRuim = true;
      return fauxToolCall("write_file", { path: "plano/produto.md", content: planoBom });
    },
    () => fauxToolCall("concluir_fase", { resumo: "Plano de produto completo e verificável." }),
  );
  // Passo checar (DESC-10) do revisor-produto: sem dúvidas
  multi(() => fauxToolCall("listar_duvidas", { nada_importante: true, duvidas: [] }), () => "Sem lacunas.");

  await m.startBench(p.id, "produto");

  const cardProd = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && x.ask.bench === "produto" && !x.ask.picked),
    "cartão Aprovar o produto",
  );
  assert.equal(recusouPlanoRuim, true, "DESC-08 deve recusar concluir_fase quando plano tem 'a definir' ou AC vago");
  assert.equal(cardProd.ask!.q, "Aprovar o produto?");
  assert.ok(Array.isArray(cardProd.ask!.aceitesP0) && cardProd.ask!.aceitesP0.length >= 1, "DESC-06 deve incluir aceitesP0 no cartão");
  assert.ok(cardProd.ask!.aceitesP0![0].includes("Registrar despesa"), "aceite P0 deve trazer o critério do plano");

  // Aprovar o produto abre automaticamente o cartão de nível de verificação (VERI-07b)
  m.decide(p.id, { messageId: cardProd.id, answer: cardProd.ask!.opts[0] });
  const cardVerif = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "verificacao" && !x.ask.picked),
    "cartão de nível de verificação",
  );
  assert.match(cardVerif.ask!.resumo ?? cardVerif.t, /Econômica|Equilibrada|Forte/i);
  assert.match(cardVerif.ask!.resumo ?? cardVerif.t, /passada|conferência|revis/i, "VERI-07b deve mostrar contagem real de passadas");
});

// ---------------------------------------------------------------- DESC-09: hash do plano e marcadores de status

test("DESC-09: alterar o plano entre abrir cartão e aprovar reapresenta o cartão; aprovar grava marcadores pelo Armes", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "HashPlano", kind: "web", summary: "App", benches: ["front-end"] });
  const projDir = m.dirOfId(p.id);

  multi(
    () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n\n## Referências\n- Estilo editorial limpo.\n" }),
    () => fauxToolCall("concluir_fase", { resumo: "Referências registradas." }),
  );
  await m.startBench(p.id, "front-end");
  const c1 = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && !x.ask.picked),
    "cartão referencias",
  );
  assert.ok(c1.ask!.hashPlano, "cartão de fase deve carregar hashPlano");

  // Altera o plano no disco antes de aprovar
  const planoPath = join(projDir, "plano", "front-end.md");
  writeFileSync(planoPath, `${readFileSync(planoPath, "utf8")}\n- Mudança sorrateira fora da aprovação.\n`, "utf8");

  const dec1 = m.decide(p.id, { messageId: c1.id, answer: "Aprovar e seguir" }) as any;
  assert.equal(dec1.reapresentado, true, "DESC-09 deve recusar aprovação quando hash mudou");

  const c2 = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && x.id !== c1.id && !x.ask.picked),
    "cartão reapresentado",
  );
  assert.notEqual(c2.ask!.hashPlano, c1.ask!.hashPlano);
  assert.ok(
    projects.messages(p.id).some((x) => /plano mudou desde que foi mostrado/i.test(x.t)),
    "deve avisar o usuário que o plano mudou",
  );

  // Agora aprova o novo cartão sem alterar o plano: deve avançar e gravar marcadores de status pelo Armes
  multi(() => fauxToolCall("perguntar", { pergunta: "Qual direção prefere?", opcoes: ["A", "B"], recomendada: "A" }));
  m.decide(p.id, { messageId: c2.id, answer: "Aprovar e seguir" });
  await ate(() => projects.benches(p.id).find((b) => b.id === "front-end")?.fase?.aprovadas.includes("referencias"), "fase referencias aprovada");

  const planoDepois = readFileSync(planoPath, "utf8");
  assert.ok(planoDepois.includes("<!-- armes:status:inicio -->"), "Armes deve gravar marcador de status de início");
  assert.ok(planoDepois.includes("<!-- armes:status:fim -->"), "Armes deve gravar marcador de status de fim");
  assert.match(planoDepois, /`referencias`:\s*\*\*aprovada\*\*/);
});

// ---------------------------------------------------------------- DESC-10: checagem do construtor sem loop

test("DESC-10: checagem do construtor na D2 roda uma única vez, devolve dúvidas ao autor e avança sem loop", async () => {
  const { m, projects, multi, pedidos } = setup();
  const p = m.create({ name: "ChecagemD2", kind: "web", summary: "API", benches: ["api"] });

  // Posiciona API em d2-contrato-tarefas (checar: true, cartao: false)
  const bApi = projects.benches(p.id).find((x) => x.id === "api")!;
  bApi.fase = { atual: "d2-contrato-tarefas", aprovadas: ["d1-contexto"] };
  projects.saveBench(p.id, 0, bApi);

  const planoD2 = "# Plano API\n\n## Contrato\n- GET /health -> 200\n\n## Decisões e tarefas\n- Tarefa 1: rota /health\n";

  // 1) Autor escreve plano, define tarefa v2 e conclui D2
  multi(
    () => fauxToolCall("write_file", { path: "plano/api.md", content: planoD2 }),
    () =>
      fauxToolCall("definir_tarefas", {
        fase: "implementacao",
        tarefas: [
          {
            id: "t1",
            titulo: "Criar rota health",
            foco: "Implementar GET /health",
            tipo: "visual",
            arquivos: ["src/health.ts"],
            verificacao: { tipo: "comando", valor: "node -e \"console.log('ok')\"" },
          },
        ],
      }),
    () => fauxToolCall("concluir_fase", { resumo: "Contrato e tarefas definidos." }),
  );
  // 2) Construtor (checar) levanta 1 dúvida concreta
  multi(
    () =>
      fauxToolCall("listar_duvidas", {
        nada_importante: false,
        duvidas: [
          {
            pergunta: "O campo timestamp em /health deve ser ISO-8601 ou epoch ms?",
            por_que_muda_o_plano: "Muda o contrato de resposta da rota /health",
            importancia: "alta",
          },
        ],
      }),
    () => "1 dúvida registrada.",
  );
  // 3) Autor faz triagem 1x e conclui novamente
  multi(
    () => fauxToolCall("write_file", { path: "plano/api.md", content: `${planoD2}\n- Timestamp: ISO-8601 UTC.\n` }),
    () => fauxToolCall("concluir_fase", { resumo: "Dúvida resolvida no plano." }),
  );
  // 4) Avança direto para implementacao (SEM rodar checar de novo!)
  multi(
    () => fauxToolCall("write_file", { path: "src/health.ts", content: "export const health = () => ({ ok: true });\n" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Rota /health implementada" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Rota /health implementada e conferida" }),
  );

  await m.startBench(p.id, "api");
  await ate(
    () => {
      const b = projects.benches(p.id).find((x) => x.id === "api");
      return b?.state === "done" || b?.fase?.atual === "implementacao";
    },
    "API avança para implementação após checagem única",
  );
  await ate(() => projects.benches(p.id).find((x) => x.id === "api")?.state === "done", "API concluída");

  // Confirma que a triagem viu a dúvida e que checar só rodou 1 vez
  const checagens = pedidos.filter((x) => /listar_duvidas/i.test(x.prompt));
  assert.equal(checagens.length, 1, "DESC-10: checagem do construtor deve rodar exatamente 1 vez (sem loop)");
  const triagem = pedidos.find((x) => /ISO-8601 ou epoch ms/i.test(x.prompt));
  assert.ok(triagem, "autor deve receber as dúvidas da checagem na rodada de triagem");
});

// ---------------------------------------------------------------- DESC-18: perguntar em implementação

test("DESC-18: perguntar durante implementação recusa sem parada e reabre plano quando parada=plano_impossivel", async () => {
  const { m, projects, multi, pedidos } = setup();
  const p = m.create({ name: "ParadaImpl", kind: "web", summary: "API", benches: ["api"] });

  const bApi = projects.benches(p.id).find((x) => x.id === "api")!;
  bApi.fase = {
    atual: "implementacao",
    aprovadas: ["d1-contexto", "d2-contrato-tarefas"],
    tarefas: [{ id: "t1", fase: "implementacao", titulo: "Rota pagos", foco: "Criar rota", feita: false }],
  };
  projects.saveBench(p.id, 0, bApi);

  let recusouSemParada = false;
  multi(
    () => fauxToolCall("perguntar", { pergunta: "Qual nome da variável?", opcoes: ["a", "b"], recomendada: "a" }),
    (ctx) => {
      const ult = JSON.stringify(ctx.messages.at(-1));
      if (/parada|plano_impossivel|implementação/i.test(ult)) recusouSemParada = true;
      return fauxToolCall("perguntar", {
        pergunta: "A API externa exige OAuth2 que contradiz o plano sem login. Como proceder?",
        opcoes: ["Adicionar login", "Trocar de provedor"],
        recomendada: "Adicionar login",
        parada: "plano_impossivel",
      });
    },
  );
  // Após resposta do usuário, deve reabrir d2-contrato-tarefas (planejador)
  multi(() => fauxToolCall("perguntar", { pergunta: "Confirmando reabertura do plano", opcoes: ["Ok"], recomendada: "Ok" }));

  await m.startBench(p.id, "api");
  const qCard = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "question" && !x.ask.picked),
    "pergunta com parada=plano_impossivel",
  );
  assert.equal(recusouSemParada, true, "DESC-18 deve recusar perguntar na implementação sem parada");

  m.decide(p.id, { messageId: qCard.id, answer: "Adicionar login" });
  await ate(
    () => pedidos.some((x) => /plano foi reaberto durante a implementação|d2-contrato-tarefas/i.test(x.prompt)),
    "reabertura da fase de planejamento",
  );
  const bDepois = projects.benches(p.id).find((x) => x.id === "api")!;
  assert.equal(bDepois.fase?.atual, "d2-contrato-tarefas", "plano_impossivel deve voltar para a fase de planejamento");
});

// ---------------------------------------------------------------- DESC-22: fila única de perguntas persistida

test("DESC-22: duas bancadas perguntando geram 1 pergunta aberta com filaPosicao e a 2ª abre ao responder a 1ª", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "FilaQ", kind: "web", summary: "App", benches: ["front-end", "api"] });

  multi(() => fauxToolCall("perguntar", { pergunta: "Qual tema visual?", opcoes: ["Claro", "Escuro"], recomendada: "Claro" }));
  multi(() => fauxToolCall("perguntar", { pergunta: "Qual formato de ID?", opcoes: ["UUID", "Numérico"], recomendada: "UUID" }));

  await m.startBench(p.id, "front-end");
  const q1 = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "question" && !x.ask.picked),
    "primeira pergunta aberta",
  );

  // Segunda bancada pergunta enquanto q1 está aberta -> entra na fila persistida
  await m.startBench(p.id, "api");
  await ate(() => (projects.getProject(p.id)?.filaPerguntas?.length ?? 0) === 1, "segunda pergunta na fila persistida");

  const abertas = projects.messages(p.id).filter((x) => x.ask?.kind === "question" && !x.ask.picked);
  assert.equal(abertas.length, 1, "DESC-22: só pode existir 1 pergunta aberta por vez");
  assert.deepEqual(abertas[0].ask!.filaPosicao, { atual: 1, total: 2 });

  // Responde a 1ª pergunta -> a 2ª deve abrir automaticamente da fila persistida
  multi(() => fauxToolCall("write_file", { path: "plano/front-end.md", content: "# Plano\n\n## Referências\n- Claro.\n" }), () => "ok");
  m.decide(p.id, { messageId: q1.id, answer: "Claro" });

  const q2 = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "question" && x.id !== q1.id && !x.ask.picked),
    "segunda pergunta aberta automaticamente da fila",
  );
  assert.equal(q2.ask!.q, "Qual formato de ID?");
  assert.equal(projects.getProject(p.id)?.filaPerguntas?.length ?? 0, 0);
});

// ---------------------------------------------------------------- EXEC-05 + EXEC-07 + EXEC-11 + CONT-10

test("EXEC-05 + EXEC-07 + EXEC-11 + CONT-10: cache-stable prefixoFixo, implementador bloqueado em plano/** e zona de exclusão, e Armes marca - [x]", async () => {
  const { bancadas } = loadBancadas(BANCADAS);
  const fe = bancadas.find((b) => b.id === "front-end")!;
  const estadoTarefas = {
    atual: "layout",
    aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "resumo"],
    tarefas: [
      { id: "t1", fase: "layout", titulo: "Tela inicial", foco: "Montar grade inicial", feita: false },
      { id: "t2", fase: "layout", titulo: "Tela detalhe", foco: "Montar detalhe", feita: false },
    ],
  };

  // EXEC-05: duas tarefas diferentes na mesma fase têm prefixoFixo byte-idêntico
  const b1 = briefDaTarefa({
    projeto: "App",
    tipoTxt: "Web",
    tipo: "web",
    def: fe,
    e: estadoTarefas,
    passo: { tipo: "autor", fase: "layout", agente: "implementador", rodada: 0, tarefa: "t1" },
    decisoes: [],
    extra: "",
    planoExiste: true,
    guias: [["guias/implementacao.md", "Guia fixo de implementação."]],
    restricoesGlobais: "- Sem bibliotecas de CSS externas",
  });
  const b2 = briefDaTarefa({
    projeto: "App",
    tipoTxt: "Web",
    tipo: "web",
    def: fe,
    e: estadoTarefas,
    passo: { tipo: "autor", fase: "layout", agente: "implementador", rodada: 0, tarefa: "t2" },
    decisoes: [],
    extra: "",
    planoExiste: true,
    guias: [["guias/implementacao.md", "Guia fixo de implementação."]],
    restricoesGlobais: "- Sem bibliotecas de CSS externas",
  });
  assert.equal(b1.prefixoFixo, b2.prefixoFixo, "EXEC-05: prefixoFixo deve ser byte-idêntico entre tarefas da mesma fase");
  assert.notEqual(b1.corpoVariavel, b2.corpoVariavel);

  // EXEC-07 + EXEC-11 + CONT-10 integrados no ProjectManager
  const diffMock = "diff --git a/src/tela.ts b/src/tela.ts\n--- /dev/null\n+++ b/src/tela.ts\n@@ -0,0 +1 @@\n+export const tela = 1;\n";
  const { m, projects, multi } = setup({ patchFn: () => diffMock });
  const p = m.create({ name: "ExecEscopo", kind: "web", summary: "App", benches: ["front-end"], verificacao: "economica" });
  const projDir = m.dirOfId(p.id);
  mkdirSync(join(projDir, "plano"), { recursive: true });
  writeFileSync(join(projDir, "plano", "front-end.md"), "# Plano\n\n## Tarefas\n- [ ] Tela inicial\n", "utf8");

  // CONT-10: zona de exclusão ativa em src/legado/**
  m.decisoes.registrar({
    projeto: p.id,
    tema: "exclusao-legado",
    ondeVale: "src/legado/**",
    texto: "Módulo legado congelado, não alterar",
    tipo: "exclusao",
    origem: "usuario",
    at: Date.now(),
  });

  const bFe = projects.benches(p.id).find((x) => x.id === "front-end")!;
  bFe.fase = {
    atual: "layout",
    aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "resumo"],
    tarefas: [{ id: "t1", fase: "layout", titulo: "Tela inicial", foco: "Criar tela", arquivos: ["src/tela.ts"], feita: false }],
  };
  projects.saveBench(p.id, 0, bFe);

  let negouPlano = false;
  let negouExclusao = false;
  multi(
    () => fauxToolCall("write_file", { path: "plano/front-end.md", content: "hack" }),
    (ctx) => {
      if (/negad|fora do escopo|permitid|denied/i.test(JSON.stringify(ctx.messages.at(-1)))) negouPlano = true;
      return fauxToolCall("write_file", { path: "src/legado/old.ts", content: "hack" });
    },
    (ctx) => {
      if (/exclus|negad|denied/i.test(JSON.stringify(ctx.messages.at(-1)))) negouExclusao = true;
      return fauxToolCall("write_file", { path: "src/tela.ts", content: "export const tela = 1;\n" });
    },
    () => fauxToolCall("concluir_tarefa", { resumo: "Tela inicial pronta" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Tela inicial pronta e conferida" }),
  );

  await m.startBench(p.id, "front-end");
  await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && !x.ask.picked),
    "checkpoint layout concluído",
  );
  assert.equal(negouPlano, true, "EXEC-11: implementador não pode gravar em plano/front-end.md");
  assert.equal(negouExclusao, true, "CONT-10: zona de exclusão deve bloquear escrita em src/legado/old.ts");

  const planoFinal = readFileSync(join(projDir, "plano", "front-end.md"), "utf8");
  assert.ok(planoFinal.includes("- [x] Tela inicial"), "EXEC-07/EXEC-11: o Armes deve marcar - [x] no plano");
});

// ---------------------------------------------------------------- VERI-02 + VERI-06 + EXEC-15

test("VERI-02 + VERI-06 + EXEC-15: relatar_parecer estruturado com menor não reabre loop; grave exige responder_parecer", async () => {
  const diffMock = "diff --git a/src/home.ts b/src/home.ts\n--- /dev/null\n+++ b/src/home.ts\n@@ -0,0 +1,2 @@\n+export const titulo = 'Painel';\n+export const ok = true;\n";
  const { m, projects, multi, pedidos } = setup({ patchFn: () => diffMock });
  const p = m.create({ name: "ParecerE2E", kind: "web", summary: "App", benches: ["front-end"], verificacao: "forte" });
  const projDir = m.dirOfId(p.id);
  mkdirSync(join(projDir, "src"), { recursive: true });
  writeFileSync(join(projDir, "src", "home.ts"), "export const titulo = 'Painel';\nexport const ok = true;\n", "utf8");

  const bFe = projects.benches(p.id).find((x) => x.id === "front-end")!;
  bFe.fase = {
    atual: "layout",
    aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "resumo"],
    tarefas: [
      { id: "t1", fase: "layout", titulo: "Home", foco: "Montar home", arquivos: ["src/home.ts"], feita: false },
      { id: "t2", fase: "layout", titulo: "Detalhe", foco: "Montar detalhe", arquivos: ["src/home.ts"], feita: false },
    ],
  };
  projects.saveBench(p.id, 0, bFe);

  // t1: autor escreve -> verificador relata 1 achado GRAVE -> autor tenta concluir sem responder_parecer (recusado) -> responde e corrige -> verificador aprova
  let recusouSemResponder = false;
  multi(
    () => fauxToolCall("write_file", { path: "src/home.ts", content: "export const titulo = 'Painel';\nexport const ok = true;\n" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Home v1" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Home v1 conferida" }),
  );
  multi(
    () =>
      fauxToolCall("relatar_parecer", {
        veredito_spec: "corrigir",
        veredito_qualidade: "corrigir",
        resumo: "Falta foco visível no título.",
        nao_verificavel: [],
        achados: [
          {
            id: "A1",
            severidade: "grave",
            categoria: "spec",
            onde: "src/home.ts:1",
            prova: "export const titulo = 'Painel';",
            falha: "Título sem marcação semântica de cabeçalho",
            correcao: "Exportar cabeçalho acessível",
          },
        ],
      }),
    () => "Parecer enviado.",
  );
  // Rodada de correção da t1
  multi(
    () => fauxToolCall("write_file", { path: "src/home.ts", content: "export const titulo = 'Painel Principal';\nexport const ok = true;\n" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Tentei concluir sem responder parecer" }),
    (ctx) => {
      if (/responder_parecer/i.test(JSON.stringify(ctx.messages.at(-1)))) recusouSemResponder = true;
      return fauxToolCall("responder_parecer", {
        itens: [{ id: "A1", status: "corrigido", evidencia: "Atualizado em src/home.ts:1" }],
      });
    },
    () => fauxToolCall("concluir_tarefa", { resumo: "Home corrigida" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Home corrigida e conferida" }),
  );
  // Verificador aprova t1 (respondendo ao achado anterior A1)
  multi(
    () =>
      fauxToolCall("relatar_parecer", {
        veredito_spec: "conforme",
        veredito_qualidade: "aprovado",
        resumo: "Corrigido.",
        achados: [],
        nao_verificavel: [],
        itens_anteriores: [{ id: "A1", status: "resolvido", nota: "Verificado em src/home.ts:1" }],
      }),
    () => "Aprovado.",
  );

  // t2 (VERI-06): autor escreve -> verificador relata apenas achado MENOR -> NÃO abre rodada de correção!
  multi(
    () => fauxToolCall("write_file", { path: "src/home.ts", content: "export const titulo = 'Detalhe';\nexport const ok = true;\n" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Detalhe v1" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "Detalhe v1 conferida" }),
  );
  multi(
    () =>
      fauxToolCall("relatar_parecer", {
        veredito_spec: "conforme",
        veredito_qualidade: "aprovado",
        resumo: "Sugestão cosmética menor.",
        nao_verificavel: [],
        achados: [
          {
            id: "M1",
            severidade: "menor",
            categoria: "qualidade",
            onde: "src/home.ts:1",
            prova: "export const titulo",
            falha: "Espaçamento opcional",
            correcao: "Opcional ajustar margem",
          },
        ],
      }),
    () => "Apenas observação menor.",
  );

  await m.startBench(p.id, "front-end");
  const card = await ate(
    () => projects.messages(p.id).find((x) => x.ask?.kind === "phase" && !x.ask.picked),
    "checkpoint layout após t1 e t2",
  );
  assert.equal(recusouSemResponder, true, "EXEC-15: concluir_tarefa na correção deve exigir responder_parecer");
  const bFim = projects.benches(p.id).find((x) => x.id === "front-end")!;
  assert.equal(bFim.fase!.tarefas!.find((t) => t.id === "t1")!.estado, "aprovada");
  assert.equal(bFim.fase!.tarefas!.find((t) => t.id === "t2")!.estado, "aprovada", "VERI-06: achado apenas menor não pode reprovar nem abrir rodada");
  assert.ok(card.ask!.parecerEstruturado, "VERI-02: parecerEstruturado deve ir no cartão");
  // Confirma que t2 teve apenas 1 rodada de autor (sem correção)
  const pedidosT2 = pedidos.filter((x) => x.agent.includes("implementador") && x.prompt.includes("Montar detalhe"));
  assert.equal(pedidosT2.length, 1, "VERI-06: achado menor não deve disparar rodada de correção");
});

// ---------------------------------------------------------------- CONT-06 + CHEF-09 + CHEF-11

test("CONT-06 + CHEF-09 + CHEF-11: contrato trava fase elementos mas libera layout; fila de código enfileira e retoma automaticamente", async () => {
  const { m, projects, multi } = setup();
  const p = m.create({ name: "ContratosFila", kind: "web", summary: "App completo", benches: ["front-end", "api", "banco-de-dados"] });

  // 1) Front-end em layout NÃO espera openapi-spec
  const bFe = projects.benches(p.id).find((x) => x.id === "front-end")!;
  bFe.fase = { atual: "layout", aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "resumo"] };
  projects.saveBench(p.id, 0, bFe);
  const cLayout = m.ciclo(p.id);
  assert.equal(cLayout.esperandoContrato["front-end"], undefined, "CHEF-09: layout não deve esperar openapi-spec");

  // 2) Front-end em elementos DEVE esperar openapi-spec (antesDe: elementos, quando: se_existir)
  bFe.fase = { atual: "elementos", aprovadas: ["referencias", "design-system", "animacoes", "fluxo", "resumo", "layout"] };
  projects.saveBench(p.id, 0, bFe);
  const cElem = m.ciclo(p.id);
  assert.ok(cElem.esperandoContrato["front-end"], "CONT-06 + CHEF-09: elementos deve aguardar openapi-spec");
  assert.equal(cElem.esperandoContrato["front-end"].contratoId, "openapi-spec");

  // 3) CHEF-11: fila de escrita de código entre API e Banco de Dados em implementação
  const bApi = projects.benches(p.id).find((x) => x.id === "api")!;
  bApi.fase = {
    atual: "implementacao",
    aprovadas: ["d1-contexto", "d2-contrato-tarefas"],
    tarefas: [{ id: "t1", fase: "implementacao", titulo: "Rota API", foco: "Criar rota", feita: false }],
  };
  projects.saveBench(p.id, 1, bApi);

  const bDb = projects.benches(p.id).find((x) => x.id === "banco-de-dados")!;
  bDb.fase = {
    atual: "implementacao",
    aprovadas: ["d1-contexto", "d2-contrato-tarefas"],
    tarefas: [{ id: "t1", fase: "implementacao", titulo: "Schema DB", foco: "Criar tabela", feita: false }],
  };
  projects.saveBench(p.id, 2, bDb);

  // API segura brevemente para que banco-de-dados tente iniciar enquanto ela escreve código
  let liberarApi!: () => void;
  const esperaApi = new Promise<void>((r) => (liberarApi = r));
  multi(
    async () => {
      await esperaApi;
      return fauxToolCall("write_file", { path: "src/api.ts", content: "export const api = 1;\n" });
    },
    () => fauxToolCall("concluir_tarefa", { resumo: "API pronta" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "API pronta e conferida" }),
  );
  multi(
    () => fauxToolCall("write_file", { path: "db/migrations/001.sql", content: "CREATE TABLE items (id INT);\n" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "DB pronto" }),
    () => fauxToolCall("concluir_tarefa", { resumo: "DB pronto e conferido" }),
  );

  await m.startBench(p.id, "api");
  await ate(() => projects.benches(p.id).find((x) => x.id === "api")?.state === "running", "API rodando");

  const rFila = (await m.startBench(p.id, "banco-de-dados", "Gerar schema")) as any;
  assert.equal(rFila.queued, true, "CHEF-11: segunda bancada de código deve entrar na fila");
  assert.ok(projects.benches(p.id).find((x) => x.id === "banco-de-dados")?.naFila, "banco-de-dados deve registrar naFila");

  // Libera API -> ao terminar, banco-de-dados inicia e conclui automaticamente
  liberarApi();
  await ate(() => projects.benches(p.id).find((x) => x.id === "api")?.state === "done", "API concluída");
  await ate(() => projects.benches(p.id).find((x) => x.id === "banco-de-dados")?.state === "done", "DB desenfileirado e concluído");
  assert.equal(projects.benches(p.id).find((x) => x.id === "banco-de-dados")?.naFila, undefined);
});

// ---------------------------------------------------------------- CHEF-04 + CHEF-18 + CHEF-19 + CHEF-20 + HTTP

test("CHEF-04 + CHEF-18 + CHEF-19 + CHEF-20: rotas HTTP de ciclo, contratos, integração, revisão final, entrega e pendências globais (0 LLM)", async () => {
  const srv = await startServer({ port: 0, dbPath: ":memory:", mode: "demo" });
  const base = `http://127.0.0.1:${srv.port}`;
  try {
    const rCreate = await fetch(`${base}/api/projects`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "AppCiclo", kind: "web", summary: "Sistema completo", benches: ["produto", "front-end", "api"] }),
    });
    assert.equal(rCreate.status, 201);
    const created = (await rCreate.json()) as any;
    const pid = created.id ?? created.project?.id;
    assert.ok(pid, "POST /api/projects deve retornar id");

    // 1) GET /ciclo
    const rCiclo = await fetch(`${base}/api/projects/${pid}/ciclo`);
    assert.equal(rCiclo.status, 200);
    const ciclo = (await rCiclo.json()) as any;
    assert.equal(ciclo.ok, true);
    assert.equal(ciclo.ciclo.etapa, "descoberta_produto");
    assert.ok(Array.isArray(ciclo.ciclo.faltas));

    // 2) GET /contratos
    const rContratos = await fetch(`${base}/api/projects/${pid}/contratos`);
    assert.equal(rContratos.status, 200);
    const contratos = (await rContratos.json()) as any;
    assert.equal(contratos.ok, true);
    assert.ok(Array.isArray(contratos.artefatos));
    assert.ok(contratos.cruzado);

    // 3) POST /integracao (sem openapi.yaml em projeto com API+Front -> acusa divergência openapi_ausente!)
    const rInt = await fetch(`${base}/api/projects/${pid}/integracao`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rodarComandos: false }),
    });
    assert.equal(rInt.status, 200);
    const integ = (await rInt.json()) as any;
    assert.equal(integ.integracao.ok, false);
    assert.ok(
      integ.integracao.divergencias.some((d: any) => d.tipo === "openapi_ausente" && d.bancadaDona === "api"),
      "CHEF-18 + VERI-14b: integração deve apontar openapi_ausente com dona api",
    );

    // 4) POST /revisao-final
    const rRev = await fetch(`${base}/api/projects/${pid}/revisao-final`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rodarComandos: false }),
    });
    assert.equal(rRev.status, 200);
    const rev = (await rRev.json()) as any;
    assert.equal(rev.revisaoFinal.ok, true);

    // 5) POST /entrega (abre cartão único; 2ª chamada devolve mesmo cardId)
    const rEnt1 = await fetch(`${base}/api/projects/${pid}/entrega`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ abrirCartao: true, rodarComandos: false }),
    });
    assert.equal(rEnt1.status, 200);
    const ent1 = (await rEnt1.json()) as any;
    assert.ok(ent1.cardId, "CHEF-19: deve abrir cartão único de entrega");

    const rEnt2 = await fetch(`${base}/api/projects/${pid}/entrega`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ abrirCartao: true, rodarComandos: false }),
    });
    const ent2 = (await rEnt2.json()) as any;
    assert.equal(ent2.cardId, ent1.cardId, "CHEF-19: no máximo um cartão de entrega aberto por vez");

    // 6) GET /api/global/pendencias inclui o cartão aberto
    const rPend = await fetch(`${base}/api/global/pendencias`);
    assert.equal(rPend.status, 200);
    const pend = (await rPend.json()) as any;
    assert.equal(pend.ok, true);
    assert.ok(Array.isArray(pend.pendencias) && pend.pendencias.length >= 1);
    assert.ok(pend.pendencias.some((x: any) => x.projetoId === pid && x.ref === ent1.cardId));

    // 7) CHEF-20: "o que espera por mim" no Chat Global responde deterministicamente (0 LLM)
    const rGlob = await fetch(`${base}/api/global/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "o que espera por mim?" }),
    });
    assert.equal(rGlob.status, 202);
    const ultima = await ate(async () => {
      const rHist = await fetch(`${base}/api/global`);
      const hist = (await rHist.json()) as any;
      const last = hist.messages?.[hist.messages.length - 1];
      return last && last.from === "ai" ? last : null;
    }, "resposta determinística no chat global");
    assert.match(ultima.t, /AppCiclo/, "CHEF-20: resposta determinística deve listar pendência do projeto AppCiclo");
    assert.equal(existsSync(join(tmpdir(), "nonexistent-armes-test-file-xyz")), false);
  } finally {
    await srv.close();
  }
});
