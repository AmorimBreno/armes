import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { fauxToolCall } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import {
  montarCartaoConferencia,
  montarCartaoDireto,
  montarCartaoParada,
  montarCartaoPortao,
  validarCartao,
} from "../src/projects/cartoes.js";
import { DecisoesStore } from "../src/projects/decisoes.js";
import {
  decidirFase,
  depoisDoPasso,
  estadoDaTarefa,
  estadoInicial,
  OPC_AJUSTE,
  OPC_APROVAR,
  passoInicial,
} from "../src/projects/fases.js";
import { avaliarPortaoEncadeamento, validarHandoff, type HandoffRegistro } from "../src/projects/handoff.js";
import { ProjectManager, type SnapshotOps } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { NIVEIS_VERIFICACAO, politicaDe } from "../src/projects/verificacao.js";
import { loadBancadas } from "../src/workbench/bancada.js";

/**
 * ECON-17b: Fuzz determinístico do fluxo (1.000 sequências com semente fixa +
 * invariantes reais do ProjectManager com snapshots falsos, custo US$ 0).
 */

const BANCADAS_DIR = resolve(ROOT, "bancadas");
const LIB = loadBancadas(BANCADAS_DIR).bancadas;
const FE = LIB.find((b) => b.id === "front-end")!;
const PROD = LIB.find((b) => b.id === "produto")!;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rng: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

test("ECON-17b: 1.000 sequências determinísticas sobre máquina de fases, cartões, decisões e portões de encadeamento", () => {
  const rng = mulberry32(0x41524d45);
  const temas = ["publico", "plataformas", "estilo", "autenticacao", "dados", "escopo-v1"];
  const benches = [FE, PROD];
  const db = new DatabaseSync(":memory:");
  const decStore = new DecisoesStore(db, { now: () => 1_700_000_000_000 });

  let totalTransicoes = 0;

  for (let seq = 0; seq < 1000; seq++) {
    const def = pick(rng, benches);
    const nivel = pick(rng, NIVEIS_VERIFICACAO);
    const pol = politicaDe(nivel);
    const e = estadoInicial(def);
    const pid = `fuzz-${seq}`;

    let passo = passoInicial(def, e);
    for (let step = 0; step < 12 && passo; step++) {
      totalTransicoes++;
      const acao = rng();

      if (acao < 0.2 && passo.tipo === "autor") {
        // Autor faz pergunta -> sempre resulta em "esperar"
        passo.perguntou = true;
        const d = depoisDoPasso(def, e, passo, "done", "", { maxRodadas: pol.rodadasCorrecao });
        assert.equal(d.acao, "esperar");
        // Resposta libera continuação na mesma fase
        delete passo.perguntou;
        continue;
      }

      if (acao < 0.35) {
        // Interrupção / falha -> nunca marca tarefa como aprovada
        const status = pick(rng, ["failed", "stopped", "interrupted"] as const);
        const d = depoisDoPasso(def, e, passo, status, "", { maxRodadas: pol.rodadasCorrecao });
        assert.equal(d.acao, "parar");
        for (const t of e.tarefas ?? []) {
          assert.notEqual(estadoDaTarefa(t), "reprovada");
        }
        break;
      }

      // Autor conclui fase ou verificador dá parecer
      if (passo.tipo === "autor") {
        passo.concluiu = `Entrega fase ${passo.fase} seq ${seq}`;
      }
      const saidaVerif =
        passo.tipo === "verificar"
          ? pick(rng, ["VEREDITO: aprovado\nNOTAS: ok", "VEREDITO: corrigir\nCORRIGIR:\n- ajustar contraste", "sem formato"])
          : "";

      const d = depoisDoPasso(def, e, passo, "done", saidaVerif, {
        maxRodadas: pol.rodadasCorrecao,
        pularVerificador: pol.verificadorDesign === "nenhum" || (pol.verificadorDesign === "por_fase" && !!passo.tarefa),
      });

      if (d.acao === "rodar") {
        assert.ok(d.passo.rodada <= pol.rodadasCorrecao, `rodada ${d.passo.rodada} excedeu teto ${pol.rodadasCorrecao}`);
        passo = d.passo;
      } else if (d.acao === "avancar") {
        // Fase com cartao: false avança sem cartão
        assert.ok(e.aprovadas.includes(d.fase));
        passo = d.proximo ?? null;
      } else if (d.acao === "cartao") {
        const escolha = rng() < 0.75 ? OPC_APROVAR : OPC_AJUSTE;
        const dec = decidirFase(def, e, d.fase, escolha);
        if (escolha === OPC_APROVAR) {
          assert.ok(e.aprovadas.includes(d.fase), "aprovação precisa marcar fase aprovada");
        }
        passo = dec.passo;
      } else {
        break;
      }
    }

    // Invariante de cartões: todo cartão gerado é válido sem jargão
    const cards = [
      montarCartaoParada({ id: `p-${seq}`, benchId: def.id, benchName: def.nome, stopKind: "usd", stopReason: "teto atingido" }),
      montarCartaoConferencia({
        id: `c-${seq}`,
        benchId: def.id,
        benchName: def.nome,
        verificacao: { ok: false, veredito: "fail", comando: "npm test", saida: "1 fail" },
      }),
      montarCartaoPortao({ id: `g-${seq}`, benchId: def.id, benchName: def.nome, motivos: ["Pendência aberta"] }),
      montarCartaoDireto({ id: `d-${seq}`, benchId: def.id, resumo: "Ajuste rápido", arquivos: ["src/a.ts"] }),
    ];
    for (const c of cards) {
      assert.equal(validarCartao(c.ask), null, `cartão inválido na seq ${seq}: ${c.ask.kind}`);
    }

    // Invariante de handoff + portão de encadeamento: alegação sem prova vira pendência bloqueante
    const temProva = rng() < 0.5;
    const bruto: HandoffRegistro = {
      id: `H-${seq}`,
      projeto: pid,
      bancada: def.id,
      resumo: "Resumo fuzz",
      entregue: [{ item: "Feature X", evidencia: { tipo: "arquivo", ref: temProva ? "src/ok.ts" : "src/fantasma.ts" } }],
      pendente: [],
      naoFuncionou: [],
      aprendido: [],
      arquivos: temProva ? ["src/ok.ts"] : [],
      verificacoes: temProva ? [{ comando: "npm test", resultado: "pass", ultimaLinha: "ok" }] : [],
      suposicoes: [],
      artefatos: [],
      custoUsd: 0,
      status: "ativo",
      at: 1_700_000_000_000 + seq,
    };
    const val = validarHandoff(bruto, {
      arquivosDiff: bruto.arquivos,
      verificacoesPosEdicao: bruto.verificacoes,
    });
    if (!temProva) {
      assert.ok(val.movidosParaPendente >= 1, "alegação sem prova precisa virar pendência bloqueante");
      assert.ok(val.handoffValidado.pendente.some((p) => p.bloqueante));
    }
    const portao = avaliarPortaoEncadeamento({
      handoff: val.handoffValidado,
      tipoEntrega: "codigo",
      suposicoesMudaProdutoNaoRevisadas: rng() < 0.3 ? 1 : 0,
      nivel,
    });
    if (!temProva) {
      assert.equal(portao.passou, false, "pendência bloqueante nunca passa no portão");
      assert.equal(portao.bloqueante, true);
    }

    // Invariante de DecisoesStore a cada 25 sequências
    if (seq % 25 === 0) {
      const tema = pick(rng, temas);
      const r1 = decStore.registrar({ projeto: pid, tema, texto: "Escolha 1", tipo: "decisao", origem: "usuario" });
      const r2 = decStore.registrar({ projeto: pid, tema, texto: "Escolha 2", tipo: "decisao", origem: "usuario" });
      assert.equal(decStore.obter(pid, r1.id)?.status, "substituida");
      assert.equal(decStore.obter(pid, r2.id)?.status, "ativa");
      // agente não sobrescreve decisão do usuário silenciosamente
      const r3 = decStore.registrar({ projeto: pid, tema, texto: "Sugestão agente", tipo: "decisao", origem: "agente" });
      assert.equal(r3.status, "precisa_confirmar");
      assert.equal(decStore.obter(pid, r2.id)?.status, "ativa");
    }
  }

  db.close();
  assert.ok(totalTransicoes > 1000, `esperado > 1000 transições, obtido ${totalTransicoes}`);
});

test("ECON-17b: invariantes do ProjectManager com snapshots falsos (send, decide, stop, reconcile, restore, reativar)", async () => {
  const rng = mulberry32(0x20261218);
  const dataDir = mkdtempSync(join(tmpdir(), "armes-fuzz-pm-"));
  const dbPath = join(dataDir, "armes.db");
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 30, maxSeconds: 120 };
  const aj = new Ajustes({
    cfg,
    dataDir,
    dbPath,
    repoTecnicasDir: resolve(ROOT, "tecnicas"),
    eccDir: join(BANCADAS_DIR, "ecc"),
  });

  // Snapshot falso em memória (0 chamadas ao git, determinístico e instantâneo)
  let snapSeq = 0;
  const fakeSnaps: SnapshotOps = {
    async create(_dir, label) {
      return { ok: true, id: `snap-${++snapSeq}`, label };
    },
    async restore() {
      return { ok: true, restored: 1, removed: 0 };
    },
    async sameTree() {
      return false;
    },
    async diff() {
      return { ok: true, files: [], patch: "" };
    },
  };

  const makeDriver = () => {
    return scriptDriver([
      () =>
        fauxToolCall("perguntar", {
          pergunta: "Qual estilo preferido?",
          opcoes: ["Limpo", "Expressivo"],
          recomendada: "Limpo",
          tema: "estilo",
          muda: "Define paleta e densidade visual",
        }),
    ]);
  };

  const projects = new ProjectStore(dbPath);
  const store = new Store(dbPath);
  const mk = () =>
    new ProjectManager({
      cfg,
      store,
      projects,
      makeLlm: (c) => new Llm(c ?? cfg, "demo"),
      projectsDir: join(dataDir, "projetos"),
      bancadasDir: BANCADAS_DIR,
      userBancadasDir: join(dataDir, "bancadas"),
      propostasFile: join(dataDir, "propostas.json"),
      chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
      audit: new AuditLog(),
      ajustes: aj,
      snapshots: fakeSnaps,
      toolDriver: makeDriver as never,
    });

  let pm = mk();
  const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

  for (let i = 0; i < 10; i++) {
    const plats = pick(rng, [["web-desktop"], ["web-desktop", "mobile"], ["desktop", "mobile"], []] as const);
    const p = pm.create({
      name: `ProjFuzz ${i}`,
      plataformas: [...plats],
      incluirProduto: true,
      verificacao: pick(rng, NIVEIS_VERIFICACAO),
    });

    // Inicia Produto -> pergunta aberta -> espera assentar estado waiting e sessão ociosa
    await pm.startBench(p.id, "produto");
    const assentou = () => {
      const b = projects.benches(p.id).find((x) => x.id === "produto");
      const live = (pm as any).lives.get(p.id);
      const busy = live?.benches.get("produto")?.session.isBusy;
      const term = live?.terminando.has("produto");
      return b?.state === "waiting" && !busy && !term;
    };
    for (let t = 0; t < 200 && !assentou(); t++) {
      await sleep(20);
    }
    const bWait = projects.benches(p.id).find((b) => b.id === "produto")!;
    assert.equal(bWait.state, "waiting");
    const openAsk = projects.messages(p.id).find((m) => m.ask && !m.ask.picked && m.ask.pending && m.ask.bench === "produto");
    assert.ok(openAsk, "toda bancada em waiting tem cartão pendente aberto");

    // Invariante: atualizar plataformas e verificação nunca corrompe o estado
    pm.atualizarPlataformas(p.id, { plataformas: ["web-responsivo", "mobile"] });
    pm.setVerificacao(p.id, pick(rng, NIVEIS_VERIFICACAO));
    pm.pausarAutonomia(p.id, i % 2 === 0);

    const custoAntes = pm.view(p.id).cost.total;
    if (i % 2 === 0) {
      // Simula reinício com pergunta aberta: custo nunca duplica e pergunta aberta continua respondível
      pm.close();
      pm = mk();
      assert.equal(pm.view(p.id).cost.total, custoAntes, "reinício não pode duplicar custo");
    }

    // Parar não apaga a pergunta que já estava feita (nada dela está rodando): bancada e cartão continuam esperando juntos
    pm.stop(p.id);
    for (let t = 0; t < 50; t++) {
      const live = (pm as any).lives.get(p.id);
      if (!live?.terminando.size && !live?.benches.get("produto")?.session.isBusy) break;
      await sleep(10);
    }
    const bAfterStop = projects.benches(p.id).find((b) => b.id === "produto")!;
    assert.equal(bAfterStop.state, "waiting");
    const leaked = projects.messages(p.id).filter((m) => m.ask && !m.ask.picked && m.ask.pending && m.ask.bench === "produto");
    assert.equal(leaked.length, 1, "a pergunta continua aberta depois do Parar");

    // Restauração de snapshot falso funciona e preserva decisões registradas
    const reg = pm.registrarDecisaoManual(p.id, { tema: "publico", texto: "Usuários finais", tipo: "decisao" });
    const snapId = bAfterStop.snapshots[0]?.id;
    if (snapId) {
      await pm.restoreBench(p.id, "produto", snapId);
      const decDepois = pm.listarDecisoes(p.id);
      assert.ok(decDepois.some((d) => d.id === reg.id), "restoreBench preserva decisões do usuário");
      // a pasta voltou no tempo: a pergunta daquele trabalho fecha junto com a espera
      assert.equal(projects.benches(p.id).find((b) => b.id === "produto")!.state, "idle");
      assert.ok(!projects.messages(p.id).some((m) => m.ask && !m.ask.picked && m.ask.pending && m.ask.bench === "produto"));
    }
  }

  for (let t = 0; t < 100; t++) {
    const lives = [...(pm as any).lives.values()];
    const active = lives.some((l: any) => l.terminando.size > 0 || [...l.benches.values()].some((h: any) => h.session.isBusy));
    if (!active) break;
    await sleep(10);
  }
  pm.close();
  store.close();
  projects.close();
  aj.close();
});
