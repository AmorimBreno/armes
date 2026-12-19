import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { parse } from "yaml";
import { validarCartao } from "../src/projects/cartoes.js";
import { fabricanteDe } from "../src/projects/fases.js";
import {
  escolherModeloVerificador,
  montarCartaoNivel,
  NIVEIS_VERIFICACAO,
  normalizarNivelVerificacao,
  politicaDe,
  recomendarNivel,
  TECNICAS_VERIFICACAO,
} from "../src/projects/verificacao.js";
import {
  CAMPOS_AGENTE_CARREGADOR,
  CAMPOS_BANCADA_CARREGADOR,
  CAMPOS_FASE_CARREGADOR,
  loadBancada,
  loadBancadas,
} from "../src/workbench/bancada.js";
import {
  CAMPOS_AGENTE,
  CAMPOS_BANCADA,
  CAMPOS_BANCADA_CARREGADOR as BIB_BANCADA_CARREGADOR,
  CAMPOS_FASE,
  CAMPOS_FASE_CARREGADOR as BIB_FASE_CARREGADOR,
  carregarBiblioteca,
  EditorBancadas,
  lerBancada,
  limpar,
} from "../src/workbench/biblioteca.js";
import {
  bancadasParaPlataformas,
  normalizarPlataformas,
  PLATAFORMAS_META,
  PLATAFORMAS_PROJETO,
  plataformasDoTipo,
  regraPlataformasTexto,
  requerResponsivo,
  temDesignSystemCompartilhado,
  tipoPrimarioDasPlataformas,
} from "../src/workbench/plataformas.js";

const BANCADAS_ROOT = resolve("bancadas");

// ---------------------------------------------------------------- DESC-21: paridade carregador × editor

test("DESC-21: paridade total entre campos do carregador e lista branca do editor", () => {
  assert.deepEqual([...CAMPOS_BANCADA].sort(), [...CAMPOS_BANCADA_CARREGADOR].sort());
  assert.deepEqual([...CAMPOS_FASE].sort(), [...CAMPOS_FASE_CARREGADOR].sort());
  assert.deepEqual([...CAMPOS_AGENTE].sort(), [...CAMPOS_AGENTE_CARREGADOR].sort());
  assert.deepEqual([...BIB_BANCADA_CARREGADOR], [...CAMPOS_BANCADA_CARREGADOR]);
  assert.deepEqual([...BIB_FASE_CARREGADOR], [...CAMPOS_FASE_CARREGADOR]);

  // todos os campos novos obrigatórios de DESC-21 presentes
  for (const campo of [
    "tipoEntrega",
    "verificacao",
    "fasesBase",
    "checklist",
    "produz",
    "consome",
    "aprovaPlano",
    "verificacaoRecomendada",
  ]) {
    assert.ok((CAMPOS_BANCADA as readonly string[]).includes(campo), `falta campo de bancada: ${campo}`);
  }
  for (const campo of ["exige", "checar", "cartao", "leiaNoPlano", "nomeDoVerificador", "registraTarefas"]) {
    assert.ok((CAMPOS_FASE as readonly string[]).includes(campo), `falta campo de fase: ${campo}`);
  }
});

test("DESC-21: todos os novos campos passam pelo carregador, editor e round-trip sem perda", () => {
  const embutidas = BANCADAS_ROOT;
  const usuario = mkdtempSync(join(tmpdir(), "armes-desc21-usr-"));
  const ed = new EditorBancadas(embutidas, usuario);

  const raw = {
    id: "api-completa",
    nome: "API Completa",
    nomeCurto: "API+",
    icone: "api",
    versao: 1,
    descricao: "Bancada com todos os campos de DESC-21",
    tipos: ["web", "mobile"],
    tipoEntrega: "codigo",
    aprovaPlano: "codigo",
    verificacaoRecomendada: "equilibrada",
    verificacao: {
      build: "npm run build",
      tipos: "npm run typecheck",
      lint: "npm run lint",
      testes: "npm test",
      protegidos: ["tsconfig.json", "package.json"],
    },
    checklist: [
      { tema: "autenticacao", quem: "usuario", resumo: "Como o usuário entra na conta" },
      { tema: "modelo-dados", quem: "tecnico" },
    ],
    produz: [
      { id: "openapi-spec", caminho: "openapi/openapi.yaml", obrigatorio: true, secoes: ["paths"], fase: "contrato" },
    ],
    consome: [{ id: "produto-spec", antesDe: "contrato", quando: "sempre" }],
    fases: [
      {
        id: "contrato",
        nome: "Contrato e tarefas",
        agente: "impl",
        tipo: "descoberta",
        objetivo: "Definir contrato OpenAPI e registrar tarefas.",
        entrega: "openapi/openapi.yaml pronto",
        criterios: ["Rotas com validação"],
        checar: false,
        cartao: false,
        leiaNoPlano: ["Visão", "Escopo v1"],
        nomeDoVerificador: "Revisor de API",
        registraTarefas: true,
        exige: {
          secoes: ["Contrato"],
          aceite: true,
          contratos: true,
          tarefas: ["impl-fase"],
          estados: false,
        },
      },
      {
        id: "impl-fase",
        nome: "Implementação",
        agente: "impl",
        tipo: "implementacao",
        objetivo: "Implementar endpoints conforme contrato.",
        checar: true,
        cartao: true,
      },
    ],
    agentes: [
      { id: "impl", papel: "implementador", principal: true, gravarEm: ["src/**", "openapi/**"], prompt: "Implementa." },
    ],
  };

  const limpo = limpar(raw);
  assert.equal(limpo.tipoEntrega, "codigo");
  assert.equal((limpo.fases as any[])[0].cartao, false);
  assert.equal((limpo.fases as any[])[0].checar, false);
  assert.equal((limpo.fases as any[])[0].registraTarefas, true);

  const val = ed.validar(raw);
  assert.deepEqual(val.issues, []);
  assert.ok(val.bancada);
  assert.equal(val.bancada!.tipoEntrega, "codigo");
  assert.equal(val.bancada!.aprovaPlano, "codigo");
  assert.equal(val.bancada!.verificacaoRecomendada, "equilibrada");
  assert.deepEqual(val.bancada!.verificacao?.protegidos, ["tsconfig.json", "package.json"]);
  assert.equal(val.bancada!.checklist?.length, 2);
  assert.equal(val.bancada!.produz?.[0].id, "openapi-spec");
  assert.equal(val.bancada!.consome?.[0].antesDe, "contrato");
  assert.equal(val.bancada!.fases?.[0].cartao, false);
  assert.equal(val.bancada!.fases?.[0].checar, false);
  assert.equal(val.bancada!.fases?.[0].registraTarefas, true);
  assert.equal(val.bancada!.fases?.[0].nomeDoVerificador, "Revisor de API");
  assert.deepEqual(val.bancada!.fases?.[0].leiaNoPlano, ["Visão", "Escopo v1"]);
  assert.deepEqual(val.bancada!.fases?.[0].exige?.tarefas, ["impl-fase"]);

  ed.gravar(val.raw);
  const bib = carregarBiblioteca(embutidas, usuario);
  assert.deepEqual(bib.issues, []);
  const salva = bib.bancadas.find((b) => b.id === "api-completa")!;
  assert.equal(salva.tipoEntrega, "codigo");
  assert.equal(salva.fases?.[0].cartao, false);
  const lida = lerBancada(salva).raw;
  assert.equal(lida.aprovaPlano, "codigo");
  assert.equal((lida.fases as any[])[0].nomeDoVerificador, "Revisor de API");
});

test("DESC-21: validações acusam valores inválidos nos campos novos e preservam bancadas legadas", () => {
  const mk = (extra: string) => {
    const root = mkdtempSync(join(tmpdir(), "armes-desc21-val-"));
    mkdirSync(join(root, "teste"));
    writeFileSync(
      join(root, "teste", "bancada.yaml"),
      [
        "id: teste",
        "nome: Teste",
        "icone: bench",
        "versao: 1",
        "tipos: [web]",
        "etapas: [Etapa 1]",
        "agentes:",
        "  - { id: impl, papel: implementador, principal: true, prompt: faz }",
        extra,
      ].join("\n"),
    );
    return loadBancada(join(root, "teste"), root);
  };

  // bancada legada sem nenhum campo novo continua válida
  const legada = mk("");
  assert.deepEqual(legada.issues, []);
  assert.equal(legada.bancada?.tipoEntrega, undefined);
  assert.equal(legada.bancada?.aprovaPlano, undefined);

  assert.match(mk("tipoEntrega: binario").issues.map((i) => i.message).join("|"), /tipoEntrega inválido/);
  assert.match(mk("aprovaPlano: chefe").issues.map((i) => i.message).join("|"), /aprovaPlano inválido/);
  assert.match(mk("verificacaoRecomendada: maxima").issues.map((i) => i.message).join("|"), /verificacaoRecomendada inválido/);
  assert.match(mk("verificacao: { protegidos: ['../fora'] }").issues.map((i) => i.message).join("|"), /protegidos/);
  assert.match(mk("verificacao: { extra: 1 }").issues.map((i) => i.message).join("|"), /campo desconhecido/);
  assert.match(mk("checklist: [{ tema: auth, quem: robo }]").issues.map((i) => i.message).join("|"), /quem inválido/);
  assert.match(mk("produz: [{ id: a, caminho: '../x.md' }]").issues.map((i) => i.message).join("|"), /caminho inválido/);
  assert.match(mk("fases:\n  - { id: f1, nome: F1, agente: impl, objetivo: x, cartao: sim }").issues.map((i) => i.message).join("|"), /cartao precisa ser/);
  assert.match(mk("fases:\n  - { id: f1, nome: F1, agente: impl, objetivo: x, exige: { invalido: true } }").issues.map((i) => i.message).join("|"), /exige: campo desconhecido/);
});

// ---------------------------------------------------------------- DESC-02a: _base/fases.yaml e _base ignorado

test("DESC-02a: fasesBase herda implementacao-padrao de _base/fases.yaml e mapeia agente principal", () => {
  const root = mkdtempSync(join(tmpdir(), "armes-fasesbase-"));
  mkdirSync(join(root, "_base"));
  writeFileSync(join(root, "_base", "fases.yaml"), readFileSync(join(BANCADAS_ROOT, "_base", "fases.yaml"), "utf8"));
  // mesmo se existir um bancada.yaml dentro de _base, loadBancadas deve ignorar _base
  writeFileSync(join(root, "_base", "bancada.yaml"), "id: _base\nnome: Base\n");

  mkdirSync(join(root, "servico"));
  writeFileSync(
    join(root, "servico", "bancada.yaml"),
    [
      "id: servico",
      "nome: Serviço",
      "icone: api",
      "versao: 1",
      "tipos: [web]",
      "fasesBase: implementacao-padrao",
      "agentes:",
      "  - { id: dev-backend, papel: implementador, principal: true, prompt: implementa }",
    ].join("\n"),
  );

  const res = loadBancadas(root);
  assert.deepEqual(res.issues, []);
  assert.deepEqual(res.bancadas.map((b) => b.id), ["servico"]);

  const b = res.bancadas[0];
  assert.equal(b.fasesBase, "implementacao-padrao");
  assert.equal(b.fases?.length, 1);
  assert.equal(b.fases![0].id, "implementacao");
  assert.equal(b.fases![0].tipo, "implementacao");
  assert.equal(b.fases![0].agente, "dev-backend");
  assert.equal(b.fases![0].cartao, false);
  assert.doesNotMatch(b.fases![0].objetivo, /design system|animaç|mockup|front-end/i);
  assert.deepEqual(b.etapas, ["Implementação"]);

  // editor valida fasesBase usando a biblioteca embutida via raizes
  const usr = mkdtempSync(join(tmpdir(), "armes-fasesbase-usr-"));
  const ed = new EditorBancadas(BANCADAS_ROOT, usr);
  const v = ed.validar({
    id: "minha-fina",
    nome: "Minha Fina",
    icone: "code",
    versao: 1,
    tipos: ["web"],
    fasesBase: "implementacao-padrao",
    agentes: [{ id: "autor-principal", papel: "implementador", principal: true, prompt: "faz" }],
  });
  assert.deepEqual(v.issues, []);
  assert.equal(v.bancada?.fases?.[0].agente, "autor-principal");

  // fasesBase inexistente falha com mensagem clara
  const bad = ed.validar({
    id: "invalida",
    nome: "Inválida",
    icone: "code",
    versao: 1,
    tipos: ["web"],
    fasesBase: "nao-existe",
    agentes: [{ id: "autor", papel: "implementador", principal: true, prompt: "faz" }],
  });
  assert.match(bad.issues.map((i) => i.message).join("|"), /fasesBase desconhecido/);
});

// ---------------------------------------------------------------- DESC-01a: bancada Produto

test("DESC-01a: bancadas/produto carrega da biblioteca real com 3 fases, modelo e _base ignorado", () => {
  const { bancadas, issues } = loadBancadas(BANCADAS_ROOT);
  assert.deepEqual(issues, []);
  assert.equal(bancadas.some((b) => b.id === "_base"), false, "_base precisa ser ignorada");

  const prod = bancadas.find((b) => b.id === "produto");
  assert.ok(prod, "bancada produto deve existir na biblioteca");
  assert.equal(prod.nome, "Produto");
  assert.equal(prod.nomeCurto, "Produto");
  assert.equal(prod.icone, "compass");
  assert.equal(prod.versao, 1);
  assert.deepEqual(prod.tipos, ["web", "mobile", "hardware"]);
  assert.equal(prod.tipoEntrega, "documento");
  assert.equal(prod.plano, "plano/produto.md");
  assert.equal(prod.modeloPlano, "modelo-plano.md");
  assert.equal(prod.aprovaPlano, "usuario");

  const principal = prod.agentes.find((a) => a.principal)!;
  assert.equal(principal.id, "produto");
  assert.equal(principal.papel, "planejador");
  assert.equal(principal.tier, "medium");
  assert.deepEqual(principal.ferramentas, ["read_file", "write_file", "edit_file", "list_dir"]);
  assert.deepEqual(principal.gravarEm, ["plano/**"]);

  assert.deepEqual(
    prod.fases?.map((f) => [f.id, f.tipo, f.cartao]),
    [
      ["intencao", "descoberta", false],
      ["escopo", "descoberta", false],
      ["capacidades", "descoberta", true],
    ],
  );
  assert.match(prod.fases![0].objetivo, /definir_plataformas/);
  assert.match(prod.fases![1].objetivo, /Design System/i);

  const modeloPath = join(BANCADAS_ROOT, "produto", "modelo-plano.md");
  assert.ok(existsSync(modeloPath));
  const modelo = readFileSync(modeloPath, "utf8");
  for (const secao of [
    "## Visão",
    "## Público e situação",
    "## Plataformas e Design System",
    "## Anti-objetivos",
    "## Escopo v1",
    "## Fora de escopo",
    "## Capacidades",
    "## Regras, estados, dados e papéis",
    "## Critérios de aceite",
    "## Contratos externos",
    "## A validar",
    "<!-- armes:decisoes:inicio -->",
    "<!-- armes:suposicoes:inicio -->",
  ]) {
    assert.ok(modelo.includes(secao), `modelo-plano.md precisa conter "${secao}"`);
  }
});

// ---------------------------------------------------------------- CONT-03: bancadas/_base/temas.yaml

test("CONT-03: bancadas/_base/temas.yaml é válido, sem conflitos e cobre o checklist do Produto", () => {
  const raw = parse(readFileSync(join(BANCADAS_ROOT, "_base", "temas.yaml"), "utf8")) as {
    versao: number;
    temas: { id: string; nome: string; dominio: string; sinonimos: string[] }[];
  };
  assert.equal(raw.versao, 1);
  assert.ok(Array.isArray(raw.temas) && raw.temas.length >= 18);

  const dominiosEsperados = new Set(["produto", "front-end", "api", "banco-de-dados", "publicacao", "hardware", "geral"]);
  const dominiosVistos = new Set<string>();
  const ids = new Set<string>();
  const sinonimosGlobais = new Set<string>();

  for (const t of raw.temas) {
    assert.match(t.id, /^[a-z0-9][a-z0-9-]{0,60}$/, `id inválido: ${t.id}`);
    assert.equal(ids.has(t.id), false, `id repetido: ${t.id}`);
    ids.add(t.id);
    assert.ok(t.nome.trim().length > 0, `nome ausente em ${t.id}`);
    assert.ok(dominiosEsperados.has(t.dominio), `domínio desconhecido em ${t.id}: ${t.dominio}`);
    dominiosVistos.add(t.dominio);
    assert.ok(Array.isArray(t.sinonimos) && t.sinonimos.length > 0, `sinônimos ausentes em ${t.id}`);
    for (const s of t.sinonimos) {
      assert.match(s, /^[a-z0-9][a-z0-9-]{0,60}$/, `sinônimo inválido em ${t.id}: ${s}`);
      assert.equal(sinonimosGlobais.has(s), false, `sinônimo colidindo entre temas: ${s}`);
      sinonimosGlobais.add(s);
    }
  }

  assert.deepEqual([...dominiosVistos].sort(), [...dominiosEsperados].sort());

  for (const esperado of [
    "publico-alvo",
    "escopo-v1",
    "plataformas",
    "design-system",
    "identidade-visual",
    "navegacao",
    "autenticacao",
    "autorizacao",
    "pagamentos",
    "notificacoes",
    "modelo-dados",
    "retencao-dados",
    "integracoes-externas",
    "infraestrutura",
    "deploy-publicacao",
    "alimentacao-hardware",
    "conectividade-hardware",
    "geral",
  ]) {
    assert.ok(ids.has(esperado), `tema obrigatório ausente: ${esperado}`);
  }

  // todo tema no checklist da bancada Produto existe no catálogo canônico
  const prod = loadBancadas(BANCADAS_ROOT).bancadas.find((b) => b.id === "produto")!;
  for (const item of prod.checklist ?? []) {
    assert.ok(ids.has(item.tema), `tema do checklist do Produto fora do catálogo: ${item.tema}`);
  }
});

// ---------------------------------------------------------------- Multiplataforma: plataformas.ts

test("Multiplataforma: metadados, normalização, conversão de tipo, bancadas, responsivo e Design System compartilhado", () => {
  for (const p of PLATAFORMAS_PROJETO) {
    const meta = PLATAFORMAS_META[p];
    assert.ok(meta.rotulo.length > 0);
    assert.ok(meta.descricao.length > 0);
    assert.ok(meta.icone.length > 0);
    assert.equal(typeof meta.responsivo, "boolean");
    assert.ok(Array.isArray(meta.viewports));
  }
  assert.equal(PLATAFORMAS_META["web-responsivo"].responsivo, true);
  assert.equal(PLATAFORMAS_META.hardware.viewports.length, 0);

  // plataformasDoTipo e tipoPrimarioDasPlataformas
  assert.deepEqual(plataformasDoTipo("web"), ["web-desktop"]);
  assert.deepEqual(plataformasDoTipo("mobile"), ["mobile"]);
  assert.deepEqual(plataformasDoTipo("hardware"), ["hardware"]);

  assert.equal(tipoPrimarioDasPlataformas(["hardware"]), "hardware");
  assert.equal(tipoPrimarioDasPlataformas(["mobile"]), "mobile");
  assert.equal(tipoPrimarioDasPlataformas(["web-desktop"]), "web");
  assert.equal(tipoPrimarioDasPlataformas(["web-desktop", "mobile"]), "web");
  assert.equal(tipoPrimarioDasPlataformas(["desktop", "hardware"]), "web");
  assert.equal(tipoPrimarioDasPlataformas([]), "web");

  // normalizarPlataformas: preserva [] ("ideia primeiro"), valida e deduplica preservando ordem
  assert.deepEqual(normalizarPlataformas([], "web"), []);
  assert.deepEqual(normalizarPlataformas(undefined, "web"), ["web-desktop"]);
  assert.deepEqual(normalizarPlataformas(undefined, "mobile"), ["mobile"]);
  assert.deepEqual(normalizarPlataformas(undefined), []);
  assert.deepEqual(normalizarPlataformas(["mobile", "web-desktop", "mobile", "invalida", "hardware"]), [
    "mobile",
    "web-desktop",
    "hardware",
  ]);
  assert.deepEqual(normalizarPlataformas(["invalida"], "hardware"), ["hardware"]);

  // bancadasParaPlataformas
  assert.deepEqual(bancadasParaPlataformas([]), [["Produto", "compass", "produto"]]);
  assert.deepEqual(bancadasParaPlataformas([], { incluirProduto: false }), [
    ["Produto", "compass", "produto"],
    ["Front-end", "layout", "front-end"],
  ]);
  assert.deepEqual(
    bancadasParaPlataformas(["web-desktop"], { incluirProduto: true }).map((x) => x[2]),
    ["produto", "front-end", "banco-de-dados", "api"],
  );
  assert.deepEqual(
    bancadasParaPlataformas(["web-desktop"], { incluirProduto: false }).map((x) => x[2]),
    ["front-end", "banco-de-dados", "api"],
  );
  const soMob = bancadasParaPlataformas(["mobile"], { incluirProduto: true });
  assert.equal(soMob[1][0], "Interface");
  assert.equal(soMob[1][2], "front-end");
  assert.ok(soMob.some((x) => x[2] === "banco-de-dados"));
  assert.ok(soMob.some((x) => x[2] === "api"));
  assert.ok(soMob.some((x) => x[2] === "publicacao"));

  const multiHw = bancadasParaPlataformas(["web-desktop", "mobile", "hardware"], { incluirProduto: true });
  assert.equal(multiHw[0][2], "produto");
  assert.equal(multiHw[1][0], "Front-end");
  assert.ok(multiHw.some((x) => x[2] === "esquematico"));
  assert.ok(multiHw.some((x) => x[2] === "placa"));
  assert.ok(multiHw.some((x) => x[2] === "firmware"));

  // requerResponsivo
  assert.equal(requerResponsivo(["web-desktop"]), false);
  assert.equal(requerResponsivo(["mobile"]), false);
  assert.equal(requerResponsivo(["desktop"]), false);
  assert.equal(requerResponsivo(["hardware"]), false);
  assert.equal(requerResponsivo(["web-responsivo"]), true);
  assert.equal(requerResponsivo(["web-desktop", "mobile"]), true);
  assert.equal(requerResponsivo(["desktop", "mobile"]), true);

  // temDesignSystemCompartilhado
  assert.equal(temDesignSystemCompartilhado([]), false);
  assert.equal(temDesignSystemCompartilhado(["web-desktop"]), false);
  assert.equal(temDesignSystemCompartilhado(["web-desktop", "hardware"]), false);
  assert.equal(temDesignSystemCompartilhado(["web-desktop", "mobile"]), true);
  assert.equal(temDesignSystemCompartilhado(["desktop", "mobile"]), true);
  assert.equal(temDesignSystemCompartilhado(["web-responsivo", "desktop"]), true);

  // regraPlataformasTexto
  assert.match(regraPlataformasTexto([]), /ainda não definidas/i);
  assert.match(regraPlataformasTexto(["hardware"]), /Hardware/i);
  assert.match(regraPlataformasTexto(["web-desktop"]), /1440×900/);
  assert.match(regraPlataformasTexto(["web-responsivo"]), /Responsividade obrigatória/i);
  const txtMulti = regraPlataformasTexto(["web-desktop", "mobile"]);
  assert.match(txtMulti, /Design System compartilhado/i);
  assert.match(txtMulti, /plano\/design-system\.md/);
  assert.match(txtMulti, /Responsividade obrigatória/i);
});

// ---------------------------------------------------------------- VERI-07a: política de verificação e cartão

test("VERI-07a: politicaDe nos 3 níveis, técnicas desligadas em indisponiveis, recomendação e cartão sem jargão", () => {
  assert.deepEqual([...NIVEIS_VERIFICACAO], ["economica", "equilibrada", "forte"]);
  assert.equal(normalizarNivelVerificacao("Econômica"), "economica");
  assert.equal(normalizarNivelVerificacao("Equilibrada"), "equilibrada");
  assert.equal(normalizarNivelVerificacao("Forte"), "forte");

  const eco = politicaDe("economica");
  assert.equal(eco.devolucoesG0, 2);
  assert.equal(eco.verificadorDesign, "nenhum");
  assert.equal(eco.revisorCodigo, "nenhum");
  assert.equal(eco.rodadasCorrecao, 0);
  assert.equal(eco.tierAlvoJuiz, "medium");
  assert.equal(eco.cartaoFimFaseImplementacao, "aviso");
  assert.equal(eco.segurancaEstreita, "aviso");
  assert.equal(eco.guardaPlano, "avisa");
  assert.deepEqual(eco.portaoEncadeamento, { exigeArtefatos: false, exigeSuposicoesRevisadas: false });
  assert.deepEqual(eco.indisponiveis, []);

  const eq = politicaDe("equilibrada");
  assert.equal(eq.devolucoesG0, 3);
  assert.equal(eq.verificadorDesign, "por_fase");
  assert.equal(eq.revisorCodigo, "por_fase");
  assert.equal(eq.rodadasCorrecao, 1);
  assert.equal(eq.tierAlvoJuiz, "medium");
  assert.equal(eq.cartaoFimFaseImplementacao, "aviso");
  assert.equal(eq.segurancaEstreita, "no_juiz");
  assert.equal(eq.guardaPlano, "restaura");
  assert.deepEqual(eq.portaoEncadeamento, { exigeArtefatos: true, exigeSuposicoesRevisadas: false });

  const forte = politicaDe("forte");
  assert.equal(forte.devolucoesG0, 3);
  assert.equal(forte.verificadorDesign, "por_tarefa");
  assert.equal(forte.revisorCodigo, "por_tarefa");
  assert.equal(forte.rodadasCorrecao, 2);
  assert.equal(forte.tierAlvoJuiz, "medium");
  assert.equal(forte.cartaoFimFaseImplementacao, "bloqueia");
  assert.equal(forte.segurancaEstreita, "passada_propria");
  assert.equal(forte.guardaPlano, "restaura");
  assert.deepEqual(forte.portaoEncadeamento, { exigeArtefatos: true, exigeSuposicoesRevisadas: true });

  // com tecnicasAtivas vazio: peças dependentes de técnicas desligadas não são prometidas
  const forteDesligado = politicaDe("forte", { tecnicasAtivas: new Set() });
  assert.equal(forteDesligado.revisorCodigo, "nenhum");
  assert.equal(forteDesligado.segurancaEstreita, "no_juiz");
  assert.equal(forteDesligado.verificadorDesign, "por_tarefa", "verificador de design já existe e segue ativo");
  assert.ok(forteDesligado.indisponiveis.includes("Revisão independente de código"));
  assert.ok(forteDesligado.indisponiveis.includes("Passada dedicada de segurança"));

  // ligando todas as técnicas: indisponiveis esvazia
  const forteCompleto = politicaDe("forte", { tecnicasAtivas: new Set(Object.values(TECNICAS_VERIFICACAO)) });
  assert.deepEqual(forteCompleto.indisponiveis, []);
  assert.equal(forteCompleto.revisorCodigo, "por_tarefa");
  assert.equal(forteCompleto.segurancaEstreita, "passada_propria");

  // recomendarNivel
  assert.equal(recomendarNivel({ kind: "web", resumo: "Painel simples de notas com banco de dados local" }).nivel, "equilibrada");
  assert.equal(recomendarNivel({ kind: "web", resumo: "Loja online com checkout e pagamentos via Pix" }).nivel, "forte");
  assert.equal(recomendarNivel({ kind: "mobile", resumo: "App para prontuário de pacientes em clínica" }).nivel, "forte");
  assert.equal(recomendarNivel({ kind: "web", resumo: "Portal com autenticação SSO e controle de acesso" }).nivel, "forte");

  // montarCartaoNivel: recomendada primeiro, válido no motor de cartões e zero jargão interno
  const recForte = recomendarNivel({ kind: "web", resumo: "Sistema de pagamentos recorrentes" });
  const cartao = montarCartaoNivel({
    id: "verif-1",
    benchId: "produto",
    recomendacao: recForte,
    custoMedido: { equilibrada: "US$ 4 a 8" },
    tecnicasAtivas: new Set(),
  });
  assert.equal(cartao.ask.kind, "verificacao");
  assert.deepEqual(cartao.ask.opts, ["Forte", "Equilibrada", "Econômica"]);
  assert.equal(cartao.ask.recomendada, "Forte");
  assert.equal(validarCartao(cartao.ask), null);
  assert.match(cartao.texto, /US\$ 4 a 8/);
  assert.match(cartao.texto, /ainda não medido/i);
  assert.match(cartao.texto, /Ainda não disponíveis/);
  assert.doesNotMatch(cartao.texto, /\b(G0|GATE P|GATE A|D1|D2|LLM|stopKind|tier|slop|handoff)\b/);

  const cartaoEq = montarCartaoNivel({
    id: "verif-2",
    recomendacao: recomendarNivel({ kind: "web", resumo: "Agenda pessoal" }),
  });
  assert.deepEqual(cartaoEq.ask.opts, ["Equilibrada", "Forte", "Econômica"]);
  assert.equal(cartaoEq.ask.recomendada, "Equilibrada");
  assert.equal(validarCartao(cartaoEq.ask), null);
});

// ---------------------------------------------------------------- ECON-06: escolherModeloVerificador

test("ECON-06: escolherModeloVerificador recusa light, respeita fixado e escolhe medium mais barato de outro fabricante", () => {
  const catalogo = [
    { id: "anthropic/claude-opus-5-5", nivel: "heavy", entrada: 4, saida: 20 },
    { id: "anthropic/claude-sonnet-5-5", nivel: "medium", entrada: 2, saida: 10 },
    { id: "anthropic/claude-haiku-5-5", nivel: "light", entrada: 0.25, saida: 1.25 },
    { id: "openai/gpt-5.5", nivel: "heavy", entrada: 5, saida: 30 },
    { id: "openai/gpt-5-medium", nivel: "medium", entrada: 2, saida: 10 },
    { id: "google/gemini-2.5-pro", nivel: "medium", entrada: 1.25, saida: 10 },
    { id: "google/gemini-2.5-flash-lite", nivel: "light", entrada: 0.05, saida: 0.2 },
  ];

  // recusa modelo light fixado pelo usuário (D9)
  const recLight = escolherModeloVerificador({
    fixado: "anthropic/claude-haiku-5-5",
    catalogo,
    excluirFabricantes: new Set(["anthropic"]),
    fabricanteDe,
  });
  assert.equal(recLight.modelo, undefined);
  assert.match(recLight.recusado ?? "", /light/i);

  // respeita modelo fixado não-light
  const fixadoOk = escolherModeloVerificador({
    fixado: "openai/gpt-5.5",
    catalogo,
    excluirFabricantes: new Set(["anthropic"]),
    fabricanteDe,
  });
  assert.equal(fixadoOk.modelo, "openai/gpt-5.5");
  assert.equal(fixadoOk.origem, "fixado");
  assert.equal(fixadoOk.recusado, undefined);

  // escolhe o medium mais barato de outro fabricante (google/gemini-2.5-pro: 11.25 < openai/gpt-5-medium: 12)
  const outro = escolherModeloVerificador({
    catalogo,
    excluirFabricantes: new Set(["anthropic"]),
    fabricanteDe,
  });
  assert.equal(outro.modelo, "google/gemini-2.5-pro");
  assert.equal(outro.origem, "outro-fabricante");
  assert.equal(outro.mesmoFabricante, false);
  assert.equal(outro.aviso, undefined);

  // quando todos os outros fabricantes estão excluídos, cai no medium mais barato do mesmo fabricante com aviso (sem travar)
  const mesmo = escolherModeloVerificador({
    catalogo: [
      { id: "anthropic/claude-sonnet-5-5", nivel: "medium", entrada: 2, saida: 10 },
      { id: "anthropic/claude-haiku-5-5", nivel: "light", entrada: 0.25, saida: 1.25 },
    ],
    excluirFabricantes: new Set(["anthropic"]),
    fabricanteDe,
  });
  assert.equal(mesmo.modelo, "anthropic/claude-sonnet-5-5");
  assert.equal(mesmo.origem, "mesmo-fabricante");
  assert.equal(mesmo.mesmoFabricante, true);
  assert.ok(mesmo.aviso && mesmo.aviso.length > 0);

  // catálogo só com light: recusa claramente
  const soLight = escolherModeloVerificador({
    catalogo: [{ id: "google/gemini-2.5-flash-lite", nivel: "light", entrada: 0.05, saida: 0.2 }],
    excluirFabricantes: new Set(["anthropic"]),
    fabricanteDe,
  });
  assert.equal(soLight.modelo, undefined);
  assert.match(soLight.recusado ?? "", /light/i);
});
