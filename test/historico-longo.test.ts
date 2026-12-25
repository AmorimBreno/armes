import assert from "node:assert/strict";
import { test } from "node:test";
import { fauxAssistantMessage, fauxText, fauxToolCall, type AssistantMessage, type Context, type ImageContent, type Message } from "@earendil-works/pi-ai";
import { runAgentLoop, type AgentLoopOptions, type TurnDriver } from "../src/agent/loop.js";
import { ehLembrete } from "../src/conversa/demo.js";
import { estimarTokens, podarHistorico, precisaResumir, resumirHistorico, trocarImagensAntigas } from "../src/conversa/historico.js";
import { textOfMsg } from "../src/conversa/tipos.js";

/** T1.12: conversa longa (resumo, imagens antigas) e o aviso no meio do laço. */

const eu = (content: string | (ImageContent | { type: "text"; text: string })[]): Message => ({ role: "user", content, timestamp: 1 });
const ela = (texto: string): Message => fauxAssistantMessage(texto);
const imagem = (n = 10): ImageContent => ({ type: "image", data: "A".repeat(n), mimeType: "image/png" });
const resultado = (id: string, nome: string, content: ({ type: "text"; text: string } | ImageContent)[]): Message => ({ role: "toolResult", toolCallId: id, toolName: nome, content, isError: false, timestamp: 1 });
/** Conversa de uns 200 mil tokens. */
const longa = (): Message[] => [eu("quero um site azul"), ela("a".repeat(400_000)), eu("sem rodapé"), ela("b".repeat(400_000))];

/** Motorista que devolve a mensagem dada e guarda os pedidos. */
function motorista(resposta: AssistantMessage | ((signal?: AbortSignal) => Promise<AssistantMessage>)): TurnDriver & { pedidos: Context[] } {
  const pedidos: Context[] = [];
  return {
    model: "falso", pedidos,
    async turn(ctx, t) {
      pedidos.push(structuredClone(ctx));
      const message = typeof resposta === "function" ? await resposta(t.signal) : resposta;
      return { message, usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, costUsd: 0.25 } };
    },
  };
}

test("estimativa: caracteres ÷ 4; o base64 da imagem não conta, mas dez imagens pesam 15 mil", () => {
  assert.equal(estimarTokens([]), 0);
  assert.equal(estimarTokens([eu("a".repeat(400))]), 100);
  assert.equal(estimarTokens([eu(Array.from({ length: 10 }, () => imagem(1_000_000)))]), 15_000);
  const m = fauxAssistantMessage([{ type: "thinking", thinking: "x".repeat(40), thinkingSignature: "s".repeat(40) }, fauxToolCall("bash", { command: "c".repeat(400) }, { id: "1" })]);
  assert.ok(estimarTokens([m]) >= 120, "raciocínio, assinatura e argumentos voltam ao modelo e contam");
  assert.equal(precisaResumir([eu("a".repeat(600_000))]), false, "no limite ainda cabe");
  assert.equal(precisaResumir([eu("a".repeat(600_004))]), true);
  assert.equal(precisaResumir([eu("a".repeat(44))], 10), true, "o limite entra por parâmetro");
});

test("resumo: um turno sem ferramentas; o histórico novo é só o resumo e começa com [Resumo", async () => {
  const d = motorista(fauxAssistantMessage("Pedido: site azul, sem rodapé."));
  const r = await resumirHistorico([...longa(), fauxAssistantMessage([fauxText("vou ver"), fauxToolCall("read_file", { path: "src/a.ts" }, { id: "1" })]), resultado("1", "read_file", [{ type: "text", text: `começo ${"z".repeat(9000)} fim` }, imagem(5000)])], { driver: d, texto: "Resuma esta conversa." });
  assert.ok(r);
  assert.equal(r.custoUsd, 0.25);
  assert.deepEqual(r.mensagens.map((m) => m.role), ["user", "assistant"]);
  assert.match(textOfMsg(r.mensagens[0]), /^\[Resumo[^\n]*\]\nPedido: site azul, sem rodapé\.$/);
  assert.equal(ehLembrete(textOfMsg(r.mensagens[0])), true, "o demo não pode tomar o resumo por um pedido");
  assert.equal(d.pedidos.length, 1);
  const [ctx] = d.pedidos;
  assert.equal(ctx.tools, undefined);
  assert.equal(ctx.messages.length, 1);
  const pedido = textOfMsg(ctx.messages[0]);
  assert.match(pedido, /\[usuário\] quero um site azul[\s\S]*\[usuário\] sem rodapé[\s\S]*\[você\] vou ver[\s\S]*read_file\] \{"path":"src\/a\.ts"\}[\s\S]*Resuma esta conversa\.$/);
  assert.match(pedido, /começo z+\n\[\.\.\. \d+ caracteres fora \.\.\.\]\nz+ fim/, "saída longa de ferramenta vai só com as pontas");
  assert.ok(!pedido.includes("AAAAA"), "a imagem não vai como texto");
});

test("resumo que não presta devolve undefined e não mexe no histórico", async () => {
  const casos: [string, AssistantMessage | ((s?: AbortSignal) => Promise<AssistantMessage>)][] = [
    ["vazio", fauxAssistantMessage("")],
    ["só espaços", fauxAssistantMessage(" \n ")],
    ["só raciocínio", fauxAssistantMessage([{ type: "thinking", thinking: "hum" }])],
    ["com chamada de ferramenta", fauxAssistantMessage([fauxText("resumo"), fauxToolCall("bash", { command: "ls" }, { id: "1" })])],
    ["cortado no limite de saída", fauxAssistantMessage("resumo pela meta", { stopReason: "length" })],
    ["erro do provedor", fauxAssistantMessage("resumo", { stopReason: "error", errorMessage: "503" })],
    ["interrompido", fauxAssistantMessage("resumo", { stopReason: "aborted" })],
    ["exceção", async () => { throw new Error("sem rede"); }],
  ];
  for (const [nome, resposta] of casos) {
    const msgs = longa();
    const antes = structuredClone(msgs);
    const d = motorista(resposta);
    assert.equal(await resumirHistorico(msgs, { driver: d, texto: "Resuma." }), undefined, nome);
    assert.equal(d.pedidos.length, 1, `${nome}: uma tentativa só`);
    assert.deepEqual(msgs, antes, nome);
  }
});

test("resumo: histórico curto não chama o motorista; Parar e prazo esgotado também devolvem undefined", async () => {
  const d = motorista(fauxAssistantMessage("resumo"));
  assert.equal(await resumirHistorico([], { driver: d, texto: "Resuma." }), undefined);
  assert.equal(await resumirHistorico([eu("oi"), ela("olá")], { driver: d, texto: "Resuma." }), undefined);
  assert.equal(await resumirHistorico(longa(), { driver: d, texto: "Resuma.", signal: AbortSignal.abort() }), undefined);
  assert.equal(d.pedidos.length, 0);
  assert.ok(await resumirHistorico([eu("a".repeat(400))], { driver: d, texto: "Resuma.", limiteTokens: 50 }), "limite por parâmetro");
  // provedor mudo: só termina quando o sinal chega
  const mudo = () => motorista((signal) => new Promise((_, falha) => signal!.addEventListener("abort", () => falha(new Error("abortado")), { once: true })));
  assert.equal(await resumirHistorico(longa(), { driver: mudo(), texto: "Resuma.", prazoMs: 20 }), undefined);
  const ac = new AbortController();
  const p = resumirHistorico(longa(), { driver: mudo(), texto: "Resuma.", signal: ac.signal });
  ac.abort();
  assert.equal(await p, undefined);
  // resposta que chega inteira depois do Parar não vale
  const ac2 = new AbortController();
  assert.equal(await resumirHistorico(longa(), { driver: motorista(async () => { ac2.abort(); return fauxAssistantMessage("resumo"); }), texto: "Resuma.", signal: ac2.signal }), undefined);
});

test("um resumo anterior entra no corte seguinte de podarHistorico", async () => {
  const r = await resumirHistorico(longa(), { driver: motorista(fauxAssistantMessage("decidiu: azul")), texto: "Resuma." });
  const podado = podarHistorico([...r!.mensagens, eu("um"), ela("c".repeat(3000)), eu("dois"), ela("d")], 1500);
  assert.match(textOfMsg(podado[0]), /^\[Resumo/);
  assert.match(textOfMsg(podado[0]), /decidiu: azul/);
  assert.equal(textOfMsg(podado[0]).match(/\[Resumo/g)!.length, 1);
});

test("imagens antigas viram uma linha com o caminho; texto, raciocínio e assinatura ficam como estavam", () => {
  const chamada = fauxAssistantMessage([
    { type: "thinking", thinking: "penso", thinkingSignature: "sig-1" },
    { type: "toolCall", id: "c1", name: "read_file", arguments: { path: "design/tela inicial.png" }, thoughtSignature: "sig-2" },
    fauxToolCall("capturar_tela", { url: "http://localhost:3000/x.png" }, { id: "c2" }),
  ]);
  const msgs: Message[] = [
    eu([{ type: "text", text: "faça igual a referencias/a.png e referencias/b.webp" }, imagem(), imagem()]),
    chamada,
    resultado("c1", "read_file", [{ type: "text", text: "imagem design/tela inicial.png (image/png, 3 KB)" }, imagem()]),
    resultado("c2", "capturar_tela", [{ type: "text", text: "Captura ab: http://localhost:3000/x.png\nGuardada em .armes/capturas/x-1.png, .armes/capturas/x-2.png" }, imagem(), imagem()]),
    eu([imagem()]),
    eu("fim"),
  ];
  const antes = structuredClone(msgs);
  const r = trocarImagensAntigas(msgs);
  assert.deepEqual(msgs, antes, "não mexe na lista recebida");
  assert.ok(!JSON.stringify(r).includes('"image"'));
  const textos = (m: Message) => (m.content as { text: string }[]).map((c) => c.text.trim());
  assert.deepEqual(textos(r[0]), ["faça igual a referencias/a.png e referencias/b.webp", "[imagem de um trabalho anterior: referencias/a.png]", "[imagem de um trabalho anterior: referencias/b.webp]"]);
  assert.equal(r[1], msgs[1], "mensagem sem imagem é a mesma, com as assinaturas");
  assert.deepEqual(textos(r[2]).slice(1), ["[imagem de um trabalho anterior: design/tela inicial.png]"]);
  assert.deepEqual(textos(r[3]).slice(1), ["[imagem de um trabalho anterior: .armes/capturas/x-1.png]", "[imagem de um trabalho anterior: .armes/capturas/x-2.png]"]);
  assert.deepEqual(textos(r[4]), ["[imagem de um trabalho anterior]"], "sem caminho conhecido, sem inventar um");
  assert.equal(r[5], msgs[5]);
  assert.ok(r.every((m) => m.role !== "user" || !ehLembrete(textOfMsg(m))), "o pedido da pessoa continua sendo pedido");
  assert.equal(trocarImagensAntigas(r), r, "sem imagem nenhuma devolve a mesma lista");
});

const opts = (o: Partial<AgentLoopOptions> = {}): AgentLoopOptions => ({
  system: "s", prompt: "p", tools: [], maxTurns: 10, maxUsd: 100, repeatWindow: 3, truncateChars: 0, pruneKeep: 0, pruneAboveTokens: 0, stablePrefix: true, ...o,
});
/** Três turnos: duas ferramentas e o fim. */
const tresTurnos = () => { let n = 0; return motorista(async () => (++n < 3 ? fauxAssistantMessage([fauxToolCall("list_dir", { path: "." }, { id: `c${n}` })]) : fauxAssistantMessage("fim"))); };

test("laço: dynamic que devolve undefined não cria mensagem, e o texto de um turno só aparece uma vez", async () => {
  const semBloco = await runAgentLoop(tresTurnos(), opts(), { exec: async () => "ok" });
  const calado = await runAgentLoop(tresTurnos(), opts({ dynamic: () => undefined }), { exec: async () => "ok" });
  assert.deepEqual(calado.messages!.map((m) => m.role), semBloco.messages!.map((m) => m.role));

  const d = tresTurnos();
  const r = await runAgentLoop(d, opts({ dynamic: (t) => (t === 1 ? "[Armes] aviso" : undefined) }), { exec: async () => "ok" });
  assert.deepEqual(r.messages!.map((m) => m.role), ["user", "assistant", "toolResult", "user", "assistant", "toolResult", "assistant"]);
  assert.equal(r.messages!.filter((m) => textOfMsg(m) === "[Armes] aviso").length, 1);
  assert.deepEqual(d.pedidos.map((c) => c.messages.filter((m) => textOfMsg(m) === "[Armes] aviso").length), [0, 1, 1], "entra no turno 1 e fica no histórico, sem repetir");
  assert.ok(d.pedidos.every((c) => c.systemPrompt === "s"));
});
