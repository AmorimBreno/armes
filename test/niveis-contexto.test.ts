/**
 * O que o modelo do Chefe e o dos especialistas recebem (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 5.4, T2.1c): prefixo
 * salvo, bloco de estado, conversa longa, imagens antigas e a moldura. Sem modelo e sem rede: o Chefe é um roteiro.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxText, fauxToolCall, type AssistantMessage, type Context, type FauxContentBlock, type ImageContent, type Message } from "@earendil-works/pi-ai";
import type { TurnResult } from "../src/agent/loop.js";
import { Conversa, type HostConversa } from "../src/conversa/conversa.js";
import { roteiroPrincipal } from "../src/conversa/demo.js";
import { carregarEspecialistas, lerEspecialista, type Especialista } from "../src/conversa/especialistas.js";
import { podarHistorico } from "../src/conversa/historico.js";
import { TABELA_NIVEIS, TETOS } from "../src/conversa/niveis.js";
import { blocoDeEstado, comandoDeRodar, lerPrefixo, preencherPrefixo, promptDoChefe, ramoDoGit, semEstado, systemEspecialista, textoDoNivel } from "../src/conversa/prompt.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import { NIVEIS, textOfMsg, type NivelConversa, type SpecDriver } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";
import { ROOT } from "../src/core/config.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";

const pastas: string[] = [];
after(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 3 });
});
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-contexto-"));
  pastas.push(d);
  return d;
};

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 15_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 5))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

const turno = (blocos: string | FauxContentBlock[], custo = 0.01): TurnResult => ({
  message: fauxAssistantMessage(blocos, { stopReason: Array.isArray(blocos) && blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop" }),
  usage: { input: 10, output: 5, cacheRead: 100, cacheWrite: 20, costUsd: custo, costSource: "provider" },
});
const ler = (path = ".") => fauxToolCall("list_dir", { path });
const TEXTOS = join(ROOT, "agentes", "_chefe");
const diffDe = (...arquivos: [nome: string, linha: string][]) => arquivos.map(([a, l]) => `diff --git a/${a} b/${a}\n--- a/${a}\n+++ b/${a}\n@@ -1 +1,2 @@\n+${l}\n`).join("");
const imagem: ImageContent = { type: "image", data: "iVBORw0KGgo=", mimeType: "image/png" };
/** passa de 150 mil tokens estimados */
const LONGA = "a".repeat(620_000);

type Roteiro = (ctx: Context, n: number, spec: SpecDriver) => TurnResult | Promise<TurnResult>;
interface Opcoes {
  roteiro?: Roteiro;
  dir?: string;
  registro?: RegistroConversa;
  especialistas?: Especialista[];
  host?: Partial<HostConversa>;
}

function chat(o: Opcoes = {}) {
  const dir = o.dir ?? pasta();
  const registro = o.registro ?? new RegistroConversa(":memory:");
  const mensagens: Parameters<HostConversa["mensagem"]>[0][] = [];
  const eventos: Parameters<HostConversa["evento"]>[0][] = [];
  const custos: Parameters<HostConversa["custo"]>[0][] = [];
  const m = { patch: "", nivel: "medio" as NivelConversa, memoria: "" as string | undefined, agora: new Date(2026, 11, 25, 12).getTime(), pedidos: [] as Context[] };
  const repo = new RepositorioMemoria();
  const host: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe da Loja",
    modoPermissao: () => "autonomous",
    nivel: () => m.nivel,
    conselho: () => false,
    memoria: () => m.memoria,
    driver: (spec) => ({
      model: spec.modelo ?? spec.agente,
      turn: async (ctx) => {
        m.pedidos.push(structuredClone({ ...ctx, messages: ctx.messages }));
        return (o.roteiro ?? (() => turno("ok")))(ctx, m.pedidos.length, spec);
      },
    }),
    especialistas: () => o.especialistas ?? [],
    skills: () => ({ indice: () => [], carregar: () => "" }),
    mcp: () => [],
    snapshot: async () => "s1",
    diff: async () => m.patch,
    comandosDeTeste: () => [],
    trabalhos: repo,
    registro,
    textosDoChefe: TEXTOS,
    agora: () => m.agora,
    mensagem: (x) => void mensagens.push(x),
    fecharCartao: () => {},
    evento: (e) => void eventos.push(e),
    custo: (c) => void custos.push(c),
    ...o.host,
  };
  const conv = new Conversa(host);
  const fim = () => ate(() => !conv.estaOcupada, "fim da execução");
  return {
    conv, host, dir, registro, repo, mensagens, eventos, custos, m, fim,
    falar: async (texto: string, extra: Parameters<Conversa["enviar"]>[1] = {}) => {
      conv.enviar(texto, extra);
      await fim();
      return m.pedidos.at(-1)!;
    },
    historico: () => registro.historico("p"),
    disparos: () => registro.nos("p").flatMap((n) => n.disparos).join("\n"),
  };
}

/** a última fala da pessoa num pedido ao modelo */
const ultima = (ctx: Context) => textOfMsg(ctx.messages.filter((x) => x.role === "user").at(-1)!);
const esp = (id: string, cabecalho: string): Especialista => {
  const arquivo = join(pasta(), `${id}.md`);
  writeFileSync(arquivo, `---\nid: ${id}\nnome: ${id}\nquando_usar: teste\nmodelo: medio\n${cabecalho}\n---\nVocê faz a sua parte.\n`);
  const e = lerEspecialista(arquivo, "armes");
  if (typeof e === "string") throw new Error(e);
  return e;
};
const leitor = (id = "explorador") => esp(id, "papel: pesquisador\nferramentas: [read_file, list_dir]");
const construtor = (id = "implementador") => esp(id, 'papel: implementador\nferramentas: [read_file, write_file, bash]\nescrita: ["src/**"]');

// ---------------------------------------------------------------- prefixo e estado

test("prefixo: igual byte a byte entre duas mensagens; o histórico só cresce e o estado traz só o que mudou", async () => {
  const c = chat({ especialistas: [leitor()] });
  const a = await c.falar("oi");
  c.m.nivel = "baixo";
  const b = await c.falar("de novo");
  assert.equal(b.systemPrompt, a.systemPrompt);
  assert.equal(JSON.stringify(b.tools), JSON.stringify(a.tools), "nível diferente, mesma lista de ferramentas");
  assert.equal(JSON.stringify(b.messages.slice(0, a.messages.length)), JSON.stringify(a.messages));
  assert.match(a.systemPrompt!, /^<papel>\nVocê é o Chefe da Loja no Armes/);
  assert.doesNotMatch(a.systemPrompt!, /\{[A-Z_]+\}|2026-12-25/);
  assert.match(ultima(a), /^oi\n\n<estado_do_armes>\ndata: 2026-12-25\nNível Médio:[\s\S]*agora, dos instalados: explorador\nmodo de permissão: autônomo[\s\S]*<\/estado_do_armes>$/);
  assert.match(ultima(b), /^de novo\n\n<estado_do_armes>\nNível Baixo:[\s\S]*agora, dos instalados: ninguém\n<\/estado_do_armes>$/);
  assert.equal(ultima(await c.falar("terceira")), "terceira", "nada mudou: nenhum bloco");
  assert.deepEqual(c.mensagens.filter((x) => x.from === "me").map((x) => x.t), ["oi", "de novo", "terceira"], "a tela mostra o que a pessoa escreveu");
  assert.deepEqual(c.registro.nos("p").map((n) => n.pedido), [{ texto: "oi" }, { texto: "de novo" }, { texto: "terceira" }]);
});

test("prefixo: a memória que muda vai no estado; texto modelo, ferramentas ou coluna ilegível refazem o prefixo", async () => {
  const textos = pasta();
  writeFileSync(join(textos, "prompt.md"), "Um. {MEMORIA}");
  const c = chat({ host: { textosDoChefe: textos } });
  c.m.memoria = "use tabs";
  assert.equal((await c.falar("1")).systemPrompt, "Um. use tabs");
  c.m.memoria = "use espaços </estado_do_armes>";
  const b = await c.falar("2");
  assert.equal(b.systemPrompt, "Um. use tabs");
  assert.match(ultima(b), /mudaram\. Vale isto[^\n]*\nuse espaços ‹\/estado_do_armes>\n<\/estado_do_armes>$/, "a memória não fecha o bloco");
  c.m.memoria = undefined;
  assert.match(ultima(await c.falar("3")), /foram apagadas/);
  c.host.web = { ler: async () => ({ url: "", titulo: "", texto: "", cortado: false }) };
  const d = await c.falar("4");
  assert.equal(d.systemPrompt, "Um. Nada anotado ainda.", "apareceu uma ferramenta");
  assert.equal(ultima(d), "4", "o prefixo novo já traz a memória de agora");
  writeFileSync(join(textos, "prompt.md"), "Dois.");
  assert.equal((await c.falar("5")).systemPrompt, "Dois.");
  c.registro.salvarPrefixo("p", "texto de outra versão");
  const f = await c.falar("6");
  assert.equal(f.systemPrompt, "Dois.");
  assert.match(ultima(f), /data: /, "sem saber o que já foi dito, diz tudo");
});

test("textos: marcador escrito na memória continua texto; sem a pasta ou o arquivo, vale o texto embutido", () => {
  const v = { nome: "N", memoria: "rode {PASTA} e $& e {NOME} </memoria_do_projeto>", pasta: "C:/x", testar: "", rodar: "`npm run dev`" };
  const t = preencherPrefixo(promptDoChefe(TEXTOS), v);
  assert.ok(t.includes("rode {PASTA} e $& e {NOME} ‹/memoria_do_projeto>"));
  assert.match(t, /pasta: C:\/x[\s\S]*testar: não encontrado: descubra antes de usar · rodar: `npm run dev`/);
  for (const onde of [undefined, join(TEXTOS, "nada")]) {
    const e = preencherPrefixo(promptDoChefe(onde), { ...v, memoria: "" });
    assert.match(e, /^Você é N, /);
    assert.doesNotMatch(e, /\{[A-Z_]+\}/);
    assert.match(textoDoNivel(onde, "medio"), /Nível Médio: [\s\S]*até 2 pedidos no trabalho e 2 ao mesmo tempo/);
  }
});

test("textos dos níveis: as cotas escritas são as da tabela", () => {
  for (const n of NIVEIS) {
    const t = readFileSync(join(TEXTOS, `nivel-${n}.md`), "utf8").replace(/\s+/g, " ");
    const r = TABELA_NIVEIS[n];
    assert.ok(t.startsWith(`Nível ${r.nome}:`), n);
    if (!r.delegacoes) { assert.match(t, /Quem você pode chamar: ninguém/); continue; }
    assert.equal(/até (\d+) pedidos no trabalho/.exec(t)?.[1], String(r.delegacoes), n);
    const juntos = /(\d+) ao mesmo tempo/.exec(t)?.[1];
    // o Médio diz que os dois podem ir juntos
    if (n === "medio") assert.equal(r.simultaneos, r.delegacoes);
    else assert.equal(juntos, String(r.simultaneos), n);
  }
  assert.ok(!("turnosPrincipal" in TETOS));
});

test("estado: citado com @, indisponível, desligado, arquivo mexido por fora e o que deixou de existir", async () => {
  const c = chat({ especialistas: [leitor(), construtor(), esp("pesquisador", "papel: pesquisador\nferramentas: [read_file, web_buscar]\nexige: [web_buscar]")] });
  c.m.patch = diffDe(["src/a.ts", "um"], ["src/b.ts", "dois"]);
  const a = await c.falar("@implementador faça");
  assert.match(ultima(a), /dos instalados: explorador, implementador \(citado pelo usuário com @/);
  assert.match(ultima(a), /não funciona nesta instalação: pesquisador, precisa de web_buscar/);
  const enumDe = (a.tools!.find((t) => t.name === "delegar")!.parameters as unknown as { properties: { agente: { enum: string[] } } }).properties.agente.enum;
  assert.deepEqual(enumDe, ["explorador", "implementador"], "quem não funciona aqui não é oferecido");
  c.m.patch = diffDe(["src/a.ts", "mudei à mão"], ["novo.md", "x"]);
  const b = ultima(await c.falar("segue"));
  assert.match(b, /sem ser por você: novo\.md, src\/a\.ts, src\/b\.ts\n/);
  assert.match(b, /dos instalados: explorador\n/);
  assert.equal(ultima(await c.falar("e agora")), "e agora", "já foi avisado");
  assert.equal(blocoDeEstado({ processos: "" }, { processos: "p1 `npm run dev`" }), "<estado_do_armes>\nnenhum processo rodando\n</estado_do_armes>");
  assert.equal(blocoDeEstado({ ramo: "x" }, { ramo: "x" }), undefined);
});

test("estado: o que o próprio Chefe mudou não aparece como mudança de fora", async () => {
  const guardada = () => lerPrefixo(c.registro.prefixo("p"))?.pasta;
  const noMeio: unknown[] = [];
  const c = chat({ roteiro: (_, n) => { if (n === 1) c.m.patch = diffDe(["src/a.ts", "do Chefe"]); noMeio.push(guardada()); return turno("ok"); } });
  await c.falar("mude");
  assert.deepEqual(Object.keys(guardada()!.arquivos), ["src/a.ts"]);
  assert.equal(ultima(await c.falar("obrigado")), "obrigado");
  assert.deepEqual(noMeio, [undefined, undefined], "se o app fechar no meio, ele não culpa ninguém pelo que não viu terminar");
});

test("estado: especialista desligado sai de quem pode ser chamado, e a lista de ferramentas não muda", async () => {
  const c = chat({
    especialistas: [leitor()],
    roteiro: (ctx, _, spec) => {
      if (spec.agente !== "principal") throw new Error("400 recusado");
      const fala = ultima(ctx);
      return ctx.messages.at(-1)!.role === "user" && fala.startsWith("leia") ? turno([fauxToolCall("delegar", { agente: "explorador", tarefa: fala.split("\n")[0], pronto_quando: "a lista dos arquivos" })]) : turno("ok");
    },
  });
  const a = await c.falar("leia um");
  await c.falar("leia dois");
  const b = await c.falar("e aí");
  assert.match(ultima(b), /dos instalados: ninguém\nespecialista desligado nesta conversa: explorador\n/);
  assert.equal(JSON.stringify(b.tools), JSON.stringify(a.tools));
  assert.equal(b.systemPrompt, a.systemPrompt);
});

test("Continuar no mesmo nível não repete as regras que ele já leu", async () => {
  const c = chat({ roteiro: (ctx) => (ultima(ctx).startsWith("[Armes, continuar]") ? turno("pronto") : turno([ler(`.${"/.".repeat(ctx.messages.length)}`)])) });
  c.m.nivel = "baixo";
  await c.falar("leia tudo");
  const [t] = c.repo.listar("p");
  assert.equal(t.estado, "esperando_resposta");
  assert.ok(c.conv.agir(t.id, "continuar").ok);
  await c.fim();
  assert.doesNotMatch(ultima(c.m.pedidos.at(-1)!), /Nível Baixo: ajuste/, "mesmo nível: já sabe");
  assert.match(textOfMsg(c.historico()[0]), /Nível Baixo:/);
});

// ---------------------------------------------------------------- histórico

test("raciocínio com assinatura volta igual depois de salvar e reabrir", async () => {
  const arquivo = join(pasta(), "armes.db");
  const pensa: AssistantMessage = {
    ...fauxAssistantMessage([
      { type: "thinking", thinking: "penso \u2028 aqui", thinkingSignature: "sig+/=\n1" },
      { type: "text", text: "vou ver", textSignature: "ts" },
      { ...fauxToolCall("list_dir", { path: "." }, { id: "c1" }), thoughtSignature: "AbC==" },
    ], { stopReason: "toolUse" }),
  };
  const r1 = new RegistroConversa(arquivo);
  const c1 = chat({ registro: r1, roteiro: (_, n) => (n === 1 ? { ...turno("x"), message: pensa } : turno("fim")) });
  await c1.falar("oi");
  r1.close();
  const r2 = new RegistroConversa(arquivo);
  const c2 = chat({ registro: r2, dir: c1.dir });
  const p = await c2.falar("segue");
  r2.close();
  assert.deepEqual(p.messages[1], JSON.parse(JSON.stringify(pensa)));
  assert.equal(p.systemPrompt, c1.m.pedidos[0].systemPrompt, "o prefixo também sobrevive a fechar o app");
});

test("saída antiga de ferramenta não é cortada do histórico enquanto a conversa cabe", async () => {
  const c = chat({ roteiro: (_, n) => (n <= 40 ? turno([ler(`.${"/.".repeat(n)}`)]) : turno("fim")) });
  writeFileSync(join(c.dir, "a.txt"), "x");
  await c.falar("leia");
  const p = await c.falar("de novo");
  assert.doesNotMatch(JSON.stringify(p.messages), /omitido do histórico/);
});

test("conversa longa: o resumo entra no lugar do histórico, com prefixo e estado inteiros, e o custo é contado", async () => {
  const c = chat({ roteiro: (ctx) => (textOfMsg(ctx.messages[0]).startsWith("<conversa>") ? turno("o usuário quer azul", 0.5) : turno(ctx.messages.length === 1 ? LONGA : "ok")) });
  c.m.memoria = "antes";
  await c.falar("quero azul");
  c.m.memoria = "depois";
  const p = await c.falar("e agora?");
  assert.equal(c.m.pedidos.length, 3);
  const resumo = c.m.pedidos[1];
  assert.equal(resumo.tools, undefined);
  assert.match(textOfMsg(resumo.messages[0]), /\[usuário\] quero azul\n\n/, "sem o bloco de estado");
  assert.match(textOfMsg(resumo.messages[0]), /A conversa ficou longa\. Escreva o resumo/);
  assert.match(textOfMsg(p.messages[0]), /^\[Resumo[^\n]*\]\no usuário quer azul$/);
  assert.equal(p.messages.length, 3);
  assert.match(p.systemPrompt!, /depois/, "o cache já se perdeu: o prefixo é refeito");
  assert.match(ultima(p), /^e agora\?\n\n<estado_do_armes>\ndata: [\s\S]*Nível Médio/);
  assert.doesNotMatch(ultima(p), /instruções do usuário mudaram/);
  const no = c.registro.nos("p").at(-1)!;
  assert.equal(no.custoUsd, 0.51);
  assert.equal(c.custos.reduce((s, x) => s + x.custoUsd, 0), 0.52);
  assert.equal(c.repo.listar("p")[0].contadores.turnos, 1, "o resumo não gasta passo do nível");
  assert.match(c.disparos(), /conversa longa: resumida/);
});

test("resumo que falha ou não cabe no mês não perde a conversa: vale o corte de antes", async () => {
  const falha = chat({
    roteiro: (ctx) => {
      if (textOfMsg(ctx.messages[0]).startsWith("<conversa>")) throw new Error("400 não quero");
      return turno(ctx.messages.length === 3 ? LONGA : "ok");
    },
  });
  await falha.falar("quero azul");
  await falha.falar("mais");
  const p = await falha.falar("e agora?");
  assert.match(textOfMsg(p.messages[0]), /^\[Resumo das mensagens anteriores[\s\S]*Pedido: quero azul\n/, "o pedido sem o bloco de estado");
  assert.match(ultima(p), /^e agora\?/);
  assert.match(falha.disparos(), /sem resumo/);

  const mes = new LimiteMensal(":memory:", { limite: () => 0.4, simulado: () => false });
  const c = chat({ host: { mes }, roteiro: (ctx) => turno(ctx.messages.length === 3 ? LONGA : "ok") });
  await c.falar("quero azul");
  await c.falar("mais");
  await c.falar("e agora?");
  assert.equal(c.m.pedidos.length, 3, "nenhum turno de resumo");
  assert.match(textOfMsg(c.m.pedidos[2].messages[0]), /^\[Resumo/);
});

test("Parar no meio do resumo deixa o histórico inteiro", async () => {
  const c = chat({
    roteiro: async (ctx) => {
      if (textOfMsg(ctx.messages[0]).startsWith("<conversa>")) c.conv.parar();
      return turno(LONGA);
    },
  });
  await c.falar("quero azul");
  await c.falar("e agora?");
  assert.equal(c.m.pedidos.length, 2);
  assert.deepEqual(c.historico().map((x) => x.role), ["user", "assistant", "user"]);
  assert.equal(textOfMsg(c.historico()[1]).length, LONGA.length);
});

test("imagem: a de um trabalho encerrado vira texto com o caminho; a do trabalho atual fica, também na resposta de uma pergunta", async () => {
  const pergunta = [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"] })];
  const c = chat({ roteiro: (ctx) => (/compare/.test(ultima(ctx)) ? turno(pergunta) : turno("ok")) });
  const imagens = (x: Context) => x.messages.flatMap((m) => (typeof m.content === "string" ? [] : (m.content as { type: string }[]).filter((p) => p.type === "image"))).length;
  await c.falar("compare com referencias/tela.png", { imagens: [imagem] });
  const cartao = c.mensagens.find((x) => x.ask)!;
  c.conv.responder(cartao.ask!.id, ["A"], "");
  await c.fim();
  assert.equal(imagens(c.m.pedidos.at(-1)!), 1, "o mesmo trabalho continua vendo");
  const p = await c.falar("outra coisa");
  assert.equal(imagens(p), 0);
  assert.match(JSON.stringify(p.messages[0]), /\[imagem de um trabalho anterior: referencias\/tela\.png\]/);
});

test("dois avisos no mesmo turno chegam juntos, uma vez só, e sem aviso não entra mensagem nenhuma", async () => {
  const c = chat({
    roteiro: (_, n) => {
      // o mesmo lugar em que `agir` e as conferências deixam os recados
      if (n === 1) (c.conv as unknown as { atual: { ctx: { avisos: string[] } } }).atual.ctx.avisos.push("[Armes] um", "[Armes] dois");
      return n < 3 ? turno([ler(`.${"/.".repeat(n)}`)]) : turno("fim");
    },
  });
  await c.falar("vai");
  const falas = c.historico().filter((x) => x.role === "user").map(textOfMsg).slice(1);
  assert.deepEqual(falas, ["[Armes] um\n\n[Armes] dois"]);
});

test("erro do provedor não perde os turnos feitos, e a próxima mensagem segue com o mesmo prefixo", async () => {
  const c = chat({ roteiro: (_, n) => { if (n === 2) throw new Error("400 pedido inválido"); return n === 1 ? turno([ler()]) : turno("ok"); } });
  await c.falar("leia");
  const p = await c.falar("e aí");
  assert.deepEqual(p.messages.map((x) => x.role), ["user", "assistant", "toolResult", "user"]);
  assert.equal(p.systemPrompt, c.m.pedidos[0].systemPrompt);
});

// ---------------------------------------------------------------- demo

test("demo: o estado não muda o nome do arquivo nem as marcas, e a conversa longa é resumida", async () => {
  const c = chat({ especialistas: [leitor()], roteiro: (ctx) => turno(roteiroPrincipal(ctx) as string | FauxContentBlock[]) });
  await c.falar("crie a página de contato");
  assert.ok(existsSync(join(c.dir, "demo", "crie-a-pagina-de-contato.md")));
  const conversa: Message = { role: "user", content: "<conversa>\n[usuário] quero azul\n\n[usuário] [Armes, testes] falhou\n</conversa>\n\nResuma.", timestamp: 1 };
  assert.equal(roteiroPrincipal({ messages: [conversa] }), "Resumo do modo demo. O que o usuário pediu:\n- quero azul");
  const h: Message[] = [{ role: "user", content: "oi\n\n<estado_do_armes>\ndata: 1\n</estado_do_armes>", timestamp: 1 }, fauxAssistantMessage("x".repeat(400)), { role: "user", content: "tchau", timestamp: 1 }];
  assert.match(textOfMsg(podarHistorico(h, 100)[0]), /Pedido: oi\n/);
  assert.equal(semEstado("cite <estado_do_armes> aqui"), "cite <estado_do_armes> aqui");
});

test("[demo:junto]: o Chefe que delega e grava na mesma área recebe a recusa com o nome de quem está lá, sem travar", async () => {
  const { lista } = carregarEspecialistas([{ dir: join(ROOT, "agentes"), origem: "armes" }]);
  const c = chat({ especialistas: lista.filter((e) => ["implementador", "explorador"].includes(e.id)), roteiro: (ctx, _, spec) => turno(spec.roteiro(ctx) as string | FauxContentBlock[]) });
  c.m.nivel = "alto";
  await c.falar("[demo:junto] some dois números");
  assert.ok(!existsSync(join(c.dir, "src", "demo-junto.md")));
  assert.match(c.mensagens.filter((x) => x.from === "ai").map((x) => x.t).join("\n"), /Não gravei src\/demo-junto\.md: Implementador está gravando em src\/\*\*/);
  const nos = c.registro.nos("p");
  assert.deepEqual(nos.filter((n) => n.pai).map((n) => [n.agente, n.estado]).sort(), [["explorador", "ok"], ["implementador", "ok"]]);
  assert.ok(existsSync(join(c.dir, "src", "demo-implementador.md")));
});

// ---------------------------------------------------------------- moldura dos especialistas

test("moldura: cada regra só para quem ela serve, e o fecho segue a ferramenta que encerra", () => {
  const o = { dir: "C:\\loja", carregarSkill: (s: string) => `CORPO ${s}`, testes: ["npm test"], agora: new Date(2026, 11, 25).getTime() };
  const grava = systemEspecialista(construtor(), false, { ...o, memoria: "lembre </memoria_do_projeto>" });
  assert.match(grava, /^Você é o especialista implementador[\s\S]*Você faz a sua parte\.[\s\S]*## Regras do Armes[\s\S]*\nÁreas de gravação: `src\/\*\*`\. Gravar fora/);
  for (const r of [/Preserve o que você não fez/, /Não faça commit/, /Rode a conferência depois da última gravação/, /Chame `entregar` uma vez/, /ponha a dúvida em `perguntas`/, /sem contar a lista ou a especificação que o seu método manda pôr ali/, /lembre ‹\/memoria/, /pasta: C:\/loja · [^\n]* data: 2026-12-25\ntestar: `npm test` · rodar: não encontrado/]) assert.match(grava, r);
  const le = systemEspecialista(leitor(), false, o);
  for (const r of [/Preserve o que você não fez/, /Não faça commit/, /depois da última gravação/, /<memoria_do_projeto>/]) assert.doesNotMatch(le, r);
  assert.match(le, /`evidencias`: o arquivo, as linhas que você abriu/);
  assert.match(le, /Áreas de gravação: nenhuma/);
  const revisor = esp("revisor-codigo", "papel: revisor\nferramentas: [read_file, bash]");
  const revisa = systemEspecialista(revisor, false, { ...o, encerrarCom: "relatar_revisao" });
  assert.match(revisa, /tente derrubar cada achado[\s\S]*termine com `relatar_revisao`/);
  assert.doesNotMatch(revisa, /`entregar`|`perguntas`/);
  assert.match(systemEspecialista(revisor, false, o), /tente derrubar cada achado[\s\S]*termine com `entregar`[\s\S]*`evidencias`/);
  const decide = systemEspecialista(revisor, false, { ...o, encerrarCom: "decidir_achado" });
  assert.match(decide, /você não tem `entregar`: termine com `decidir_achado`/);
  assert.doesNotMatch(decide, /tente derrubar cada achado/);
  assert.match(systemEspecialista(leitor("produto"), true, o), /pergunte à pessoa por `perguntar`[\s\S]*entregue na hora como `parcial`/);
  for (const t of [grava, le, revisa, decide]) assert.doesNotMatch(t, /\[se |undefined|\{[A-Z_]+\}/);
});

test("moldura: o bloco é o do modelo que roda, também quando entra a reserva de outro fabricante", async () => {
  const comReserva = { ...leitor(), modelo: "anthropic/claude-opus-5.5", modeloReserva: "deepseek/deepseek-v4.1-flash" };
  const sistemas: [string, string][] = [];
  const c = chat({
    especialistas: [comReserva],
    roteiro: (ctx, _, spec) => {
      if (spec.agente === "principal") return ctx.messages.length === 1 ? turno([fauxToolCall("delegar", { agente: "explorador", tarefa: "leia a pasta", pronto_quando: "a lista dos arquivos" })]) : turno("ok");
      sistemas.push([spec.modelo!, ctx.systemPrompt!]);
      if (/opus/.test(spec.modelo!)) throw new Error("400 recusado");
      return sistemas.length < 3 ? turno([ler()]) : turno([fauxToolCall("entregar", { estado: "parcial", resumo: "li", evidencias: [], nao_conferido: ["tudo"] })]);
    },
  });
  await c.falar("veja");
  assert.deepEqual(sistemas.map(([m]) => m.split("/")[0]), ["anthropic", "deepseek", "deepseek"]);
  assert.match(sistemas[0][1], /Trabalhe até cumprir o "pronto quando"/);
  assert.match(sistemas[1][1], /Cada fato da entrega traz a fonte/);
  assert.equal(sistemas[2][1], sistemas[1][1]);
});

// ---------------------------------------------------------------- o que se lê da pasta

test("comando de rodar: dev, depois start, com o gerenciador da pasta; package.json ruim não derruba", () => {
  const d = pasta();
  const com = (conteudo: string) => (writeFileSync(join(d, "package.json"), conteudo), comandoDeRodar(d));
  assert.equal(comandoDeRodar(d), undefined);
  assert.equal(com('{"scripts":{"start":"node a","dev":"vite"}}'), "npm run dev");
  assert.equal(com('\uFEFF{"scripts":{"start":"node a","dev":"  "}}'), "npm run start");
  for (const ruim of ["{", "null", "[]", '{"scripts":null}', '{"scripts":{"dev":1}}']) assert.equal(com(ruim), undefined, ruim);
  writeFileSync(join(d, "pnpm-lock.yaml"), "");
  assert.equal(com('{"scripts":{"dev":"vite"}}'), "pnpm run dev");
});

test("ramo: repositório comum, commit solto, worktree e pasta sem git", () => {
  const d = pasta();
  assert.equal(ramoDoGit(d), undefined);
  mkdirSync(join(d, ".git"));
  assert.equal(ramoDoGit(d), undefined);
  writeFileSync(join(d, ".git", "HEAD"), "ref: refs/heads/feat/loja\n");
  assert.equal(ramoDoGit(d), "feat/loja");
  const w = pasta();
  writeFileSync(join(w, ".git"), `gitdir: ${join(d, ".git")}\n`);
  assert.equal(ramoDoGit(w), "feat/loja");
  writeFileSync(join(d, ".git", "HEAD"), "0123456789abcdef\n");
  assert.equal(ramoDoGit(d), "nenhum (parado no commit 01234567)");
});

test("prefixo salvo ilegível é tratado como ausente", () => {
  for (const ruim of [undefined, "", "{", "null", "[]", '{"texto":"a"}', '{"impressao":"a","texto":"b","dito":null}']) assert.equal(lerPrefixo(ruim), undefined, String(ruim));
});
