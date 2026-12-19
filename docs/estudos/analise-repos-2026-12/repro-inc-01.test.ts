/**
 * Reprodução do INC-01 pela porta pública (`send`): o chefe responde com o bloco que o BANCADA_HELP manda escrever, e o
 * repasse (`lerPedidosDeBancada`) descarta `aprovar` e `resposta`. Tudo com roteiro, em pasta temporária e sem rede.
 *
 *   npx tsx --test docs/estudos/analise-repos-2026-12/repro-inc-01.test.ts
 *
 * No commit 1405cec só o caso de controle (ajuste) passa. Com CORRIGIDO=1 no ambiente, a mudança proposta no plano é
 * aplicada por fora e os cinco passam. Fica fora do `npm test`; na Onda 0 vira teste de verdade em test/ (ECON-17a).
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fauxToolCall, type Context } from "@earendil-works/pi-ai";
import { AuditLog } from "../../../src/agent/permissions.js";
import { Ajustes } from "../../../src/ajustes/index.js";
import { scriptDriver } from "../../../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../../../src/core/config.js";
import { loadGraphFile } from "../../../src/core/graph/load.js";
import { Llm } from "../../../src/core/llm.js";
import { Store } from "../../../src/core/store.js";
import { ProjectManager } from "../../../src/projects/manager.js";
import { extrairBancadas } from "../../../src/projects/orquestracao.js";
import { ProjectStore } from "../../../src/projects/store.js";

const BANCADAS = resolve(ROOT, "bancadas");
const sleep = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 40_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(25)) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

/** Projeto com a Front-end; o chefe sempre responde com `bloco`, e cada execução do designer pega o próximo roteiro. */
function setup(bloco: object) {
  const dataDir = mkdtempSync(join(tmpdir(), "armes-inc01-"));
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 200, maxSeconds: 900 };
  const ajustes = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const roteiros: (() => unknown)[] = [];
  const pedidos: string[] = [];
  const toolDriver = () => {
    const turno = roteiros.shift() ?? (() => "nada a fazer");
    return scriptDriver([
      ((ctx: Context, n: number) => {
        if (n === 0) pedidos.push(String((ctx.messages[0] as any).content));
        return turno();
      }) as any,
    ]);
  };
  const fala = `Certo.\n\n\`\`\`bancada\n${JSON.stringify(bloco)}\n\`\`\``;
  const projects = new ProjectStore(":memory:");
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects,
    makeLlm: (c) => {
      const llm = new Llm(c ?? cfg, "demo");
      const run = llm.run.bind(llm);
      llm.run = async (call) => {
        if (call.agent !== "Commander-router") return run(call);
        call.onDelta?.(fala);
        return { text: fala, model: "roteiro", usage: { input: 0, output: 0, costUsd: 0 } };
      };
      return llm;
    },
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    userBancadasDir: join(dataDir, "bancadas"),
    propostasFile: join(dataDir, "propostas.json"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ajustes,
    toolDriver: toolDriver as never,
  });
  if (process.env.CORRIGIDO) {
    // a mudança do plano: ok.push({ ...p, bench: b.id })
    const alvo = m as any;
    const orig = alvo.lerPedidosDeBancada.bind(alvo);
    alvo.lerPedidosDeBancada = (pid: string, msg: { t: string }) => {
      const lidos = extrairBancadas(msg.t).pedidos;
      return orig(pid, msg).map((o: { bench: string }) => ({ ...lidos.find((p) => p.bench === o.bench), ...o }));
    };
  }
  return { m, projects, roteiros, pedidos };
}

/** Abre o cartão (fase ou pergunta), manda a fala do usuário e devolve o que aconteceu com o cartão. */
async function caso(kind: "phase" | "question", falaDoUsuario: string, bloco: object) {
  const { m, projects, roteiros, pedidos } = setup(bloco);
  roteiros.push(
    () =>
      kind === "phase"
        ? fauxToolCall("concluir_fase", { resumo: "Direção sóbria." })
        : fauxToolCall("perguntar", { pergunta: "Qual nível de animação?", opcoes: ["Pouco", "Moderado", "Bastante"], recomendada: "Pouco" }),
    () => fauxToolCall("concluir_fase", { resumo: "Segunda execução." }),
  );
  const p = m.create({ name: "PDF", kind: "web", summary: "Leitor de PDF.", benches: ["front-end"] });
  await m.startBench(p.id, "front-end");
  const card = await ate(() => projects.messages(p.id).find((x) => x.ask && !x.ask.picked && x.ask.bench && x.ask.kind === kind), `cartão ${kind}`);
  await ate(() => projects.benches(p.id).some((b) => b.state === "waiting"), "bancada esperando");
  m.send(p.id, falaDoUsuario);
  const fim = await ate(() => {
    const ask = projects.getMessage(p.id, card.id)!.ask!;
    const erro = projects.messages(p.id).find((x) => /Não consegui iniciar/.test(x.t))?.t;
    return (ask.picked || erro) && { escolha: ask.picked, texto: ask.texto, erro };
  }, "desfecho do cartão");
  const segundo = fim.escolha ? await ate(() => pedidos[1], "segunda execução") : "";
  return { ...fim, faseSeguinte: /Fase atual: ([^.]+)\./.exec(segundo)?.[1] };
}

test("controle: o ajuste repassado pelo chefe chega ao cartão", async () => {
  const r = await caso("phase", "aumenta o título", { bench: "front-end", pedido: "título maior" });
  assert.deepEqual([r.escolha, r.texto, r.faseSeguinte], ["Pedir ajuste", "título maior", "Referências"]);
});

test("aprovar com comentário aprova a fase (hoje: vira “Pedir ajuste” e refaz a fase)", async () => {
  const r = await caso("phase", "pode seguir", { bench: "front-end", aprovar: true, pedido: "pode seguir" });
  assert.deepEqual([r.escolha, r.faseSeguinte], ["Aprovar e seguir", "Design system"]);
});

test("aprovar sem comentário aprova a fase (hoje: erro “diga o ajuste no pedido”)", async () => {
  const r = await caso("phase", "pode seguir", { bench: "front-end", aprovar: true });
  assert.equal(r.erro, undefined);
  assert.deepEqual([r.escolha, r.faseSeguinte], ["Aprovar e seguir", "Design system"]);
});

test("resposta com a opção e um detalhe guarda os dois (hoje: a opção se perde)", async () => {
  const r = await caso("question", "a recomendada, o mais leve possível", { bench: "front-end", resposta: "Pouco", pedido: "o mais leve possível" });
  assert.deepEqual([r.escolha, r.texto], ["Pouco", "o mais leve possível"]);
});

test("resposta só com a opção responde a pergunta (hoje: erro, e a pergunta continua aberta)", async () => {
  const r = await caso("question", "a recomendada", { bench: "front-end", resposta: "Pouco" });
  assert.equal(r.erro, undefined);
  assert.equal(r.escolha, "Pouco");
});
