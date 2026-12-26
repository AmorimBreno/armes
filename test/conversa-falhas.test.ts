/**
 * As nove falhas do chat simples listadas em docs/PLANO-NIVEIS.md, seção 10.1. Sem modelo: os motoristas são
 * roteiros escritos aqui, e os testes de servidor usam o modo demo (US$ 0).
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fauxAssistantMessage, fauxText, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import { MAX_CONTINUACOES, runAgentLoop, type AgentLoopOptions, type TurnDriver, type TurnResult } from "../src/agent/loop.js";
import { policyForMode } from "../src/agent/permissions.js";
import { Workspace } from "../src/agent/tools.js";
import { classificarComando } from "../src/core/loop/comando.js";
import { Conversa, driverComReserva, type HostConversa } from "../src/conversa/conversa.js";
import { lerEspecialista, type Especialista } from "../src/conversa/especialistas.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { ROOT } from "../src/core/config.js";
import { startServer } from "../src/server/server.js";

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function ate<T>(f: () => Promise<T | undefined | null | false> | T | undefined | null | false, oque: string, ms = 30_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pausa(20)) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

const turno = (blocos: string | FauxContentBlock[], o: { custo?: number; parada?: "stop" | "toolUse" | "length" | "error"; erro?: string } = {}): TurnResult => ({
  message: fauxAssistantMessage(blocos, {
    stopReason: o.parada ?? (Array.isArray(blocos) && blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop"),
    ...(o.erro ? { errorMessage: o.erro } : {}),
  }),
  usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: o.custo ?? 0.001 },
});

const SEGREDO = [
  "diff --git a/src/env.ts b/src/env.ts",
  "--- a/src/env.ts",
  "+++ b/src/env.ts",
  "@@ -1 +1,2 @@",
  '+const KEY = "sk-or-v1-1234567890abcdef1234567890abcdef";',
].join("\n");
const MUDANCA = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n+export const x = 1;\n";

interface Opcoes {
  roteiro: (agente: string, ctx: Context, n: number) => TurnResult | Promise<TurnResult>;
  patch?: () => string;
  semFoto?: boolean;
  testes?: string[];
  modo?: "default" | "autonomous";
  nivel?: "economica" | "equilibrada" | "forte";
  limiteUsd?: number;
  especialistas?: Especialista[];
  teto?: () => string | undefined;
  aoReceber?: (m: Parameters<HostConversa["mensagem"]>[0], conv: Conversa) => void;
}

function chat(o: Opcoes) {
  const dir = mkdtempSync(join(tmpdir(), "armes-falhas-"));
  const registro = new RegistroConversa(":memory:");
  const mensagens: Parameters<HostConversa["mensagem"]>[0][] = [];
  const chamadas: string[] = [];
  const eventos: Parameters<HostConversa["evento"]>[0][] = [];
  let conv: Conversa;
  conv = new Conversa({
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => o.modo ?? "autonomous",
    nivel: () => o.nivel ?? "equilibrada",
    conselho: () => false,
    memoria: () => undefined,
    driver: (spec) => ({
      model: spec.agente,
      turn: async (ctx, t) => {
        chamadas.push(spec.agente);
        const r = await o.roteiro(spec.agente, ctx, chamadas.length);
        for (const p of r.message.content) if (p.type === "text") t.onDelta?.(p.text);
        return r;
      },
    }),
    especialistas: () => o.especialistas ?? [],
    skills: () => ({ indice: () => [], carregar: () => "" }),
    mcp: () => [],
    snapshot: async () => (o.semFoto ? undefined : "s1"),
    diff: async () => o.patch?.() ?? "",
    comandosDeTeste: () => o.testes ?? [],
    limiteUsd: () => o.limiteUsd ?? 5,
    ...(o.teto ? { tetoAtingido: o.teto } : {}),
    registro,
    mensagem: (m) => {
      mensagens.push(m);
      o.aoReceber?.(m, conv);
    },
    fecharCartao: () => {},
    evento: (e) => eventos.push(e),
    custo: () => {},
  });
  const fim = () => ate(() => !conv.estaOcupada, "fim da mensagem");
  return {
    conv,
    dir,
    mensagens,
    chamadas,
    eventos,
    registro,
    fim,
    async falar(texto: string) {
      const antes = mensagens.length;
      conv.enviar(texto);
      await fim();
      return mensagens.slice(antes).filter((m) => m.from === "ai").map((m) => m.t).join("\n");
    },
    raizes: () => registro.arvore("p", 50),
  };
}

const PERGUNTA = [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"], recomendada: "A" })];

// ---------------------------------------------------------------- 1

test("1: chamada sem argumento não grava 'undefined' nem escreve 'undefined' dentro de um arquivo", async () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-args-"));
  const ws = new Workspace(dir, { policy: policyForMode("autonomous") });
  assert.match(await ws.execAsync("write_file", {}), /^erro: write_file precisa de path/);
  assert.match(ws.exec("write_file", { path: "a.txt" }), /^erro: write_file precisa de content/);
  assert.ok(!existsSync(join(dir, "undefined")));
  assert.ok(!existsSync(join(dir, "a.txt")));
  writeFileSync(join(dir, "b.txt"), "um dois");
  assert.match(await ws.execAsync("edit_file", { path: "b.txt", old: "um" }), /^erro: edit_file precisa de old e new/);
  assert.equal(readFileSync(join(dir, "b.txt"), "utf8"), "um dois");
  assert.match(await ws.execAsync("bash", {}), /^erro: bash precisa de command/);
  // o que a política recusa continua recusado por ela
  assert.match(ws.exec("write_file", { path: "../fora.txt" }), /bloqueado pela política/);
  // texto vazio é conteúdo válido
  assert.match(await ws.execAsync("write_file", { path: "vazio.txt", content: "" }), /^ok/);
  rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- 2

test("2: recusa de permissão e bloqueio não são teste que falhou nem teste que passou", async () => {
  for (const saida of ["erro: requer aprovação (comando exige aprovação: npm; negado)", "erro: bloqueado pela política (rede desligada)"])
    assert.equal(classificarComando("bash", { command: "npm test" }, saida, { forcarVerificacao: true }).resultado, "recusado", saida);

  const negado = chat({
    roteiro: () => turno("Feito."),
    patch: () => MUDANCA,
    testes: ["npm test"],
    modo: "default",
    aoReceber: (m, conv) => {
      if (m.ask?.kind === "permission") setImmediate(() => conv.responder(m.ask!.id, ["Negar"], ""));
    },
  });
  const t1 = await negado.falar("mude o x");
  assert.match(t1, /Testes não conferidos: `npm test` não rodou/);
  assert.doesNotMatch(t1, /Testes falhando/);
  assert.equal(negado.chamadas.length, 1, "o chefe não foi mandado consertar um teste que não rodou");

  const bloqueado = chat({ roteiro: () => turno("Feito."), patch: () => MUDANCA, testes: ["npm publish"] });
  assert.match(await bloqueado.falar("mude o x"), /Testes não conferidos: `npm publish`/);
  assert.equal(bloqueado.raizes()[0].estado, "parcial");
});

// ---------------------------------------------------------------- 3

test("3: parar numa pergunta ou no teto não pula as conferências", async () => {
  const pergunta = chat({ roteiro: () => turno(PERGUNTA), patch: () => SEGREDO });
  const t1 = await pergunta.falar("configure a chave");
  assert.match(t1, /Não concluído\. Portão de segurança: segredo .*src\/env\.ts/);

  const teto = chat({ roteiro: () => turno([fauxToolCall("list_dir", { path: "." })], { custo: 1 }), patch: () => MUDANCA, testes: ["exit 1"], limiteUsd: 0.5 });
  const t2 = await teto.falar("mude o x");
  assert.match(t2, /Parei antes do fim: limite de gasto/);
  assert.match(t2, /Testes falhando: `exit 1`/);
});

// ---------------------------------------------------------------- 4

test("4: sem a foto de antes os testes rodam mesmo assim, e o que não deu para olhar é dito", async () => {
  const c = chat({
    roteiro: (_a, _ctx, n) => (n === 1 ? turno([fauxToolCall("write_file", { path: "a.txt", content: "oi" })]) : turno("Feito.")),
    semFoto: true,
    testes: ["exit 1"],
  });
  const t = await c.falar("grave a.txt");
  assert.match(t, /sem a foto de antes/);
  assert.match(t, /Testes falhando: `exit 1`/);
});

test("4: segredo que continua depois das devoluções encerra como não concluído, nunca em silêncio", async () => {
  const c = chat({ roteiro: () => turno("Pronto."), patch: () => SEGREDO });
  const t = await c.falar("configure a chave");
  assert.equal(c.raizes()[0].disparos.filter((d) => d.startsWith("portão")).length, 3, "o portão disparou e o app devolveu só duas vezes");
  assert.match(t, /Ficou em aberto:[\s\S]*Não concluído\. Portão de segurança/);
  assert.equal(c.raizes()[0].estado, "parcial");
});

// ---------------------------------------------------------------- 5

const laco: AgentLoopOptions = { system: "s", prompt: "p", tools: [], maxTurns: 20, maxUsd: 5, repeatWindow: 0, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix: true };
const emSequencia = (turnos: TurnResult[]): TurnDriver => ({ model: "m", turn: async () => turnos.shift()! });

test("5: resposta cortada no limite de saída continua e é emendada", async () => {
  const r = await runAgentLoop(emSequencia([turno("Começo da resp", { parada: "length" }), turno("osta, e o fim.")]), laco, { exec: async () => "ok" });
  assert.equal(r.status, "done");
  assert.equal(r.text, "Começo da resposta, e o fim.");
  assert.equal(r.turns, 2);
});

test("5: a chamada em que o corte caiu não é executada; cortes sem fim param com o motivo", async () => {
  const rodadas: string[] = [];
  const r = await runAgentLoop(
    emSequencia([
      turno([fauxToolCall("list_dir", { path: "inteira" }), fauxToolCall("write_file", { path: "meio.txt", content: "meta" })], { parada: "length" }),
      turno("Refiz."),
    ]),
    laco,
    { exec: async (c) => (rodadas.push(c.name), "ok") },
  );
  assert.deepEqual(rodadas, ["list_dir"]);
  assert.equal(r.text, "Refiz.");
  assert.match(JSON.stringify(r.messages), /ficou incompleta; nada foi executado/);

  const semFim = await runAgentLoop(emSequencia(Array.from({ length: 10 }, () => turno("a", { parada: "length" }))), laco, { exec: async () => "ok" });
  assert.equal(semFim.status, "stopped");
  assert.equal(semFim.stopReason, "resposta cortada no limite de saída");
  assert.equal(semFim.turns, MAX_CONTINUACOES + 1);
});

// ---------------------------------------------------------------- 6

const revisor = () => {
  const r = lerEspecialista(join(ROOT, "agentes", "revisor-codigo.md"), "armes");
  assert.equal(typeof r, "object", String(r));
  return r as Especialista;
};

test("6: na Forte, revisão que falhou não conta como feita, e o Revisor desligado é dito em toda mensagem", async () => {
  const c = chat({
    roteiro: (agente) => (agente === "revisor-codigo" ? turno("", { parada: "error", erro: "400 recusado" }) : turno("Feito.")),
    patch: () => MUDANCA,
    nivel: "forte",
    especialistas: [revisor()],
  });
  for (const n of [1, 2]) assert.match(await c.falar(`mudança ${n}`), /Não revisado: o Revisor de código não conseguiu terminar/);
  assert.match(await c.falar("mudança 3"), /Não revisado: o Revisor de código está desligado/);
  assert.match(await c.falar("mudança 4"), /Não revisado: o Revisor de código está desligado/);
});

test("6: na Forte, parar antes da revisão também é dito", async () => {
  const c = chat({ roteiro: () => turno([fauxToolCall("list_dir", { path: "." })], { custo: 1 }), patch: () => MUDANCA, nivel: "forte", limiteUsd: 0.5, especialistas: [revisor()] });
  assert.match(await c.falar("mude o x"), /Não revisado: parei antes de chamar o Revisor/);
});

// ---------------------------------------------------------------- 7

test("7: erro passageiro repete no mesmo modelo; a reserva só entra depois das repetições, ou quando repetir não resolve", async () => {
  const rodar = async (falhas: string[], falhasDaReserva: string[] = []) => {
    let principal = 0;
    let reservas = 0;
    const d = driverComReserva(
      { model: "principal", turn: async () => (principal++, falhas.length ? Promise.reject(new Error(falhas.shift())) : turno("do principal")) },
      { model: "reserva", turn: async () => (reservas++, falhasDaReserva.length ? Promise.reject(new Error(falhasDaReserva.shift())) : turno("da reserva")) },
      () => {},
    );
    const r = await runAgentLoop(d, { ...laco, maxRetries: 4, retryBaseMs: 1 }, { exec: async () => "ok" });
    return { texto: r.text, principal, reservas, trocou: d.usouReserva() };
  };
  const limite = "429 Too Many Requests";
  assert.deepEqual(await rodar([limite, limite]), { texto: "do principal", principal: 3, reservas: 0, trocou: false });
  assert.deepEqual(await rodar([limite, limite, limite], [limite]), { texto: "da reserva", principal: 3, reservas: 2, trocou: true });
  assert.deepEqual(await rodar(["400 modelo recusou o pedido"]), { texto: "da reserva", principal: 1, reservas: 1, trocou: true });
});

test("7: a reserva do Revisor é o nível pesado do próprio usuário, não um modelo de outro fabricante", () => {
  assert.equal(revisor().modeloReserva, "pesado");
});

// ---------------------------------------------------------------- 8

test("8: responder a pergunta do chefe continua com o mesmo gasto; mensagem nova começa do zero", async () => {
  const c = chat({ roteiro: (_a, _ctx, n) => (n === 1 ? turno(PERGUNTA, { custo: 0.6 }) : turno("Feito.")), limiteUsd: 0.5 });
  await c.falar("faça o x");
  const cartao = c.mensagens.find((m) => m.ask)!.ask!.id;
  c.conv.responder(cartao, ["A"], "");
  await c.fim();
  assert.equal(c.chamadas.length, 1, "o teto já tinha sido gasto antes da pergunta");
  assert.match(c.mensagens.at(-1)!.t, /Parei antes do fim: limite de gasto/);
  assert.equal(await c.falar("agora o y"), "Feito.");
});

test("8: a resposta usa a mesma foto de antes da pergunta", async () => {
  let fotos = 0;
  const c = chat({ roteiro: (_a, _ctx, n) => (n === 1 ? turno(PERGUNTA) : turno("Feito.")) });
  const host = (c.conv as unknown as { h: HostConversa }).h;
  host.snapshot = async () => `s${++fotos}`;
  await c.falar("faça o x");
  c.conv.responder(c.mensagens.find((m) => m.ask)!.ask!.id, ["A"], "");
  await c.fim();
  assert.equal(fotos, 1);
});

test("8: a fila não começa com o projeto no teto de gasto", async () => {
  let teto: string | undefined;
  let soltar!: () => void;
  const esperando = new Promise<void>((ok) => (soltar = ok));
  const c = chat({ roteiro: async () => (await esperando, turno("Feito.")), teto: () => teto });
  c.conv.enviar("primeira");
  assert.equal(c.conv.enviar("segunda").queued, true);
  teto = "o projeto chegou ao teto de gasto";
  soltar();
  await ate(() => c.mensagens.some((m) => /Não comecei “segunda”: o projeto chegou ao teto/.test(m.t)), "aviso do teto");
  await c.fim();
  assert.equal(c.chamadas.length, 1);
});

// ---------------------------------------------------------------- o que a revisão independente achou nas correções

const respostas = (c: ReturnType<typeof chat>) => c.mensagens.filter((m) => m.from === "ai").map((m) => m.t).join("\n");
const responder = async (c: ReturnType<typeof chat>) => {
  c.conv.responder(c.mensagens.find((m) => m.ask)!.ask!.id, ["A"], "");
  await c.fim();
};

test("revisão: se a pasta mudou enquanto a pergunta esperava, a foto é tirada de novo", async () => {
  let fotos = 0;
  let pasta = "";
  const c = chat({ roteiro: (_a, _ctx, n) => (n === 1 ? turno(PERGUNTA) : turno("Feito.")), patch: () => pasta });
  (c.conv as unknown as { h: HostConversa }).h.snapshot = async () => `s${++fotos}`;
  await c.falar("faça o x");
  pasta = SEGREDO; // o usuário mexeu na pasta
  await responder(c);
  assert.equal(fotos, 2);
});

test("revisão: parar durante a conferência não vira teste falhando, e é dito", async () => {
  const rodando = chat({ roteiro: () => turno("Feito."), patch: () => MUDANCA, testes: ["sleep 20"] });
  rodando.conv.enviar("mude o x");
  await ate(() => rodando.chamadas.length === 1, "o chefe respondeu");
  await pausa(1500);
  rodando.conv.parar();
  await rodando.fim();
  const t1 = respostas(rodando);
  assert.match(t1, /Testes não conferidos: você parou/);
  assert.doesNotMatch(t1, /Testes falhando/);
  assert.doesNotMatch(JSON.stringify(rodando.registro.historico("p")), /testes do projeto falharam/);

  let parou = false;
  const noDiff: ReturnType<typeof chat> = chat({
    roteiro: () => turno("Feito."),
    patch: () => {
      if (!parou) (parou = true), noDiff.conv.parar();
      return MUDANCA;
    },
    testes: ["exit 1"],
  });
  const t2 = await noDiff.falar("mude o x");
  assert.match(t2, /Parado durante a conferência/);
  assert.match(t2, /Testes não conferidos: você parou/);
  assert.doesNotMatch(t2, /Testes falhando/);

  for (const saida of ["a\n[interrompido]\n[exit null]", "erro: interrompido"])
    assert.equal(classificarComando("bash", { command: "npm test" }, saida, { forcarVerificacao: true }).resultado, "interrompido", saida);
});

test("revisão: mensagem nova não apaga o trabalho que espera resposta, nem os tetos dele", async () => {
  const c = chat({ roteiro: (_a, _ctx, n) => (n === 1 ? turno(PERGUNTA, { custo: 0.6 }) : turno("Outra.")), limiteUsd: 0.5 });
  await c.falar("faça o x");
  // com a pergunta aberta, só a caixa de muitos itens faz do texto um pedido novo
  c.conv.enviar("e outra coisa", { ultracode: true });
  await c.fim();
  assert.equal(c.mensagens.at(-1)!.t, "Outra.");
  await responder(c);
  assert.equal(c.chamadas.length, 2, "o trabalho da pergunta já tinha estourado o teto dele");
});

test("revisão: na Forte, um Revisor chamado antes não esconde que a mudança final ficou sem revisão", async () => {
  let chefe = 0;
  let revisoes = 0;
  const c = chat({
    roteiro: (agente) => {
      if (agente === "revisor-codigo")
        return ++revisoes === 1 ? turno([fauxToolCall("entregar", { estado: "ok", resumo: "nenhum defeito", evidencias: [] })]) : turno("", { parada: "error", erro: "400 recusado" });
      chefe++;
      if (chefe === 1) return turno([fauxToolCall("delegar", { agente: "revisor-codigo", tarefa: "olhe o código atual", contexto: "x", arquivos: [], pronto_quando: "lista" })]);
      return chefe === 2 ? turno([fauxToolCall("write_file", { path: "a.txt", content: "oi" })]) : turno("Feito.");
    },
    patch: () => MUDANCA,
    nivel: "forte",
    especialistas: [revisor()],
  });
  assert.match(await c.falar("mude o x"), /Não revisado: o Revisor de código não conseguiu terminar/);
  assert.match(JSON.stringify(c.registro.historico("p")), /Entrega de [^:]*: ok/, "a primeira revisão, a pedida pelo chefe, tinha dado certo");
});

test("revisão: na Forte, o que foi gravado antes de uma pergunta é dito como ainda não revisado", async () => {
  const c = chat({ roteiro: () => turno(PERGUNTA), patch: () => MUDANCA, nivel: "forte", especialistas: [revisor()] });
  assert.match(await c.falar("mude o x"), /Ainda não revisado/);
});

test("revisão: sem a foto, só ler com bash não dispara testes; gravar por script dispara", async () => {
  const com = async (command: string) => {
    const c = chat({ roteiro: (_a, _ctx, n) => (n === 1 ? turno([fauxToolCall("bash", { command })]) : turno("Feito.")), semFoto: true, testes: ["exit 1"] });
    return c.falar("veja");
  };
  assert.equal(await com("ls -la 2>/dev/null | head -5"), "Feito.");
  assert.match(await com("node -e \"require('fs').writeFileSync('g.txt','1')\""), /Testes falhando/);
});

test("revisão: a bolha de uma resposta cortada não é apagada antes de o resto chegar", async () => {
  const c = chat({ roteiro: (_a, _ctx, n) => (n === 1 ? turno("Começo da resp", { parada: "length" }) : turno("osta.")) });
  assert.equal(await c.falar("explique"), "Começo da resposta.");
  assert.ok(!c.eventos.some((e) => (e as { cancel?: boolean }).cancel), "o primeiro trecho continuou na tela");
});

test("revisão: modelo que não responde também leva à reserva; parado pelo usuário, não", async () => {
  let principal = 0;
  const mudo: TurnDriver = {
    model: "principal",
    turn: (_c, t) => (principal++, new Promise<TurnResult>((_ok, falha) => t.signal!.addEventListener("abort", () => falha(new Error("aborted")), { once: true }))),
  };
  const d = driverComReserva(mudo, { model: "reserva", turn: async () => turno("da reserva") }, () => {}, { parado: () => false });
  const r = await runAgentLoop(d, { ...laco, maxRetries: 4, retryBaseMs: 1, idleTimeoutMs: 30 }, { exec: async () => "ok" });
  assert.equal(r.text, "da reserva");
  assert.equal(principal, 3);
});

// ---------------------------------------------------------------- 8 e 9, pela porta HTTP

async function comServidor(f: (h: { call: (m: string, u: string, b?: unknown) => Promise<{ status: number; body: any }> }) => Promise<void>) {
  const raiz = mkdtempSync(join(tmpdir(), "armes-falhas-srv-"));
  mkdirSync(join(raiz, "projetos"), { recursive: true });
  const srv = await startServer({ port: 0, dbPath: join(raiz, "armes.db"), mode: "demo", uiDir: join(raiz, "sem-ui"), projectsDir: join(raiz, "projetos"), dataDir: join(raiz, "dados") });
  const call = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${url}`, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    return { status: r.status, body: (await r.json()) as any };
  };
  try {
    await f({ call });
  } finally {
    await srv.close();
    rmSync(raiz, { recursive: true, force: true, maxRetries: 3 });
  }
}

test("8: responder um cartão com o projeto no teto dá 409 e o cartão continua aberto", async () => {
  await comServidor(async ({ call }) => {
    const p = (await call("POST", "/api/projects", { name: "Teto", kind: "web", modo: "conversa", permissionMode: "autonomous" })).body;
    await call("POST", `/api/projects/${p.id}/messages`, { text: "[demo:pergunta] por onde começo?" });
    const cartao = await ate(async () => {
      const v = (await call("GET", `/api/projects/${p.id}`)).body;
      return !v.conversa.ocupada && v.messages.find((m: any) => m.ask && !m.ask.picked);
    }, "cartão da pergunta");
    assert.equal((await call("PUT", "/api/settings/models", { limites: { projetoUsd: 0.000001 } })).status, 200);
    const r = await call("POST", `/api/projects/${p.id}/decision`, { messageId: cartao.id, answer: "Caminho A" });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.match(JSON.stringify(r.body), /teto de gasto/);
    const depois = (await call("GET", `/api/projects/${p.id}`)).body.messages.find((m: any) => m.id === cartao.id);
    assert.ok(!depois.ask.picked, "o cartão segue aberto para responder depois de aumentar o teto");
  });
});

test("9: com o chat novo trabalhando, restaurar uma foto e trocar de branch são recusados", async () => {
  await comServidor(async ({ call }) => {
    const p = (await call("POST", "/api/projects", { name: "Ocupado", kind: "web", permissionMode: "autonomous" })).body;
    const bancada = await call("POST", `/api/projects/${p.id}/benches/api/start`, {});
    assert.equal(bancada.status, 202, JSON.stringify(bancada.body));
    await ate(async () => (await call("GET", `/api/projects/${p.id}`)).body.benches.find((b: any) => b.id === "api").state === "done", "bancada pronta", 90_000); // uma bancada inteira: com a máquina ocupada, passa de 30 s
    assert.equal((await call("PATCH", `/api/projects/${p.id}`, { modo: "conversa" })).status, 200);
    // o Produto em conversa direta fica esperando a resposta: o chat está ocupado
    await call("POST", `/api/projects/${p.id}/messages`, { text: "@produto faça a descoberta do produto" });
    await ate(async () => (await call("GET", `/api/projects/${p.id}`)).body.messages.some((m: any) => m.ask && !m.ask.picked), "cartão do Produto");

    const restaurar = await call("POST", `/api/projects/${p.id}/benches/api/restore`, { snapshotId: bancada.body.snapshot });
    assert.equal(restaurar.status, 409, JSON.stringify(restaurar.body));
    const branch = await call("POST", `/api/projects/${p.id}/git/branch`, { name: "outra", create: true });
    assert.equal(branch.status, 409, JSON.stringify(branch.body));
    assert.match(JSON.stringify(branch.body), /trabalho rodando/);
    await call("POST", `/api/projects/${p.id}/stop`, {});
    await ate(async () => !(await call("GET", `/api/projects/${p.id}`)).body.conversa.ocupada, "parou");
  });
});
