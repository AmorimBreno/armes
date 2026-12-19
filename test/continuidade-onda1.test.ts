/**
 * Testes unitários e de persistência (US$ 0) da Trilha 1C — Continuidade:
 * - CONT-03 + DESC-04 (`src/projects/decisoes.ts`)
 * - CONT-04 + CONT-05 (`src/projects/handoff.ts`)
 * - CONT-02 (`src/projects/estado-projeto.ts`)
 * - CONT-21 + INC-49 (`src/projects/migracoes.ts`)
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import {
  carregarTemas,
  DecisoesStore,
  MARCADORES_PLANO,
  removerMarcadoresDoDiff,
  resolverTema,
  sincronizarSecoesNoPlano,
  type RegistroDecisao,
} from "../src/projects/decisoes.js";
import { montarEstadoProjeto, ORCAMENTO_ESTADO_PADRAO } from "../src/projects/estado-projeto.js";
import {
  avaliarPortaoEncadeamento,
  HandoffStore,
  renderizarHandoffMarkdown,
  validarHandoff,
  type HandoffRegistro,
} from "../src/projects/handoff.js";
import {
  MENSAGEM_PRE_PRODUTO,
  migrarDecisoesLegadas,
  migrarEstadoFasesLegado,
  migrarPlanoLegado,
  planoDe,
  precisaAvisoPreProduto,
} from "../src/projects/migracoes.js";

function criarDbMemoria(): DatabaseSync {
  return new DatabaseSync(":memory:");
}

function criarTempDir(prefixo: string): string {
  return mkdtempSync(join(tmpdir(), prefixo));
}

// ---------------------------------------------------------------- CONT-03 + DESC-04: catálogo de temas

test("CONT-03: carregarTemas usa fallback embutido quando temas.yaml não existe e lê YAML customizado quando existe", () => {
  const dirVazio = criarTempDir("armes-temas-vazio-");
  try {
    const fallback = carregarTemas(dirVazio);
    assert.equal(fallback.origem, "embutido");
    assert.ok(fallback.temas.length >= 15);
    assert.ok(fallback.temas.some((t) => t.id === "autenticacao"));
    assert.ok(fallback.temas.some((t) => t.id === "geral"));

    mkdirSync(join(dirVazio, "bancadas", "_base"), { recursive: true });
    const yamlPath = join(dirVazio, "bancadas", "_base", "temas.yaml");
    writeFileSync(
      yamlPath,
      [
        "temas:",
        "  - id: autenticacao",
        "    nome: Autenticação",
        "    sinonimos: [login, contas]",
        "  - id: cobranca",
        "    nome: Cobrança e planos",
        "    sinonimos: [billing, pagamentos]",
      ].join("\n"),
      "utf8",
    );

    const carregado = carregarTemas(dirVazio);
    assert.equal(carregado.origem, yamlPath);
    assert.deepEqual(
      carregado.temas.map((t) => t.id),
      ["autenticacao", "cobranca"],
    );
  } finally {
    rmSync(dirVazio, { recursive: true, force: true });
  }
});

test("CONT-03: resolverTema aceita id exato, rejeita sinônimo e tema parecido com sugestão e recusa desconhecido", () => {
  const cat = carregarTemas(join(tmpdir(), "diretorio-que-nao-existe-armes"));

  // Id exato (incluindo variante com acento/maiúsculas)
  assert.deepEqual(resolverTema("autenticacao", cat), { ok: true, id: "autenticacao" });
  assert.deepEqual(resolverTema("Autenticação", cat), { ok: true, id: "autenticacao" });

  // Sinônimos rejeitados com sugestão canônica
  const sinLogin = resolverTema("login", cat);
  assert.equal(sinLogin.ok, false);
  if (!sinLogin.ok) {
    assert.equal(sinLogin.sugestao, "autenticacao");
    assert.match(sinLogin.motivo, /autenticacao/);
  }

  const sinContas = resolverTema("contas", cat);
  assert.equal(sinContas.ok, false);
  if (!sinContas.ok) assert.equal(sinContas.sugestao, "autenticacao");

  // Modo opcional aceitarSinonimos canonicaliza
  assert.deepEqual(resolverTema("login", cat, { aceitarSinonimos: true }), { ok: true, id: "autenticacao" });

  // Tema parecido por distância de edição (typo)
  const typo = resolverTema("autenticaco", cat);
  assert.equal(typo.ok, false);
  if (!typo.ok) assert.equal(typo.sugestao, "autenticacao");

  // Tema parecido por overlap de tokens
  const overlap = resolverTema("fuso-horario", cat);
  assert.equal(overlap.ok, false);
  if (!overlap.ok) assert.equal(overlap.sugestao, "moeda-fuso");

  const overlapLogin = resolverTema("sistema-de-login", cat);
  assert.equal(overlapLogin.ok, false);
  if (!overlapLogin.ok) assert.equal(overlapLogin.sugestao, "autenticacao");

  // Completamente desconhecido (sem sugestão)
  const desconhecido = resolverTema("astronomia-quantica", cat);
  assert.equal(desconhecido.ok, false);
  if (!desconhecido.ok) assert.equal(desconhecido.sugestao, undefined);

  // Vazio
  const vazio = resolverTema("   ", cat);
  assert.equal(vazio.ok, false);
});

// ---------------------------------------------------------------- CONT-03 + DESC-04: DecisoesStore

test("CONT-03: DecisoesStore gera IDs sequenciais por projeto, substitui no mesmo tema e marca precisa_confirmar", () => {
  const db = criarDbMemoria();
  try {
    // Criação idempotente
    const store = new DecisoesStore(db, { now: () => 1_700_000_000_000 });
    new DecisoesStore(db);

    const d1 = store.registrar({
      projeto: "proj-1",
      tema: "autenticacao",
      texto: "Login por email e senha",
      tipo: "decisao",
      origem: "usuario",
      bancada: "produto",
      fase: "f3",
      porque: "Sem dependência de provedor OAuth na v1",
    });
    assert.equal(d1.id, "D-0001");
    assert.equal(d1.status, "ativa");

    // Outro projeto começa a sequência independente em D-0001
    const outroProj = store.registrar({
      projeto: "proj-2",
      tema: "escopo",
      texto: "Só modo local",
      tipo: "decisao",
      origem: "usuario",
    });
    assert.equal(outroProj.id, "D-0001");

    // ativaNoTema devolve a decisão ativa para recusar pergunta repetida
    const ativa1 = store.ativaNoTema("proj-1", "autenticacao");
    assert.equal(ativa1?.id, "D-0001");
    assert.equal(ativa1?.texto, "Login por email e senha");

    // Nova decisão do usuário no mesmo tema substitui a anterior
    const d2 = store.registrar({
      projeto: "proj-1",
      tema: "autenticacao",
      texto: "Login com Google OAuth e email mágico",
      tipo: "decisao",
      origem: "usuario",
      bancada: "produto",
    });
    assert.equal(d2.id, "D-0002");
    assert.equal(d2.status, "ativa");
    assert.equal(d2.substitui, "D-0001");
    assert.equal(store.obter("proj-1", "D-0001")?.status, "substituida");
    assert.equal(store.ativaNoTema("proj-1", "autenticacao")?.id, "D-0002");

    // Agente batendo em tema já ativo entra como precisa_confirmar e NÃO derruba D-0002
    const d3 = store.registrar({
      projeto: "proj-1",
      tema: "autenticacao",
      texto: "Usar JWT sem refresh token",
      tipo: "suposicao",
      origem: "agente:api/planejador",
      bancada: "api",
      custoSeErrado: "alto",
      mudaProduto: true,
    });
    assert.equal(d3.id, "D-0003");
    assert.equal(d3.status, "precisa_confirmar");
    assert.equal(d3.substitui, "D-0002");
    assert.equal(store.ativaNoTema("proj-1", "autenticacao")?.id, "D-0002");

    // Resposta livre incerta (`precisaConfirmar: true`) também fica em precisa_confirmar
    const d4 = store.registrar({
      projeto: "proj-1",
      tema: "autenticacao",
      texto: "Talvez permitir login sem conta para visitante",
      tipo: "decisao",
      origem: "chefe",
      precisaConfirmar: true,
    });
    assert.equal(d4.id, "D-0004");
    assert.equal(d4.status, "precisa_confirmar");
    assert.equal(d4.substitui, "D-0002");

    // Filtro apenasNaoRevisadas encontra D-0003 e D-0004
    const naoRev = store.listar("proj-1", { apenasNaoRevisadas: true });
    assert.deepEqual(
      naoRev.map((r) => r.id),
      ["D-0003", "D-0004"],
    );

    // Rejeitar D-0003 mantém D-0002 ativa
    const rej = store.atualizarStatus("proj-1", "D-0003", "rejeitada");
    assert.equal(rej?.status, "rejeitada");
    assert.equal(store.ativaNoTema("proj-1", "autenticacao")?.id, "D-0002");

    // Confirmar D-0004 promove para ativa e marca D-0002 como substituida
    const conf = store.atualizarStatus("proj-1", "D-0004", "ativa");
    assert.equal(conf?.status, "ativa");
    assert.equal(store.obter("proj-1", "D-0002")?.status, "substituida");
    assert.equal(store.ativaNoTema("proj-1", "autenticacao")?.id, "D-0004");
    assert.deepEqual(
      store.listar("proj-1", { apenasNaoRevisadas: true }).map((r) => r.id),
      [],
    );
  } finally {
    db.close();
  }
});

test("DESC-04: suposicoesParaCartao prioriza mudaProduto e custoSeErrado alto, respeita limite e informa total", () => {
  const db = criarDbMemoria();
  try {
    const store = new DecisoesStore(db, { now: () => 1_700_000_000_000 });
    const dados: Array<{ tema: string; texto: string; custo: "baixo" | "medio" | "alto"; muda: boolean; bancada: string }> = [
      { tema: "api-contrato", texto: "Paginação cursor 20 itens", custo: "baixo", muda: false, bancada: "api" },
      { tema: "banco-dados", texto: "Indices btree em email", custo: "medio", muda: false, bancada: "api" },
      { tema: "retencao", texto: "Soft delete por 30 dias", custo: "alto", muda: false, bancada: "api" },
      { tema: "moeda-fuso", texto: "Moeda padrão BRL e fuso America/Sao_Paulo", custo: "alto", muda: true, bancada: "api" },
      { tema: "papeis", texto: "Apenas admin e membro na v1", custo: "medio", muda: true, bancada: "api" },
      { tema: "integracoes", texto: "Timeout 10s nos webhooks", custo: "baixo", muda: false, bancada: "api" },
      { tema: "restricoes", texto: "Limite de upload 10MB", custo: "alto", muda: false, bancada: "api" },
      { tema: "visual", texto: "Fonte Inter", custo: "baixo", muda: false, bancada: "front-end" },
    ];

    for (const d of dados) {
      store.registrar({
        projeto: "p1",
        tema: d.tema,
        texto: d.texto,
        tipo: "suposicao",
        origem: `agente:${d.bancada}/planejador`,
        bancada: d.bancada,
        custoSeErrado: d.custo,
        mudaProduto: d.muda,
        ondeVale: `src/${d.bancada}/`,
      });
    }

    const cartaoApi = store.suposicoesParaCartao("p1", "api", 5);
    assert.equal(cartaoApi.total, 7);
    assert.equal(cartaoApi.visiveis.length, 5);
    // Primeiras duas devem ser as com mudaProduto: true (alto primeiro, depois medio)
    assert.equal(cartaoApi.visiveis[0].tema, "moeda-fuso");
    assert.equal(cartaoApi.visiveis[1].tema, "papeis");
    // Seguintes duas devem ser as de custoSeErrado: "alto"
    assert.deepEqual(
      cartaoApi.visiveis.slice(2, 4).map((s) => s.tema),
      ["retencao", "restricoes"],
    );
    // Quinta deve ser custo medio (antes das de custo baixo)
    assert.equal(cartaoApi.visiveis[4].tema, "banco-dados");

    // Sem filtro de bancada conta todas as 8
    const cartaoGeral = store.suposicoesParaCartao("p1", undefined, 3);
    assert.equal(cartaoGeral.total, 8);
    assert.equal(cartaoGeral.visiveis.length, 3);
  } finally {
    db.close();
  }
});

test("CONT-03: sincronizarSecoesNoPlano preserva texto do usuário, é idempotente e removerMarcadoresDoDiff isola mudanças do autor", () => {
  const regs: RegistroDecisao[] = [
    {
      id: "D-0001",
      projeto: "p1",
      tema: "autenticacao",
      texto: "Email e senha",
      tipo: "decisao",
      origem: "usuario",
      status: "ativa",
      porque: "Simples na v1",
      at: 1000,
    },
    {
      id: "D-0002",
      projeto: "p1",
      tema: "autenticacao",
      texto: "Decisão antiga",
      tipo: "decisao",
      origem: "usuario",
      status: "substituida",
      at: 900,
    },
    {
      id: "D-0003",
      projeto: "p1",
      tema: "moeda-fuso",
      texto: "Fuso padrão America/Sao_Paulo",
      tipo: "suposicao",
      origem: "agente:api/planejador",
      status: "ativa",
      custoSeErrado: "alto",
      mudaProduto: true,
      at: 1100,
    },
    {
      id: "D-0004",
      projeto: "p1",
      tema: "glossario",
      texto: "Pedido: solicitação de compra confirmada (evitar: ordem)",
      tipo: "termo",
      origem: "usuario",
      status: "ativa",
      at: 1200,
    },
  ];

  // Caso 1: plano sem marcadores -> anexa no fim sem tocar no conteúdo existente
  const planoOriginal = "# Plano do Produto\n\nTexto escrito pelo autor que não pode mudar.\n";
  const sinc1 = sincronizarSecoesNoPlano(planoOriginal, regs);
  assert.ok(sinc1.startsWith(planoOriginal));
  assert.ok(sinc1.includes(MARCADORES_PLANO.decisoes.inicio));
  assert.ok(sinc1.includes("D-0001"));
  assert.ok(!sinc1.includes("Decisão antiga"));
  assert.ok(sinc1.includes("D-0003"));
  assert.ok(sinc1.includes("D-0004"));

  // Idempotência na segunda execução
  const sinc2 = sincronizarSecoesNoPlano(sinc1, regs);
  assert.equal(sinc2, sinc1);

  // Diff do autor ignora as seções gerenciadas pelo Armes
  assert.equal(removerMarcadoresDoDiff(sinc1), removerMarcadoresDoDiff(planoOriginal));

  // Caso 2: plano já com marcadores no meio preserva tudo antes, entre e depois
  const planoComMarcadores = [
    "# Visão",
    "Parágrafo antes.",
    "",
    "## Decisões",
    MARCADORES_PLANO.decisoes.inicio,
    "- item antigo que deve sumir",
    MARCADORES_PLANO.decisoes.fim,
    "",
    "## Notas do autor",
    "Texto precioso no meio.",
    "",
    MARCADORES_PLANO.suposicoes.inicio,
    "velho",
    MARCADORES_PLANO.suposicoes.fim,
    "",
    MARCADORES_PLANO.glossario.inicio,
    "velho",
    MARCADORES_PLANO.glossario.fim,
    "",
    "Rodapé do autor.",
  ].join("\n");

  const atualizado = sincronizarSecoesNoPlano(planoComMarcadores, regs);
  assert.ok(atualizado.includes("Parágrafo antes."));
  assert.ok(atualizado.includes("Texto precioso no meio."));
  assert.ok(atualizado.includes("Rodapé do autor."));
  assert.ok(!atualizado.includes("item antigo que deve sumir"));
  assert.equal(removerMarcadoresDoDiff(atualizado), removerMarcadoresDoDiff(planoComMarcadores));
});

// ---------------------------------------------------------------- CONT-04 + CONT-05: Handoff e Portão

function handoffBase(overrides: Partial<HandoffRegistro> = {}): HandoffRegistro {
  return {
    id: "H-0001",
    projeto: "p1",
    bancada: "api",
    fase: "implementacao",
    resumo: "Endpoints de usuários prontos",
    entregue: [
      { item: "Rota POST /users criada", evidencia: { tipo: "arquivo", ref: "src\\routes\\users.ts" } },
      { item: "Testes da API passando", evidencia: { tipo: "comando", ref: "npm test" } },
    ],
    pendente: [],
    naoFuncionou: [{ abordagem: "SQLite em memória compartilhada", motivo: "conflito entre workers" }],
    aprendido: ["Usar WAL evita lock em leitura concorrente"],
    arquivos: ["src/routes/users.ts"],
    verificacoes: [{ comando: "npm test", resultado: "pass", ultimaLinha: "12 passed, 0 failed" }],
    suposicoes: ["D-0003"],
    artefatos: ["openapi/openapi.yaml"],
    modelo: "claude-sonnet-5-5",
    custoUsd: 0.245,
    status: "ativo",
    at: 1_700_000_100_000,
    ...overrides,
  };
}

test("CONT-04: validarHandoff aceita comando aprovado e arquivo no diff, e move alegação falsa/sem prova para pendente bloqueante", () => {
  const entrada = handoffBase({
    entregue: [
      { item: "Rota de usuários", evidencia: { tipo: "arquivo", ref: "src\\routes\\users.ts" } },
      { item: "Suite de testes verde", evidencia: { tipo: "comando", ref: "npm test" } },
      { item: "Contrato OpenAPI", evidencia: { tipo: "artefato", ref: "openapi/openapi.yaml" } },
      { item: "Alegação sem evidência" },
      { item: "Build passou (mentira)", evidencia: { tipo: "comando", ref: "npm run build" } },
      { item: "Arquivo inventado", evidencia: { tipo: "arquivo", ref: "src/nao-existe.ts" } },
      { item: "Lint que falhou", evidencia: { tipo: "comando", ref: "npm run lint" } },
    ],
    pendente: [{ item: "Melhorar logs", bloqueante: false }],
  });

  const res = validarHandoff(entrada, {
    arquivosDiff: ["src/routes/users.ts", "test/users.test.ts"],
    verificacoesPosEdicao: [
      { comando: "npm test", resultado: "pass", ultimaLinha: "12 passed" },
      { comando: "npm run lint", resultado: "fail", ultimaLinha: "2 errors" },
    ],
    artefatos: ["openapi/openapi.yaml"],
  });

  assert.equal(res.handoffValidado.entregue.length, 3);
  assert.deepEqual(
    res.handoffValidado.entregue.map((e) => e.item),
    ["Rota de usuários", "Suite de testes verde", "Contrato OpenAPI"],
  );
  assert.equal(res.movidosParaPendente, 4);
  assert.equal(res.avisos.length, 4);
  assert.equal(res.handoffValidado.pendente.length, 5);

  const movidos = res.handoffValidado.pendente.filter((p) => p.semEvidencia);
  assert.equal(movidos.length, 4);
  for (const m of movidos) {
    assert.equal(m.bloqueante, true);
    assert.equal(m.semEvidencia, true);
    assert.equal(m.motivo, "sem evidência verificada");
  }
  assert.deepEqual(res.handoffValidado.arquivos, ["src/routes/users.ts", "test/users.test.ts"]);
});

test("CONT-04: HandoffStore persiste, recupera ultimo/recentes, marca revertidos após timestamp e renderiza markdown", () => {
  const db = criarDbMemoria();
  try {
    const store = new HandoffStore(db);
    const h1 = store.salvar({ ...handoffBase({ id: undefined as unknown as string, bancada: "banco-de-dados", at: 1000 }), id: undefined });
    const h2 = store.salvar({ ...handoffBase({ bancada: "api", at: 2000 }), id: undefined });
    const h3 = store.salvar({ ...handoffBase({ bancada: "api", resumo: "Segunda entrega da API", at: 3000 }), id: undefined });
    const h4 = store.salvar({ ...handoffBase({ bancada: "front-end", at: 4000 }), id: undefined });

    assert.equal(h1.id, "H-0001");
    assert.equal(h2.id, "H-0002");
    assert.equal(h3.id, "H-0003");
    assert.equal(h4.id, "H-0004");

    assert.equal(store.ultimo("p1", "api")?.id, "H-0003");
    assert.deepEqual(
      store.recentes("p1", 3).map((h) => h.id),
      ["H-0004", "H-0003", "H-0002"],
    );

    // Reverter tudo após t = 2500 -> H-0003 e H-0004 viram revertido
    const revertidos = store.marcarRevertidosApos("p1", 2500);
    assert.equal(revertidos, 2);
    assert.equal(store.ultimo("p1", "api")?.id, "H-0002");
    assert.equal(store.ultimo("p1", "front-end"), undefined);
    assert.deepEqual(
      store.recentes("p1", 3).map((h) => h.id),
      ["H-0002", "H-0001"],
    );
    assert.equal(store.listar("p1").length, 4);
    assert.equal(store.listar("p1", { apenasAtivos: true }).length, 2);

    // Markdown determinístico
    const md = renderizarHandoffMarkdown(h2);
    assert.match(md, /^# Entrega — api \(implementacao\)/);
    assert.ok(md.includes("## Resumo"));
    assert.ok(md.includes("## Entregue"));
    assert.ok(md.includes("## O que não funcionou"));
    assert.ok(md.includes("SQLite em memória compartilhada"));
    assert.ok(md.includes("`npm test` · pass · 12 passed, 0 failed"));
    assert.equal(renderizarHandoffMarkdown(h2), md);
  } finally {
    db.close();
  }
});

test("CONT-05: avaliarPortaoEncadeamento aplica exatamente a Tabela 4.2 nos três níveis", () => {
  const limpo = handoffBase();

  // Tudo verde passa nos 3 níveis
  for (const nivel of ["economica", "equilibrada", "forte"] as const) {
    const r = avaliarPortaoEncadeamento({ handoff: limpo, tipoEntrega: "codigo", nivel });
    assert.equal(r.passou, true);
    assert.equal(r.bloqueante, false);
    assert.deepEqual(r.motivos, []);
  }

  // Pendência NÃO bloqueante passa nos 3 níveis
  const comAviso = handoffBase({ pendente: [{ item: "refinar comentário", bloqueante: false }] });
  assert.equal(avaliarPortaoEncadeamento({ handoff: comAviso, tipoEntrega: "codigo", nivel: "forte" }).passou, true);

  // Pendência bloqueante barra nos 3 níveis
  const comBloqueio = handoffBase({ pendente: [{ item: "teste quebrado", bloqueante: true }] });
  for (const nivel of ["economica", "equilibrada", "forte"] as const) {
    const r = avaliarPortaoEncadeamento({ handoff: comBloqueio, tipoEntrega: "codigo", nivel });
    assert.equal(r.passou, false);
    assert.equal(r.bloqueante, true);
    assert.ok(r.motivos.some((m) => /pendência bloqueante/i.test(m)));
  }

  // Entrega vazia em bancada de código barra nos 3 níveis (mas bancada de documento com entregue passa)
  const semArquivos = handoffBase({ arquivos: [] });
  assert.equal(avaliarPortaoEncadeamento({ handoff: semArquivos, tipoEntrega: "codigo", nivel: "economica" }).passou, false);
  assert.equal(avaliarPortaoEncadeamento({ handoff: semArquivos, tipoEntrega: "documento", nivel: "economica" }).passou, true);
  assert.equal(
    avaliarPortaoEncadeamento({ handoff: handoffBase({ arquivos: [], entregue: [], artefatos: [] }), tipoEntrega: "documento", nivel: "economica" }).passou,
    false,
  );

  // Parada (stopKind) barra nos 3 níveis
  for (const nivel of ["economica", "equilibrada", "forte"] as const) {
    const r = avaliarPortaoEncadeamento({ handoff: limpo, tipoEntrega: "codigo", stopKind: "maxTurns", nivel });
    assert.equal(r.passou, false);
    assert.equal(r.bloqueante, true);
  }

  // Artefato obrigatório faltando ou desatualizado: passa na Econômica, bloqueia em Equilibrada e Forte
  assert.equal(
    avaliarPortaoEncadeamento({
      handoff: limpo,
      tipoEntrega: "codigo",
      artefatosObrigatoriosFaltando: ["openapi"],
      artefatosDesatualizados: ["db-schema"],
      nivel: "economica",
    }).passou,
    true,
  );
  for (const nivel of ["equilibrada", "forte"] as const) {
    const r = avaliarPortaoEncadeamento({
      handoff: limpo,
      tipoEntrega: "codigo",
      artefatosObrigatoriosFaltando: ["openapi"],
      artefatosDesatualizados: ["db-schema"],
      nivel,
    });
    assert.equal(r.passou, false);
    assert.equal(r.bloqueante, true);
    assert.equal(r.motivos.length, 2);
  }

  // Suposição que muda o produto não revisada: passa em Econômica e Equilibrada, bloqueia no Forte
  assert.equal(
    avaliarPortaoEncadeamento({ handoff: limpo, tipoEntrega: "codigo", suposicoesMudaProdutoNaoRevisadas: 2, nivel: "economica" }).passou,
    true,
  );
  assert.equal(
    avaliarPortaoEncadeamento({ handoff: limpo, tipoEntrega: "codigo", suposicoesMudaProdutoNaoRevisadas: 2, nivel: "equilibrada" }).passou,
    true,
  );
  const rForte = avaliarPortaoEncadeamento({
    handoff: limpo,
    tipoEntrega: "codigo",
    suposicoesMudaProdutoNaoRevisadas: 2,
    nivel: "forte",
  });
  assert.equal(rForte.passou, false);
  assert.equal(rForte.bloqueante, true);
  assert.ok(rForte.motivos.some((m) => /suposições que mudam o produto/i.test(m)));
});

// ---------------------------------------------------------------- CONT-02: montarEstadoProjeto

test("CONT-02: montarEstadoProjeto produz bytes 100% idênticos, respeita ordem fixa e preserva decisões do usuário sob orçamento apertado", () => {
  assert.equal(ORCAMENTO_ESTADO_PADRAO, 16_000);

  const registros: RegistroDecisao[] = [
    {
      id: "D-0002",
      projeto: "p1",
      tema: "moeda-fuso",
      texto: "Moeda BRL e fuso America/Sao_Paulo",
      tipo: "decisao",
      origem: "usuario",
      status: "ativa",
      at: 2000,
    },
    {
      id: "D-0001",
      projeto: "p1",
      tema: "autenticacao",
      texto: "Autenticação por email e senha com sessão segura",
      tipo: "decisao",
      origem: "usuario",
      status: "ativa",
      at: 1000,
    },
    {
      id: "D-0003",
      projeto: "p1",
      tema: "glossario",
      texto: "Pedido: compra finalizada pelo cliente (não chamar de ordem)",
      tipo: "termo",
      origem: "usuario",
      status: "ativa",
      at: 3000,
    },
    {
      id: "D-0004",
      projeto: "p1",
      tema: "exclusao",
      texto: "Não recriar src/legacy-auth/",
      tipo: "exclusao",
      origem: "usuario",
      status: "ativa",
      at: 4000,
    },
    {
      id: "D-0005",
      projeto: "p1",
      tema: "api-contrato",
      texto: "Paginação padrão de 20 itens por página com cursor opaco",
      tipo: "suposicao",
      origem: "agente:api/planejador",
      status: "ativa",
      custoSeErrado: "baixo",
      at: 5000,
    },
    {
      id: "D-0006",
      projeto: "p1",
      tema: "autenticacao",
      texto: "Decisão antiga já substituída",
      tipo: "decisao",
      origem: "usuario",
      status: "substituida",
      at: 500,
    },
  ];

  const hAntigo = handoffBase({
    id: "H-0001",
    bancada: "banco-de-dados",
    resumo: "Esquema inicial criado com tabelas de usuários e pedidos " + "x".repeat(250),
    at: Date.UTC(2026, 11, 18, 10, 0, 0),
  });
  const hRecente = handoffBase({
    id: "H-0002",
    bancada: "api",
    resumo: "Rotas REST v1 implementadas com validação " + "y".repeat(250),
    at: Date.UTC(2026, 11, 18, 12, 0, 0),
  });
  const hIrrelevante = handoffBase({
    id: "H-0003",
    bancada: "firmware",
    resumo: "Não deveria aparecer para o front-end",
    at: Date.UTC(2026, 11, 18, 13, 0, 0),
  });

  const entradaA = {
    projeto: {
      nome: "Loja Armes",
      tipo: "web",
      plataformas: ["web-desktop"],
      resumo: "Painel de pedidos para pequenas lojas",
      designSystemCompartilhado: "tokens/design-system.css",
    },
    registros,
    artefatosPassagem: [
      { id: "openapi", caminho: "openapi/openapi.yaml", versao: 2, hash: "abc12345", produzidoPor: "api" },
    ],
    handoffs: [hRecente, hAntigo, hIrrelevante],
    bancadaAtual: "front-end",
    bancadasConsumidas: ["api", "banco-de-dados"],
  };

  // Mesma entrada com ordem dos arrays embaralhada precisa produzir bytes 100% idênticos
  const entradaB = {
    ...entradaA,
    registros: [...registros].reverse(),
    handoffs: [hAntigo, hIrrelevante, hRecente],
  };

  const resA = montarEstadoProjeto(entradaA);
  const resB = montarEstadoProjeto(entradaB);
  assert.equal(Buffer.compare(Buffer.from(resA.texto, "utf8"), Buffer.from(resB.texto, "utf8")), 0);
  assert.equal(resA.chars, resA.texto.length);
  assert.deepEqual(resA.omitidos, []);

  // Verifica ordem das seções, ausência de substituída e de handoff irrelevante, e data ISO absoluta
  const idx1 = resA.texto.indexOf("## 1. Produto e plataformas");
  const idx2 = resA.texto.indexOf("## 2. Decisões ativas");
  const idx3 = resA.texto.indexOf("## 3. Glossário");
  const idx4 = resA.texto.indexOf("## 4. Zona de exclusão e restrições");
  const idx5 = resA.texto.indexOf("## 5. Suposições ativas");
  const idx6 = resA.texto.indexOf("## 6. Artefatos de passagem");
  const idx7 = resA.texto.indexOf("## 7. Handoffs relevantes");
  assert.ok(idx1 >= 0 && idx1 < idx2 && idx2 < idx3 && idx3 < idx4 && idx4 < idx5 && idx5 < idx6 && idx6 < idx7);
  assert.ok(resA.texto.indexOf("[D-0001]") < resA.texto.indexOf("[D-0002]"));
  assert.ok(!resA.texto.includes("Decisão antiga já substituída"));
  assert.ok(!resA.texto.includes("firmware"));
  assert.ok(resA.texto.includes("2026-12-18T10:00:00.000Z"));

  // Orçamento apertado: descarta itens inteiros da seção mais volátil (handoff antigo primeiro, depois recente,
  // depois suposição baixa, depois glossário), NUNCA corta pela metade e NUNCA descarta decisão do usuário
  const apertado = montarEstadoProjeto({ ...entradaA, orcamentoChars: 850 });
  assert.ok(apertado.omitidos.length >= 2);
  assert.equal(apertado.omitidos[0], "handoff H-0001 (banco-de-dados)");
  assert.ok(apertado.texto.includes("## Omitidos por orçamento"));
  assert.ok(apertado.texto.includes("Autenticação por email e senha com sessão segura"));
  assert.ok(apertado.texto.includes("Moeda BRL e fuso America/Sao_Paulo"));
  assert.ok(apertado.texto.includes("Não recriar src/legacy-auth/"));
  assert.ok(!apertado.texto.includes("H-0001]"));

  // Mesmo com orçamento extremo menor que as decisões do usuário, decisões do usuário continuam inteiras
  const extremo = montarEstadoProjeto({ ...entradaA, orcamentoChars: 120 });
  assert.ok(extremo.texto.includes("Autenticação por email e senha com sessão segura"));
  assert.ok(extremo.texto.includes("Moeda BRL e fuso America/Sao_Paulo"));
  assert.ok(extremo.omitidos.includes("handoff H-0001 (banco-de-dados)"));
  assert.ok(extremo.omitidos.includes("suposição D-0005 (api-contrato)"));
  assert.ok(extremo.omitidos.includes("glossário D-0003"));
});

// ---------------------------------------------------------------- CONT-21 + INC-49: Migrações

test("INC-49 + CONT-21: planoDe retorna caminho único e migrarPlanoLegado move planos antigos sem sobrescrever", () => {
  assert.equal(planoDe({ id: "api" }), "plano/api.md");
  assert.equal(planoDe({ id: "front-end", plano: "plano/interface.md" }), "plano/interface.md");

  const dir = criarTempDir("armes-mig-plano-");
  try {
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "db"), { recursive: true });
    mkdirSync(join(dir, "docs"), { recursive: true });

    writeFileSync(join(dir, "src", "PLANO-api.md"), "# Plano API legado\n", "utf8");
    writeFileSync(join(dir, "db", "PLANO-banco-de-dados.md"), "# Plano Banco legado\n", "utf8");
    writeFileSync(join(dir, "docs", "PLANO-publicacao.md"), "# Plano Pub legado\n", "utf8");

    const mApi = migrarPlanoLegado(dir, "api");
    assert.deepEqual(mApi, { migrado: true, de: "src/PLANO-api.md", para: "plano/api.md" });
    assert.equal(readFileSync(join(dir, "plano", "api.md"), "utf8"), "# Plano API legado\n");
    assert.equal(existsSync(join(dir, "src", "PLANO-api.md")), false);

    // Segunda chamada é idempotente e não sobrescreve plano existente
    writeFileSync(join(dir, "src", "PLANO-api.md"), "# Outro conteúdo que não deve sobrescrever\n", "utf8");
    const mApi2 = migrarPlanoLegado(dir, "api");
    assert.deepEqual(mApi2, { migrado: false });
    assert.equal(readFileSync(join(dir, "plano", "api.md"), "utf8"), "# Plano API legado\n");

    const mDb = migrarPlanoLegado(dir, "banco-de-dados");
    assert.deepEqual(mDb, { migrado: true, de: "db/PLANO-banco-de-dados.md", para: "plano/banco-de-dados.md" });

    const mDoc = migrarPlanoLegado(dir, "publicacao");
    assert.deepEqual(mDoc, { migrado: true, de: "docs/PLANO-publicacao.md", para: "plano/publicacao.md" });

    // Bancada sem plano legado
    assert.deepEqual(migrarPlanoLegado(dir, "firmware"), { migrado: false });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("CONT-21: migrarEstadoFasesLegado normaliza TarefaFase.feita e tolera fases antigas resumo/infra", () => {
  assert.equal(migrarEstadoFasesLegado(undefined), undefined);

  const fixtureAntiga = {
    atual: "resumo",
    aprovadas: ["referencias", "design-system", "infra"],
    tarefas: [
      { id: "t1", fase: "layout", titulo: "Cabeçalho", foco: "Navegação topo", feita: true },
      { id: "t2", fase: "layout", titulo: "Tabela", foco: "Lista principal", feita: false },
      { id: "t3", fase: "elementos", titulo: "Modal", foco: "Confirmação", feita: false, estado: "reprovada" },
    ],
    passo: { tipo: "autor", fase: "resumo", agente: "designer", rodada: 0 },
  };

  // Sem fasesValidas: normaliza tarefas e preserva fases antigas sem quebrar
  const normSemMapa = migrarEstadoFasesLegado(fixtureAntiga)!;
  assert.equal(normSemMapa.atual, "resumo");
  assert.equal(normSemMapa.tarefas?.[0].estado, "aprovada");
  assert.equal(normSemMapa.tarefas?.[1].estado, "pendente");
  assert.equal(normSemMapa.tarefas?.[2].estado, "reprovada");
  assert.ok(normSemMapa.fasesLegadas?.includes("resumo"));
  assert.ok(normSemMapa.fasesLegadas?.includes("infra"));

  // Com fasesValidas novas (resumo -> d2 e infra removida): remapeia sem perder aprovações
  const normComMapa = migrarEstadoFasesLegado(fixtureAntiga, {
    fasesValidas: ["d1", "referencias", "design-system", "animacoes", "fluxo", "d2", "layout", "elementos"],
  })!;
  assert.equal(normComMapa.atual, "d2");
  assert.equal(normComMapa.passo?.fase, "d2");
  assert.ok(normComMapa.aprovadas.includes("infra"));
  assert.ok(normComMapa.fasesLegadas?.includes("infra"));

  // Se o projeto parou exatamente na fase removida `infra`, avança para a próxima fase válida
  const paradoEmInfra = migrarEstadoFasesLegado(
    { atual: "infra", aprovadas: ["d1", "referencias"] },
    { fasesValidas: ["d1", "referencias", "d2", "layout"] },
  )!;
  assert.equal(paradoEmInfra.atual, "d2");
});

test("CONT-21: migrarDecisoesLegadas migra projeto e bancadas de forma idempotente e precisaAvisoPreProduto detecta projeto legado", () => {
  const db = criarDbMemoria();
  try {
    const store = new DecisoesStore(db);
    const projDecs = [
      { q: "Tipo de conta?", a: "Conta individual", at: 1000 },
      { q: "Idioma?", a: "Português", at: 2000 },
    ];
    const benches = [
      { id: "front-end", decisions: [{ q: "Tema inicial?", a: "Claro", at: 3000 }] },
      { id: "api", decisions: [{ q: "Formato de data?", a: "ISO-8601", at: 4000 }] },
    ];

    const r1 = migrarDecisoesLegadas(store, "proj-legado", projDecs, benches);
    assert.equal(r1.migradas, 4);
    assert.equal(r1.ignoradas, 0);
    assert.deepEqual(r1.ids, ["D-0001", "D-0002", "D-0003", "D-0004"]);

    const todas = store.listar("proj-legado");
    assert.equal(todas.length, 4);
    for (const d of todas) {
      assert.equal(d.tema, "geral");
      assert.equal(d.origem, "usuario");
      assert.equal(d.status, "ativa");
    }
    assert.equal(todas[2].bancada, "front-end");
    assert.equal(todas[3].bancada, "api");

    // Reexecutar a migração é 100% idempotente
    const r2 = migrarDecisoesLegadas(store, "proj-legado", projDecs, benches);
    assert.equal(r2.migradas, 0);
    assert.equal(r2.ignoradas, 4);
    assert.equal(store.listar("proj-legado").length, 4);

    // precisaAvisoPreProduto + MENSAGEM_PRE_PRODUTO
    assert.equal(
      precisaAvisoPreProduto([{ id: "front-end", state: "done" }, { id: "api", state: "idle" }], false),
      true,
    );
    assert.equal(
      precisaAvisoPreProduto([{ id: "front-end", state: "done" }, { id: "api", state: "idle" }], true),
      false,
    );
    assert.equal(
      precisaAvisoPreProduto([{ id: "front-end", state: "idle" }, { id: "api", state: "idle" }], false),
      false,
    );
    assert.equal(
      precisaAvisoPreProduto([{ id: "produto", state: "waiting" }, { id: "front-end", state: "idle" }], false),
      false,
    );
    assert.equal(
      precisaAvisoPreProduto([{ id: "produto", state: "done" }, { id: "front-end", state: "running" }], false),
      false,
    );
    assert.ok(MENSAGEM_PRE_PRODUTO.length > 20);
    assert.match(MENSAGEM_PRE_PRODUTO, /Produto/);
    assert.match(MENSAGEM_PRE_PRODUTO, /suposição/);
  } finally {
    db.close();
  }
});
