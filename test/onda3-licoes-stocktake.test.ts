import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, test } from "node:test";
import { ROOT } from "../src/core/config.js";
import { explicarFalha } from "../src/core/falhas.js";
import {
  coletarSinaisParaLicoes,
  formatarLicoesAprovadas,
  LicoesStore,
  normalizarChaveSinal,
  sinalDeFalha,
  type SinalLicao,
} from "../src/tecnicas/licoes.js";
import { MetricStore } from "../src/tecnicas/metricas.js";
import { TecnicaRegistry, type Tecnica } from "../src/tecnicas/registry.js";
import {
  gerarStocktakeTecnicas,
  hashTecnica,
  lerMetricasStocktakeSomenteLeitura,
  metricasStocktakeDeStore,
  type RelatorioStocktake,
} from "../src/tecnicas/stocktake.js";

/**
 * Testes da trilha D2 da Onda 3 (US$ 0, zero chamadas pagas de LLM):
 * - ECON-16: Lições com aprovação humana (`src/tecnicas/licoes.ts`, `tecnicas/licoes-automaticas/tecnica.yaml`)
 * - ECON-21: Inventário periódico de técnicas (`src/tecnicas/stocktake.ts`, `scripts/stocktake-tecnicas.mjs`)
 */

const DAY_MS = 86_400_000;
const TECNICAS_DIR = resolve(ROOT, "tecnicas");
const ECC_DIR = resolve(ROOT, "bancadas", "ecc");
const TSX_CLI = resolve(ROOT, "node_modules", "tsx", "dist", "cli.mjs");
const STOCKTAKE_SCRIPT = resolve(ROOT, "scripts", "stocktake-tecnicas.mjs");

function mkTecnica(overrides: Partial<Tecnica> & { id: string }): Tecnica {
  return {
    tipo: "verificador",
    versao: "1",
    nome: overrides.id,
    descricao: `Descrição única da técnica ${overrides.id}`,
    autor: "Armes",
    ativa: true,
    origem: "embutida",
    escopo: ["bancada"],
    dados: { regra: `Regra exclusiva da técnica ${overrides.id}` },
    pasta: "",
    ...overrides,
  };
}

describe("ECON-16 — Lições com aprovação humana", () => {
  test("normalizarChaveSinal normaliza acentos, caixa, espaços e pontuação de forma determinística", () => {
    assert.equal(normalizarChaveSinal("  Faltou Validar BOLA!! "), "faltou-validar-bola");
    assert.equal(normalizarChaveSinal("Faltou validar BOLA"), normalizarChaveSinal("FALTOU   VALIDAR: bola"));
    assert.equal(normalizarChaveSinal("   ...   "), "");
  });

  test("2 ocorrências NÃO geram proposta; 3 ocorrências iguais geram 1 proposta pendente", () => {
    const baseTs = 1_700_000_000_000;
    const doisSinais: SinalLicao[] = [
      { fonte: "ajuste_usuario", chave: "Validar autorização BOLA", resumo: "Faltou validar autorização por objeto", bancada: "backend", projetoId: "p1", ts: baseTs },
      { fonte: "parecer", chave: "validar autorizacao bola!", resumo: "Ausência de checagem BOLA na rota DELETE", bancada: "backend", projetoId: "p2", ts: baseTs + 1000 },
    ];

    assert.deepEqual(coletarSinaisParaLicoes(doisSinais), [], "2 ocorrências nunca viram candidata com limiar padrão 3");

    const store = new LicoesStore(":memory:");
    try {
      const res2 = store.sincronizarSinais(doisSinais);
      assert.equal(res2.criadas.length, 0);
      assert.equal(store.listar().length, 0);

      const tresSinais: SinalLicao[] = [
        ...doisSinais,
        { fonte: "ajuste_usuario", chave: "VALIDAR AUTORIZAÇÃO BOLA", resumo: "Endpoint retorna recurso de outro usuário", bancada: "backend", projetoId: "p3", ts: baseTs + 2000 },
      ];
      const res3 = store.sincronizarSinais(tresSinais);
      assert.equal(res3.criadas.length, 1);
      const proposta = res3.criadas[0];
      assert.equal(proposta.chave, "validar-autorizacao-bola");
      assert.equal(proposta.status, "pendente");
      assert.equal(proposta.ocorrencias, 3);
      assert.equal(proposta.evidencias.length, 3);
      assert.equal(proposta.versao, 1);
      assert.equal(proposta.destino, "checklist_juiz");
      assert.match(proposta.proveniencia, /3 ocorrências/);
      assert.match(proposta.proveniencia, /backend/);

      // Nada muda no comportamento antes da aprovação humana
      assert.deepEqual(store.aprovadasPara("checklist_juiz"), []);
      assert.deepEqual(store.aprovadasPara("descricao_ferramenta"), []);
      assert.equal(formatarLicoesAprovadas(store.listar()), "");
    } finally {
      store.close();
    }
  });

  test("aprovar move para aprovada e expõe em aprovadasPara; rejeitar impede a mesma chave de voltar mesmo com 5+ novos sinais", () => {
    const db = new DatabaseSync(":memory:");
    const store = new LicoesStore(db);
    try {
      const ts = 1_700_000_000_000;
      const sinais: SinalLicao[] = [
        // Grupo A: checklist_juiz (3 ocorrências)
        { fonte: "parecer", chave: "contraste-botao-primario", resumo: "Botão primário com contraste insuficiente", bancada: "design", projetoId: "p1", ts },
        { fonte: "ajuste_usuario", chave: "Contraste Botão Primário", resumo: "Ajustar contraste do botão primário", bancada: "design", projetoId: "p2", ts: ts + 10 },
        { fonte: "observacao", chave: "contraste botao primario!", resumo: "Contraste abaixo de WCAG AA no botão", bancada: "design", projetoId: "p3", ts: ts + 20 },
        // Grupo B: descricao_ferramenta (3 ocorrências)
        { fonte: "falha", chave: "edit_file-sem-contexto", resumo: "Uso de edit_file falhou por falta de contexto único", bancada: "codigo", projetoId: "p1", ts },
        { fonte: "falha", chave: "edit_file sem contexto", resumo: "edit_file retornou múltiplos trechos iguais", bancada: "codigo", projetoId: "p2", ts: ts + 10 },
        { fonte: "observacao", chave: "EDIT_FILE sem contexto!", resumo: "Incluir mais linhas de contexto ao chamar edit_file", bancada: "codigo", projetoId: "p3", ts: ts + 20 },
      ];

      const r1 = store.sincronizarSinais(sinais);
      assert.equal(r1.criadas.length, 2);
      assert.equal(store.listar({ status: "pendente" }).length, 2);

      // Antes da aprovação humana, nenhuma entra em aprovadasPara
      assert.deepEqual(store.aprovadasPara("checklist_juiz"), []);
      assert.deepEqual(store.aprovadasPara("descricao_ferramenta"), []);

      // Atualiza contagem enquanto ainda pendente
      const rUpd = store.sincronizarSinais([
        ...sinais,
        { fonte: "parecer", chave: "contraste-botao-primario", resumo: "Contraste insuficiente no CTA", bancada: "design", projetoId: "p4", ts: ts + 30 },
      ]);
      assert.equal(rUpd.atualizadas.length, 1);
      assert.equal(rUpd.atualizadas[0].ocorrencias, 4);

      const propA = store.obterPorChave("contraste-botao-primario")!;
      const propB = store.obterPorChave("edit_file-sem-contexto")!;
      assert.equal(propA.destino, "checklist_juiz");
      assert.equal(propB.destino, "descricao_ferramenta");

      // Aprovar B pela tela de Técnicas
      const aprovadaB = store.decidir(propB.id, "aprovar", "Reduz falhas repetidas em edit_file");
      assert.equal(aprovadaB.status, "aprovada");
      assert.ok(typeof aprovadaB.decididaEm === "number" && aprovadaB.decididaEm > 0);
      assert.equal(aprovadaB.motivoDecisao, "Reduz falhas repetidas em edit_file");

      const paraFerramenta = store.aprovadasPara("descricao_ferramenta");
      assert.equal(paraFerramenta.length, 1);
      assert.equal(paraFerramenta[0].id, propB.id);
      assert.deepEqual(store.aprovadasPara("checklist_juiz"), []);
      assert.match(formatarLicoesAprovadas(paraFerramenta), /\[v1 · ECON-16/);

      // Rejeitar A pela tela de Técnicas
      const rejeitadaA = store.decidir(propA.id, "rejeitar", "Caso específico de um tema");
      assert.equal(rejeitadaA.status, "rejeitada");
      assert.equal(rejeitadaA.motivoDecisao, "Caso específico de um tema");

      // Enviar mais 5 sinais da mesma chave rejeitada NÃO pode recriar nem reabrir a proposta!
      const cincoNovos: SinalLicao[] = Array.from({ length: 5 }, (_, i) => ({
        fonte: "ajuste_usuario" as const,
        chave: "Contraste Botão Primário",
        resumo: `Novo ajuste #${i + 1} no botão primário`,
        bancada: "design",
        projetoId: `p-extra-${i}`,
        ts: ts + 100 + i,
      }));
      const rRej = store.sincronizarSinais(cincoNovos);
      assert.equal(rRej.criadas.length, 0);
      assert.equal(rRej.atualizadas.length, 0);
      assert.deepEqual(rRej.ignoradasRejeitadas, ["contraste-botao-primario"]);
      assert.equal(store.listar({ status: "pendente" }).length, 0);
      assert.equal(store.listar({ status: "rejeitada" }).length, 1);
      assert.equal(store.obter(propA.id)?.status, "rejeitada");
      assert.deepEqual(store.aprovadasPara("checklist_juiz"), []);
    } finally {
      db.close();
    }
  });

  test("sinalDeFalha integra com src/core/falhas.ts e gera chave estável", () => {
    const falha = explicarFalha("implementador falhou: 3 saídas idênticas seguidas");
    const s1 = sinalDeFalha(falha, { bancada: "codigo", projetoId: "p1", ts: 100 });
    const s2 = sinalDeFalha(falha, { bancada: "codigo", projetoId: "p2", ts: 200 });
    const s3 = sinalDeFalha(falha, { bancada: "codigo", projetoId: "p3", ts: 300 });
    assert.equal(s1.fonte, "falha");
    assert.equal(s1.chave, s2.chave);
    const candidatas = coletarSinaisParaLicoes([s1, s2, s3]);
    assert.equal(candidatas.length, 1);
    assert.equal(candidatas[0].ocorrencias, 3);
  });

  test("técnica embutida tecnicas/licoes-automaticas carrega sem issues com ativa: false e escopo: [bancada]", () => {
    const reg = new TecnicaRegistry({
      fontes: [{ dir: TECNICAS_DIR, origem: "embutida" }],
      eccDir: ECC_DIR,
    });
    assert.deepEqual(reg.issues(), []);
    const t = reg.get("licoes-automaticas");
    assert.ok(t, "licoes-automaticas deve estar registrada");
    assert.equal(t.origem, "embutida");
    assert.equal(t.ativa, false);
    assert.deepEqual(t.escopo, ["bancada"]);
    assert.equal(t.versao, "1");
  });
});

describe("ECON-21 — Inventário periódico de técnicas (Stocktake)", () => {
  test("cobre TODAS as técnicas reais de TecnicaRegistry + ECC com hash sha-256 determinístico", () => {
    const reg = new TecnicaRegistry({
      fontes: [{ dir: TECNICAS_DIR, origem: "embutida" }],
      eccDir: ECC_DIR,
    });
    assert.deepEqual(reg.issues(), []);
    const todas = reg.list();
    assert.ok(todas.length >= 15, `esperado >= 15 técnicas (ECC + embutidas), obteve ${todas.length}`);
    assert.ok(todas.some((t) => t.id === "licoes-automaticas"));
    assert.ok(todas.some((t) => t.origem === "ecc"));

    const agora = 1_750_000_000_000;
    const rel1 = gerarStocktakeTecnicas({
      tecnicas: todas,
      metricasDe: () => ({ amostras: 0, taxaSucesso: null, ultimoUsoEm: null }),
      agora,
    });
    const rel2 = gerarStocktakeTecnicas({
      tecnicas: todas,
      metricasDe: () => ({ amostras: 0, taxaSucesso: null, ultimoUsoEm: null }),
      agora,
    });

    assert.equal(rel1.total, todas.length);
    assert.equal(rel1.itens.length, todas.length);
    assert.equal(rel1.semDisparo60d, 0);
    assert.deepEqual(
      rel1.itens.map((i) => i.id).sort(),
      todas.map((t) => t.id).sort(),
      "relatório deve cobrir 100% das técnicas do registro",
    );

    for (let i = 0; i < rel1.itens.length; i++) {
      const it = rel1.itens[i];
      assert.match(it.hash, /^[a-f0-9]{64}$/, `hash SHA-256 válido para ${it.id}`);
      assert.equal(it.hash, rel2.itens[i].hash, `hash determinístico para ${it.id}`);
      assert.equal(it.hash, hashTecnica(todas[i]));
      assert.equal(it.veredito, "nao_medido", `técnica ${it.id} com 0 amostras deve ser nao_medido`);
      assert.notEqual(it.veredito, "aposentar", `técnica ${it.id} sem amostras JAMAIS pode receber aposentar`);
    }

    assert.match(rel1.resumoMarkdown, /# Inventário periódico de técnicas/);
    assert.match(rel1.resumoMarkdown, /licoes-automaticas/);
    assert.match(rel1.resumoMarkdown, /Não medido/);
  });

  test("regras de veredito: nao_medido, manter, melhorar, atualizar/aposentar (>= 60d) e fundir", () => {
    const agora = 1_750_000_000_000;
    const tecnicas: Tecnica[] = [
      mkTecnica({ id: "sem-amostras-ativa", ativa: true }),
      mkTecnica({ id: "sem-amostras-desativada", ativa: false }),
      mkTecnica({ id: "saudavel", ativa: true }),
      mkTecnica({ id: "baixa-taxa", ativa: true }),
      mkTecnica({ id: "inativa-75d", ativa: true }),
      mkTecnica({ id: "inativa-150d", ativa: true }),
      mkTecnica({
        id: "dup-a",
        tipo: "verificador",
        descricao: "Conferir contratos OpenAPI antes de encerrar a entrega.",
        dados: { regra: "Validar schema OpenAPI 3.1" },
      }),
      mkTecnica({
        id: "dup-b",
        tipo: "verificador",
        descricao: "  conferir contratos openapi antes de encerrar a entrega! ",
        dados: { regra: "Validar schema OpenAPI 3.1" },
      }),
    ];

    const metricas: Record<string, { amostras: number; taxaSucesso: number | null; ultimoUsoEm?: number | null }> = {
      "sem-amostras-ativa": { amostras: 0, taxaSucesso: null, ultimoUsoEm: null },
      "sem-amostras-desativada": { amostras: 0, taxaSucesso: null, ultimoUsoEm: agora - 200 * DAY_MS },
      saudavel: { amostras: 12, taxaSucesso: 0.92, ultimoUsoEm: agora - 5 * DAY_MS },
      "baixa-taxa": { amostras: 6, taxaSucesso: 0.33, ultimoUsoEm: agora - 2 * DAY_MS },
      "inativa-75d": { amostras: 8, taxaSucesso: 0.875, ultimoUsoEm: agora - 75 * DAY_MS },
      "inativa-150d": { amostras: 4, taxaSucesso: 0.75, ultimoUsoEm: agora - 150 * DAY_MS },
      "dup-a": { amostras: 5, taxaSucesso: 0.8, ultimoUsoEm: agora - 3 * DAY_MS },
      "dup-b": { amostras: 5, taxaSucesso: 0.8, ultimoUsoEm: agora - 4 * DAY_MS },
    };

    const rel = gerarStocktakeTecnicas({
      tecnicas,
      metricasDe: (id) => metricas[id],
      agora,
      diasInativo: 60,
    });

    const byId = new Map(rel.itens.map((i) => [i.id, i]));

    // REGRA OBRIGATÓRIA: amostras === 0 => SEMPRE nao_medido, NUNCA aposentar
    assert.equal(byId.get("sem-amostras-ativa")?.veredito, "nao_medido");
    assert.equal(byId.get("sem-amostras-desativada")?.veredito, "nao_medido");
    assert.notEqual(byId.get("sem-amostras-desativada")?.veredito, "aposentar");

    // Saudável => manter
    assert.equal(byId.get("saudavel")?.veredito, "manter");
    assert.equal(byId.get("saudavel")?.diasSemDisparo, 5);

    // amostras >= 5 e taxaSucesso < 0.5 => melhorar
    assert.equal(byId.get("baixa-taxa")?.veredito, "melhorar");
    assert.match(byId.get("baixa-taxa")!.motivo, /33%/);

    // Ativa com amostras > 0 e sem disparo >= 60 dias => atualizar ou aposentar
    const it75 = byId.get("inativa-75d")!;
    assert.ok(it75.veredito === "atualizar" || it75.veredito === "aposentar", `esperado atualizar ou aposentar, obteve ${it75.veredito}`);
    assert.equal(it75.diasSemDisparo, 75);

    const it150 = byId.get("inativa-150d")!;
    assert.equal(it150.veredito, "aposentar");
    assert.equal(it150.diasSemDisparo, 150);
    assert.equal(rel.semDisparo60d, 2);

    // Pares similares => fundir
    assert.equal(byId.get("dup-a")?.veredito, "fundir");
    assert.equal(byId.get("dup-b")?.veredito, "fundir");
    assert.deepEqual(byId.get("dup-a")?.similares, ["dup-b"]);
    assert.deepEqual(byId.get("dup-b")?.similares, ["dup-a"]);
  });

  test("lerMetricasStocktakeSomenteLeitura e metricasStocktakeDeStore lêem métricas reais sem modificar arquivos", () => {
    const dir = mkdtempSync(join(tmpdir(), "armes-stocktake-"));
    try {
      const dbPath = join(dir, "metricas.db");
      const ausentePath = join(dir, "nao-existe.db");

      // Banco inexistente NÃO é criado
      const vazio = lerMetricasStocktakeSomenteLeitura(ausentePath);
      assert.equal(vazio.size, 0);
      assert.equal(existsSync(ausentePath), false, "leitura somente leitura nunca cria banco ausente");

      // Popula um MetricStore real em disco e fecha
      const store = new MetricStore(dbPath);
      const t1 = 1_740_000_000_000;
      const t2 = 1_741_000_000_000;
      store.registrar({
        run: "r1",
        origem: "bancada",
        projeto: "p1",
        modelo: "demo/m",
        custo: 0.01,
        sucesso: true,
        turnos: 2,
        status: "done",
        tecnicas: [{ id: "perfil-v17", versao: "17" }],
        ts: t1,
      });
      store.registrar({
        run: "r2",
        origem: "bancada",
        projeto: "p1",
        modelo: "demo/m",
        custo: 0.02,
        sucesso: false,
        turnos: 3,
        status: "error",
        tecnicas: [{ id: "perfil-v17", versao: "17" }],
        ts: t2,
      });

      const viaStore = metricasStocktakeDeStore(store)("perfil-v17");
      assert.equal(viaStore.amostras, 2);
      assert.equal(viaStore.taxaSucesso, 0.5);
      assert.equal(viaStore.ultimoUsoEm, t2);
      store.close();

      const mtimeAntes = statSync(dbPath).mtimeMs;
      const bytesAntes = readFileSync(dbPath);

      const lidas = lerMetricasStocktakeSomenteLeitura(dbPath);
      const m = lidas.get("perfil-v17");
      assert.ok(m);
      assert.equal(m.amostras, 2);
      assert.equal(m.taxaSucesso, 0.5);
      assert.equal(m.ultimoUsoEm, t2);

      assert.equal(statSync(dbPath).mtimeMs, mtimeAntes, "arquivo SQLite não deve ser modificado");
      assert.equal(Buffer.compare(readFileSync(dbPath), bytesAntes), 0, "conteúdo do SQLite permanece idêntico");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("CLI scripts/stocktake-tecnicas.mjs --json retorna JSON válido e não modifica nenhum arquivo do repo", () => {
    const dirTmp = mkdtempSync(join(tmpdir(), "armes-stocktake-cli-"));
    try {
      const dbInexistente = join(dirTmp, "inexistente.db");
      const licoesYamlPath = resolve(TECNICAS_DIR, "licoes-automaticas", "tecnica.yaml");
      const eccManifestPath = resolve(ECC_DIR, "manifest.json");
      const licoesAntes = readFileSync(licoesYamlPath, "utf8");
      const eccAntes = readFileSync(eccManifestPath, "utf8");

      const stdoutJson = execFileSync(
        process.execPath,
        [TSX_CLI, STOCKTAKE_SCRIPT, "--json", "--db", dbInexistente],
        { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );

      const rel = JSON.parse(stdoutJson) as RelatorioStocktake;
      assert.equal(typeof rel.geradoEm, "number");
      assert.equal(rel.total, rel.itens.length);
      assert.ok(rel.total >= 15);
      assert.ok(rel.itens.some((i) => i.id === "licoes-automaticas"));
      assert.ok(rel.itens.some((i) => i.id === "perfil-v17"));
      assert.ok(rel.itens.some((i) => i.id === "01-api-design-rest-openapi"));
      assert.ok(rel.itens.every((i) => i.veredito === "nao_medido"), "sem banco, todos os itens saem nao_medido e nunca aposentar");
      assert.equal(typeof rel.resumoMarkdown, "string");
      assert.ok(rel.resumoMarkdown.includes("# Inventário periódico de técnicas"));

      // Modo Markdown padrão também funciona sem gravar nada
      const stdoutMd = execFileSync(
        process.execPath,
        [TSX_CLI, STOCKTAKE_SCRIPT, "--db", dbInexistente],
        { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
      assert.match(stdoutMd, /# Inventário periódico de técnicas/);
      assert.match(stdoutMd, /licoes-automaticas/);

      // Confirma que nenhum arquivo foi criado ou alterado
      assert.equal(existsSync(dbInexistente), false, "CLI nunca cria arquivo de banco inexistente");
      assert.equal(readFileSync(licoesYamlPath, "utf8"), licoesAntes);
      assert.equal(readFileSync(eccManifestPath, "utf8"), eccAntes);
    } finally {
      rmSync(dirTmp, { recursive: true, force: true });
    }
  });
});
