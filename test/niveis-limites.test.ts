/**
 * O Chefe por nível: trabalho salvo, limites e cartões (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, T2.1a). Sem modelo e sem rede: o
 * Chefe é um roteiro escrito aqui, a pasta é um texto e o relógio anda por conta do teste.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fauxAssistantMessage, fauxText, fauxThinking, fauxToolCall, type Context, type FauxContentBlock } from "@earendil-works/pi-ai";
import type { TurnResult } from "../src/agent/loop.js";
import { Conversa, type HostConversa } from "../src/conversa/conversa.js";
import { roteiroPrincipal } from "../src/conversa/demo.js";
import { citadosComArroba } from "../src/conversa/equipe.js";
import { lerEspecialista, type Especialista } from "../src/conversa/especialistas.js";
import { fraseDeAndamento } from "../src/conversa/eventos.js";
import { TABELA_NIVEIS } from "../src/conversa/niveis.js";
import { RegistroConversa } from "../src/conversa/registro.js";
import type { ModeloEEsforco, ModeloFaltando, Nivel, SpecDriver, TrabalhoSalvo } from "../src/conversa/tipos.js";
import { RepositorioMemoria } from "../src/conversa/trabalho.js";
import { LimiteMensalError } from "../src/core/conta-mes.js";
import { ROOT } from "../src/core/config.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";

const pastas: string[] = [];
after(() => {
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 3 });
});

async function ate<T>(f: () => T | undefined | null | false, oque: string, ms = 15_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 5))) {
    const v = f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

const turno = (blocos: string | FauxContentBlock[], o: { custo?: number; parada?: "error"; erro?: string } = {}): TurnResult => ({
  message: fauxAssistantMessage(blocos, { stopReason: o.parada ?? (Array.isArray(blocos) && blocos.some((b) => b.type === "toolCall") ? "toolUse" : "stop"), ...(o.erro ? { errorMessage: o.erro } : {}) }),
  usage: { input: 10, output: 5, cacheRead: 100, cacheWrite: 20, costUsd: o.custo ?? 0.01, costSource: "provider" },
});
const ler = (path = ".") => fauxToolCall("list_dir", { path });
const PERGUNTA = [fauxToolCall("perguntar", { pergunta: "A ou B?", opcoes: ["A", "B"], recomendada: "A", porque: "é mais simples" })];
const MUDANCA = "diff --git a/src/a.ts b/src/a.ts\n--- a/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1,2 @@\n+export const x = 1;\n";
const OUTRA = MUDANCA.replace("x = 1", "x = 2");

type Msg = Parameters<HostConversa["mensagem"]>[0];
interface Opcoes {
  roteiro: (agente: string, ctx: Context, n: number) => TurnResult | Promise<TurnResult>;
  nivel?: () => Nivel;
  testes?: string[];
  especialistas?: Especialista[];
  modo?: "default" | "autonomous";
  limiteUsd?: number;
  modelo?: () => ModeloEEsforco | ModeloFaltando;
  semTrabalhos?: boolean;
  /** abre de novo o que outro chat deixou */
  antes?: { repo: RepositorioMemoria; registro: RegistroConversa };
  mes?: LimiteMensal;
  aoReceber?: (m: Msg, c: Conversa) => void;
}

function chat(o: Opcoes) {
  const dir = mkdtempSync(join(tmpdir(), "armes-limites-"));
  pastas.push(dir);
  const repo = o.antes?.repo ?? new RepositorioMemoria();
  const registro = o.antes?.registro ?? new RegistroConversa(":memory:");
  const mensagens: Msg[] = [];
  const eventos: Parameters<HostConversa["evento"]>[0][] = [];
  const fechados: [string, string][] = [];
  const specs: SpecDriver[] = [];
  const custos: Parameters<HostConversa["custo"]>[0][] = [];
  const m = { patch: "", fotos: 0, agora: 1_000_000, chamadas: 0, pedidos: [] as Context[] };
  let conv: Conversa;
  const host: HostConversa = {
    projeto: "p",
    dir: () => dir,
    nomeChefe: () => "Chefe",
    modoPermissao: () => o.modo ?? "autonomous",
    nivel: o.nivel ?? (() => "medio"),
    conselho: () => false,
    memoria: () => undefined,
    driver: (spec) => {
      specs.push(spec);
      return {
        model: spec.modelo ?? spec.agente,
        turn: async (ctx, t) => {
          const n = ++m.chamadas;
          m.pedidos.push({ ...ctx, messages: [...ctx.messages] });
          const r = await o.roteiro(spec.agente, ctx, n);
          if (spec.reservaMes) o.mes?.registrar({ usd: r.usage.costUsd, agente: spec.agente, modelo: "m", projeto: "p", reserva: spec.reservaMes });
          for (const p of r.message.content) if (p.type === "text") t.onDelta?.(p.text);
          return r;
        },
      };
    },
    especialistas: () => o.especialistas ?? [],
    skills: () => ({ indice: () => [], carregar: () => "" }),
    snapshot: async () => `s${++m.fotos}`,
    diff: async () => m.patch,
    comandosDeTeste: () => o.testes ?? [],
    ...(o.limiteUsd !== undefined ? { limiteUsd: () => o.limiteUsd! } : {}),
    ...(o.modelo ? { modeloDoChefe: o.modelo } : {}),
    ...(o.semTrabalhos ? {} : { trabalhos: repo }),
    ...(o.mes ? { mes: o.mes } : {}),
    registro,
    agora: () => m.agora,
    mensagem: (x) => {
      mensagens.push(x);
      o.aoReceber?.(x, conv);
    },
    fecharCartao: (id, escolha) => fechados.push([id, escolha]),
    evento: (e) => eventos.push(e),
    custo: (c) => custos.push(c),
  };
  conv = new Conversa(host);
  const fim = () => ate(() => !conv.estaOcupada, "fim da execução");
  const cartoes = (kind?: string) => mensagens.filter((x) => x.ask && (!kind || x.ask.kind === kind));
  return {
    conv, host, repo, registro, mensagens, eventos, fechados, specs, custos, m, fim, cartoes,
    falar: async (texto: string, extra: Parameters<Conversa["enviar"]>[1] = {}) => {
      conv.enviar(texto, extra);
      await fim();
    },
    escolher: async (rotulo: string) => {
      const c = cartoes().at(-1)!;
      assert.ok(conv.responder(c.ask!.id, [rotulo], ""));
      await fim();
    },
    trabalhos: () => repo.listar("p"),
    /** o trabalho mais novo */
    t: () => repo.listar("p")[0],
    antes: () => ({ repo, registro }),
    textos: () => mensagens.filter((x) => x.from === "ai").map((x) => x.t).join("\n"),
  };
}

const conta = (limite: number) => new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
const situacoes = (t: TrabalhoSalvo) => t.recibo!.itens.map((i) => i.situacao);
const explorador = () => {
  const e = lerEspecialista(join(ROOT, "agentes", "explorador.md"), "armes");
  assert.equal(typeof e, "object", String(e));
  return e as Especialista;
};
const semFim = (_a: string, _c: Context, n: number) => turno([ler(`.${"/.".repeat(n)}`)]);

// ---------------------------------------------------------------- um por limite

test("turnos: para no limite do nível com a conferência feita, abre um cartão só, e Continuar dá mais uma cota com a mesma foto e o mesmo gasto", async () => {
  const c = chat({ roteiro: (a, x, n) => (n <= 60 ? semFim(a, x, n) : turno("Terminei.")), testes: ["exit 0"] });
  c.m.patch = MUDANCA;
  await c.falar("faça o x");
  assert.equal(c.m.chamadas, 60);
  const t = c.t();
  assert.equal(t.estado, "esperando_resposta");
  assert.equal(t.limite, "turnos");
  assert.equal(t.foto, "s1");
  assert.ok(situacoes(t).includes("conferido por comando"), "os testes já tinham rodado");
  const [cartao, ...outros] = c.cartoes();
  assert.equal(outros.length, 0);
  assert.equal(cartao.ask!.kind, "limite");
  assert.deepEqual(cartao.ask!.limite, { qual: "turnos", uso: "60 de 60" });
  assert.deepEqual(cartao.ask!.opts, ["Continuar", "Entregar como está", "Parar"]);
  const final = c.mensagens.at(-2)!;
  assert.match(final.t, /Parei antes do fim: limite de turnos/);
  assert.equal(final.trabalho, t.id);
  assert.equal(final.recibo!.estado, "nao_concluido");
  assert.equal(final.acoes, undefined, "os botões são os do cartão");

  await c.escolher("Continuar");
  const d = c.t();
  assert.equal(d.id, t.id, "o mesmo trabalho");
  assert.equal(d.estado, "concluido");
  assert.equal(d.contadores.cotas, 2);
  assert.equal(d.contadores.turnos, 61);
  assert.equal(c.m.fotos, 1, "a mesma foto");
  assert.ok(Math.abs(d.contadores.custoUsd - 0.61) < 1e-9, String(d.contadores.custoUsd));
  assert.ok(Math.abs(d.recibo!.custoUsd - 0.61) < 1e-9);
  assert.equal(d.limite, undefined);
  assert.deepEqual(c.fechados, [[cartao.ask!.id, "Continuar"]]);
  assert.equal(c.mensagens.filter((x) => x.from === "me").length, 1, "o botão não vira uma fala da pessoa");
  assert.match(JSON.stringify(c.registro.historico("p")), /\[Armes, continuar\] .*mais uma cota do nível Médio/);
});

test("tempo: conta pelo relógio, para antes do próximo turno e não corre com um cartão de permissão aberto", async () => {
  let c!: ReturnType<typeof chat>;
  c = chat({
    modo: "default",
    roteiro: (_a, _x, n) => {
      if (n === 1) return turno([fauxToolCall("bash", { command: "npm run gerar" })]);
      c.m.agora += 11 * 60_000;
      return turno([ler(`.${"/.".repeat(n)}`)]);
    },
    aoReceber: (m, conv) => {
      if (m.ask?.kind !== "permission") return;
      assert.equal(c.t().contadores.turnos, 1, "salvo antes da espera");
      c.m.agora += 3 * 60 * 60_000; // três horas até a pessoa responder
      setImmediate(() => conv.responder(m.ask!.id, ["Negar"], ""));
    },
  });
  c.m.patch = MUDANCA;
  await c.falar("faça o x");
  const t = c.t();
  assert.equal(c.m.chamadas, 3, "depois da permissão, mais dois turnos de 11 minutos");
  assert.equal(t.limite, "tempo");
  assert.equal(t.contadores.tempoAtivoMs, 22 * 60_000);
  assert.deepEqual(c.cartoes("limite")[0].ask!.limite, { qual: "tempo", uso: "22 de 20 min" });
  assert.ok(t.recibo, "com recibo");
  // esperar a decisão também não conta
  c.m.agora += 24 * 60 * 60_000;
  await c.escolher("Continuar");
  assert.equal(c.t().contadores.cotas, 2);
  assert.equal(c.t().contadores.tempoAtivoMs, 44 * 60_000);
  assert.equal(c.m.fotos, 1);
});

test("correções: no Baixo a falha volta uma vez; depois o cartão oferece o Médio, que retoma o mesmo trabalho com o diff e a falha", async () => {
  // cada conserto muda a falha: a mesma duas vezes pararia antes da cota
  const testes = ["exit 1"];
  const c = chat({ nivel: () => "baixo", roteiro: (_a, _x, n) => ((testes[0] = `echo "falha ${n}"; exit 1`), turno("Feito.")), testes });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  const t = c.t();
  assert.equal(c.m.chamadas, 2, "uma correção só");
  assert.equal(t.contadores.correcoes, 1);
  assert.equal(t.limite, "correcoes");
  assert.equal(t.recibo!.estado, "nao_concluido");
  const cartao = c.cartoes("limite")[0].ask!;
  assert.deepEqual(cartao.opts, ["Continuar", "Continuar no Médio", "Entregar como está", "Parar"]);
  assert.equal(cartao.recomendada, "Continuar no Médio");
  assert.equal(cartao.limite!.subirPara, "medio");
  assert.match(cartao.texto, /testes continuam falhando depois de 1 tentativa de conserto/);

  await c.escolher("Continuar no Médio");
  const d = c.t();
  assert.equal(c.trabalhos().length, 1, "o mesmo trabalho");
  assert.equal(d.nivel, "medio");
  assert.equal(d.contadores.cotas, 1);
  assert.equal(d.contadores.correcoes, 2, "a cota do Médio, do zero");
  assert.equal(c.m.chamadas, 5);
  assert.equal(d.contadores.turnos, 3);
  assert.ok(Math.abs(d.contadores.custoUsd - 0.05) < 1e-9, "o gasto de antes fica");
  assert.equal(d.foto, "s1");
  const chegou = JSON.stringify(c.m.pedidos[2].messages.at(-1));
  assert.match(chegou, /para o nível Médio/);
  assert.match(chegou, /Ficou sem resolver/);
  assert.match(chegou, /export const x = 1/);

  const ultimo = c.cartoes("limite").at(-1)!.ask!;
  assert.deepEqual(ultimo.opts, ["Continuar", "Continuar no Alto", "Entregar como está", "Parar"]);
  assert.equal(ultimo.limite!.subirPara, "alto");
  assert.equal(c.host.nivel(), "baixo", "o projeto não muda de nível");
});

test("correções: conserto que passa não abre cartão, mesmo tendo gasto todas", async () => {
  let c!: ReturnType<typeof chat>;
  const testes = ["exit 1"];
  c = chat({ nivel: () => "baixo", roteiro: (_a, _x, n) => (n === 2 && (testes[0] = "exit 0"), turno("Feito.")), testes });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  assert.equal(c.t().estado, "concluido");
  assert.equal(c.t().contadores.correcoes, 1);
  assert.equal(c.cartoes().length, 0);
});

test("delegações: recusa por falta de cota não para o Chefe; o cartão vem no fim, e o que ficou pronto continua pronto", async () => {
  const cota = TABELA_NIVEIS.medio.delegacoes;
  let feitos = 0;
  const c = chat({
    especialistas: [explorador()],
    roteiro: (a, _x) => {
      if (a === "explorador") return turno([fauxToolCall("entregar", { estado: "ok", resumo: "nada", nao_conferido: [] })]);
      return feitos++ <= cota ? turno([fauxToolCall("delegar", { agente: "explorador", tarefa: `ache a parte ${"x".repeat(feitos)}`, pronto_quando: "lista" })]) : turno("Fiz sozinho.");
    },
  });
  await c.falar("veja");
  const t = c.t();
  assert.equal(feitos, cota + 2, "o Chefe seguiu depois da recusa");
  assert.equal(t.contadores.delegacoes, cota);
  assert.equal(t.limite, "delegacoes");
  assert.equal(t.estado, "esperando_resposta");
  assert.equal(t.recibo!.estado, "concluido");
  const cartao = c.cartoes("limite")[0].ask!;
  assert.equal(cartao.limite!.uso, `${cota} de ${cota}`);
  assert.equal(cartao.recomendada, "Entregar como está");
  await c.escolher("Continuar");
  assert.equal(c.t().contadores.cotas, 2);
  assert.equal(c.t().estado, "concluido", "com cota nova, a recusa antiga não abre outro cartão");
});

// ---------------------------------------------------------------- ações

test("entregar e parar não chamam modelo; ação que não cabe diz por quê", async () => {
  const c = chat({ nivel: () => "baixo", roteiro: () => turno("Feito."), testes: ["exit 1"] });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  const antes = c.m.chamadas;
  await c.escolher("Entregar como está");
  assert.equal(c.m.chamadas, antes);
  assert.equal(c.t().estado, "nao_concluido", "ficou teste falhando");
  assert.equal(c.t().recibo!.estado, "nao_concluido");
  assert.match(c.mensagens.at(-1)!.t, /^Entregue como está\. O recibo acima diz/);
  assert.equal(c.mensagens.at(-1)!.recibo, undefined, "ele já está na mensagem de cima");
  assert.equal(c.t().cartao, undefined);
  for (const a of ["continuar", "entregar", "parar", "revisar-diff", "mudar-contrato"] as const) assert.match((c.conv.agir(c.t().id, a) as { motivo: string }).motivo, /já terminou/);
  assert.match((c.conv.agir("t-nada", "continuar") as { motivo: string }).motivo, /não existe/);

  await c.falar("de novo");
  const { id } = c.t();
  await c.escolher("Parar");
  assert.equal(c.t().estado, "parado");
  assert.deepEqual(c.mensagens.at(-1)!.acoes!.map((a) => a.acao), ["continuar"], "dá para mudar de ideia");
  assert.deepEqual(c.conv.agir(id, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.t().contadores.cotas, 1, "continuar um trabalho parado não soma cota");
});

test("entregar como está sem nada quebrado conclui", async () => {
  const c = chat({ roteiro: semFim, testes: ["exit 0"] });
  c.m.patch = MUDANCA;
  await c.falar("faça o x");
  await c.escolher("Entregar como está");
  assert.equal(c.t().estado, "concluido");
  assert.equal(c.t().recibo!.motivo, undefined);
});

test("Continuar duas vezes seguidas roda um trabalho só; com o chat ocupado, espera a vez", async () => {
  let soltar!: () => void;
  const presa = new Promise<void>((ok) => (soltar = ok));
  const c = chat({ nivel: () => "baixo", roteiro: async (a, x, n) => (n <= 30 ? semFim(a, x, n) : n === 31 ? (await presa, turno("Outra.")) : turno("Terminei.")) });
  await c.falar("faça o x");
  const { id } = c.t();
  c.conv.enviar("outra coisa");
  assert.deepEqual(c.conv.agir(id, "continuar"), { ok: true });
  assert.match((c.conv.agir(id, "continuar") as { motivo: string }).motivo, /já está em andamento/);
  soltar();
  await ate(() => !c.conv.estaOcupada && c.repo.ler("p", id)!.estado === "concluido", "o trabalho continuado terminou");
  assert.equal(c.m.chamadas, 32);
  assert.equal(c.trabalhos().length, 2);
  assert.equal(c.mensagens.filter((x) => x.from === "me").length, 2, "o botão não apareceu como fala, nem na fila");
});

test("Terminar mais simples: não delega, não corrige, não abre cartão e diz isso no recibo; a tela sabe que já foi pedido", async () => {
  let c!: ReturnType<typeof chat>;
  c = chat({
    especialistas: [explorador()],
    testes: ["exit 1"],
    roteiro: (_a, _x, n) => {
      if (n === 1) {
        const t = c.conv.estado().trabalho!;
        assert.equal(t.simplificar, undefined);
        assert.deepEqual(c.conv.agir(t.id, "simplificar"), { ok: true });
        assert.equal(c.conv.estado().trabalho!.simplificar, true);
        assert.match((c.conv.agir(t.id, "simplificar") as { motivo: string }).motivo, /andamento/, "o botão já foi usado");
        return turno([ler()]);
      }
      return n === 2 ? turno([fauxToolCall("delegar", { agente: "explorador", tarefa: "ache", pronto_quando: "lista" })]) : turno("Fechei.");
    },
  });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  assert.equal(c.m.chamadas, 3, "a falha dos testes não voltou");
  assert.match(JSON.stringify(c.m.pedidos[1].messages), /\[Armes, simplificar\]/);
  assert.equal(JSON.stringify(c.m.pedidos[2].messages).split("[Armes, simplificar]").length, 2, "o aviso entra uma vez");
  assert.match(JSON.stringify(c.m.pedidos[2].messages), /sem novas delegações\. Feche/);
  const t = c.t();
  assert.equal(t.contadores.delegacoes, 0);
  assert.equal(t.contadores.correcoes, 0);
  assert.equal(t.estado, "nao_concluido");
  assert.equal(c.cartoes().length, 0);
  assert.ok(t.recibo!.itens.some((i) => i.texto === "Terminado mais simples, a seu pedido"));
  assert.ok(c.eventos.some((e) => e.type === "trabalho" && e.simplificar === true));
});

// ---------------------------------------------------------------- limite do mês e outros tetos

test("limite do mês no meio de um turno: nenhum turno a mais; Continuar só com saldo, no mesmo trabalho e na mesma cota", async () => {
  let limite = 1;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  const c = chat({ mes, roteiro: (a, x, n) => (n === 1 ? turno([ler()], { custo: 0.98 }) : n === 2 ? turno("Terminei.") : semFim(a, x, n)) });
  c.m.patch = MUDANCA;
  await c.falar("faça o x");
  assert.equal(c.m.chamadas, 1);
  const t = c.t();
  assert.equal(t.estado, "esperando_limite");
  assert.equal(t.limite, "mes");
  assert.equal(c.cartoes().length, 0, "sem cartão");
  assert.match(c.mensagens.at(-1)!.t, /limite do mês/);
  assert.deepEqual(c.mensagens.at(-1)!.acoes, [{ acao: "continuar", rotulo: "Continuar", precisaDeSaldo: true }]);
  assert.equal(mes.uso().reservadoUsd, 0, "a reserva do Chefe foi solta");
  mes.registrar({ usd: 0.02, agente: "outro", modelo: "m" });
  assert.match((c.conv.agir(t.id, "continuar") as { motivo: string }).motivo, /limite do mês acabou/i);
  assert.equal(c.t().estado, "esperando_limite");
  limite = 5;
  assert.deepEqual(c.conv.agir(t.id, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.t().estado, "concluido");
  assert.equal(c.t().contadores.cotas, 1);
  assert.equal(c.m.fotos, 1);
});

test("limite do mês num turno só de texto com teste vermelho: a conferência roda, e nenhum turno a mais", async () => {
  const mes = conta(1);
  const c = chat({ mes, roteiro: () => turno("Feito.", { custo: 0.99 }), testes: ["exit 1"] });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  assert.equal(c.m.chamadas, 1);
  assert.equal(c.t().estado, "esperando_limite");
  assert.ok(situacoes(c.t()).includes("não concluído"), "o recibo diz que os testes falham");
});

test("limite do mês recusado pelo provedor no turno é a mesma parada, e não um erro", async () => {
  const c = chat({ roteiro: () => Promise.reject(new LimiteMensalError("O limite do mês não cobre mais um passo.")) });
  await c.falar("faça o x");
  assert.equal(c.t().estado, "esperando_limite");
  assert.doesNotMatch(c.textos(), /Não consegui terminar/);
});

test("mês sem saldo: mensagem nova não começa, a resposta de uma pergunta guarda o trabalho e o que foi respondido", async () => {
  const mes = conta(1);
  const c = chat({ mes, roteiro: (_a, _x, n) => (n === 1 ? turno(PERGUNTA) : turno("Certo.")) });
  await c.falar("faça o x");
  mes.registrar({ usd: 2, agente: "outro", modelo: "m" });
  c.conv.enviar("e o y", { ultracode: true });
  await c.fim();
  assert.match(c.mensagens.at(-1)!.t, /^Não comecei “e o y”: O limite do mês acabou/);
  assert.equal(c.trabalhos().length, 1, "nenhum trabalho novo");
  await c.escolher("B");
  assert.equal(c.m.chamadas, 1);
  assert.equal(c.t().estado, "esperando_limite");
  assert.match(c.t().ctx.pedido, /A ou B\?”: B/);
  assert.deepEqual(c.mensagens.at(-1)!.acoes!.map((a) => a.acao), ["continuar"]);
});

test("pouco saldo: começa se um turno couber", async () => {
  const c = chat({ mes: conta(0.1), roteiro: () => turno("Oi.") });
  await c.falar("oi");
  assert.equal(c.t().estado, "concluido");
});

test("limiteUsd do anfitrião continua valendo, somando as execuções do mesmo trabalho", async () => {
  const c = chat({ limiteUsd: 0.5, roteiro: () => turno(PERGUNTA, { custo: 0.6 }) });
  await c.falar("faça o x");
  await c.escolher("A");
  assert.equal(c.m.chamadas, 1);
  assert.match(c.mensagens.at(-1)!.t, /limite de gasto/);
  assert.equal(c.t().estado, "parado");
});

test("modelo do Chefe: vai com o esforço nos cinco níveis; sem modelo, não começa e diz por quê", async () => {
  const modelo: ModeloEEsforco = { modelo: "google/gemini-4-carbon", esforco: "high" };
  for (const n of Object.keys(TABELA_NIVEIS) as (keyof typeof TABELA_NIVEIS)[]) {
    const c = chat({ nivel: () => n, modelo: () => modelo, roteiro: () => turno("Oi.") });
    await c.falar("oi");
    assert.deepEqual([c.specs[0].modelo, c.specs[0].esforco], ["google/gemini-4-carbon", "high"]);
    const [no] = c.registro.nos("p");
    assert.deepEqual([no.nivel, no.esforco], [n, "high"]);
  }
  const sem = chat({ modelo: () => ({ papel: "chefe", motivo: "escolha o modelo do Chefe em Configurações" }), roteiro: () => turno("Oi.") });
  await sem.falar("oi");
  assert.equal(sem.m.chamadas, 0);
  assert.match(sem.textos(), /Não comecei “oi”: escolha o modelo do Chefe/);
});

// ---------------------------------------------------------------- app fechado

test("app fechado no meio: a instância nova mostra Continuar uma vez e mantém a foto original", async () => {
  let soltar!: (t: TurnResult) => void;
  const a = chat({ roteiro: (_a, _x, n) => (n === 1 ? turno([fauxToolCall("write_file", { path: "a.txt", content: "1" })]) : new Promise<TurnResult>((ok) => (soltar = ok))) });
  a.m.patch = MUDANCA;
  a.conv.enviar("grave o a, por favor");
  await ate(() => a.m.chamadas === 2 && a.t().diffHash !== undefined, "segundo turno preso");
  const { id, foto } = a.t();
  assert.equal(a.t().estado, "rodando");

  const b = chat({ antes: a.antes(), roteiro: () => turno("Terminei.") });
  b.m.patch = OUTRA; // o último turno gravou depois da última anotação
  b.conv.retomar();
  b.conv.retomar();
  const avisos = b.mensagens.filter((m) => m.trabalho === id);
  assert.equal(new Set(avisos.map((m) => m.id)).size, 1, "o mesmo aviso, com id fixo");
  assert.match(avisos[0].t, /O app fechou no meio deste trabalho: “grave o a, por favor”/);
  assert.deepEqual(avisos[0].acoes!.map((x) => x.acao), ["continuar"]);
  assert.deepEqual(b.conv.agir(id, "continuar"), { ok: true });
  await b.fim();
  const t = b.t();
  assert.equal(t.id, id);
  assert.equal(b.m.fotos, 0, "nenhuma foto nova");
  assert.equal(t.foto, foto);
  assert.equal(t.interrompido, undefined);
  assert.equal(t.contadores.cotas, 1);
  assert.ok(t.recibo!.itens.some((i) => /pasta pode ter mudado/.test(i.texto)));
  const chegou = JSON.stringify(b.m.pedidos[0].messages);
  assert.match(chegou, /O app fechou no meio/);
  assert.match(chegou, /write_file/, "o que já tinha sido feito está no histórico");
  // a instância velha ainda está presa no turno dela, e o processo do teste não sairia
  soltar(turno("Tarde demais."));
  await a.fim();
});

test("pergunta aberta sobrevive a reabrir: mesmo cartão, mesma foto, e a resposta continua o trabalho", async () => {
  const a = chat({ roteiro: () => turno(PERGUNTA) });
  await a.falar("faça o x");
  const cartao = a.cartoes()[0];
  const b = chat({ antes: a.antes(), roteiro: () => turno("Fiz com A.") });
  b.conv.retomar();
  assert.deepEqual(b.cartoes().map((m) => [m.id, m.t, m.ask]), [[cartao.id, cartao.t, cartao.ask]]);
  assert.equal(b.conv.abreExecucao(cartao.id, "question"), true);
  await b.escolher("A");
  assert.equal(b.t().id, a.t().id);
  assert.equal(b.t().estado, "concluido");
  assert.equal(b.t().contadores.turnos, 2);
  assert.equal(b.m.fotos, 0);
});

test("app fechado entre a pergunta e o fim da conferência: volta a pergunta, não o botão Continuar", async () => {
  const a = chat({ roteiro: () => turno(PERGUNTA) });
  a.host.diff = () => new Promise(() => {}); // a conferência depois da pergunta nunca termina
  a.conv.enviar("faça o x");
  await ate(() => a.cartoes().length, "cartão");
  assert.equal(a.t().estado, "rodando", "o trabalho já estava salvo com o cartão");
  const b = chat({ antes: a.antes(), roteiro: () => turno("Fiz.") });
  b.conv.retomar();
  assert.equal(b.t().estado, "esperando_resposta");
  assert.equal(b.mensagens.length, 1);
  await b.escolher("A");
  assert.equal(b.t().estado, "concluido");
});

test("cartão de limite sobrevive a reabrir; sem saldo a escolha não vale e o cartão continua aberto", async () => {
  const a = chat({ nivel: () => "baixo", roteiro: semFim });
  await a.falar("faça o x");
  const mes = conta(1);
  mes.registrar({ usd: 1, agente: "outro", modelo: "m" });
  const b = chat({ antes: a.antes(), mes, roteiro: () => turno("Fiz.") });
  b.conv.retomar();
  const { id } = b.cartoes("limite")[0].ask!;
  assert.equal(b.conv.abreExecucao(id, "limite"), true);
  assert.equal(b.conv.responder(id, ["Continuar"], ""), true);
  assert.match(b.mensagens.at(-1)!.t, /Não deu para fazer isso agora: O limite do mês acabou/);
  assert.deepEqual(b.fechados, []);
  assert.equal(b.t().estado, "esperando_resposta");
  assert.equal(b.conv.responder(id, ["Entregar como está"], ""), true);
  assert.deepEqual(b.fechados, [[id, "Entregar como está"]]);
  assert.equal(b.m.chamadas, 0);
});

test("sem repositório de trabalhos, tudo continua em memória", async () => {
  const c = chat({ semTrabalhos: true, nivel: () => "baixo", roteiro: (a, x, n) => (n <= 30 ? semFim(a, x, n) : turno("Terminei.")) });
  await c.falar("faça o x");
  assert.equal(c.trabalhos().length, 0);
  await c.escolher("Continuar");
  assert.match(c.mensagens.at(-1)!.t, /^Terminei\./);
  c.conv.retomar();
});

// ---------------------------------------------------------------- parar

test("Parar solta tudo: no meio da ferramenta, com um cartão de permissão aberto e com um trabalho esperando", async () => {
  const mes = conta(10);
  const c = chat({ mes, modo: "default", roteiro: (_a, _x, n) => (n === 1 ? turno(PERGUNTA) : turno([fauxToolCall("bash", { command: "npm run gerar" })])) });
  await c.falar("faça o x");
  const espera = c.t().id;
  // com a pergunta aberta, só a caixa de muitos itens faz do texto um pedido novo
  c.conv.enviar("faça o y", { ultracode: true });
  await ate(() => c.cartoes("permission").length, "cartão de permissão");
  c.conv.enviar("na fila");
  assert.ok(mes.uso().reservadoUsd > 0);
  assert.equal(c.conv.parar().discarded, 1);
  await c.fim();
  assert.equal(mes.uso().reservadoUsd, 0);
  assert.deepEqual(c.trabalhos().map((t) => t.estado), ["parado", "parado"]);
  assert.equal(c.repo.ler("p", espera)!.cartao, undefined);
  assert.equal(c.m.chamadas, 2);
  assert.match((c.conv.agir(espera, "entregar") as { motivo: string }).motivo, /não cabe/);
});

test("Parar no meio de um especialista encerra os dois, e o trabalho pode continuar depois", async () => {
  const c = chat({
    especialistas: [explorador()],
    roteiro: (a, ctx, n) => {
      if (a === "explorador") return new Promise<TurnResult>((_ok, falha) => setTimeout(() => (c.conv.parar(), falha(new Error("aborted"))), 5));
      return n === 1 ? turno([fauxToolCall("delegar", { agente: "explorador", tarefa: "ache os testes", pronto_quando: "lista" })]) : turno("Terminei.");
    },
  });
  await c.falar("@explorador, ache os testes");
  assert.equal(c.t().estado, "parado");
  assert.equal(c.conv.estado().agentes.filter((x) => x.estado === "working").length, 0);
  assert.deepEqual(c.conv.agir(c.t().id, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.t().estado, "concluido");
});

test("erro do provedor deixa o trabalho parado, com o motivo e o botão Continuar", async () => {
  const c = chat({ roteiro: (_a, _x, n) => (n === 1 ? turno([ler()]) : n === 2 ? turno("", { parada: "error", erro: "400 recusado" }) : turno("Terminei.")) });
  await c.falar("faça o x");
  const ultima = c.mensagens.at(-1)!;
  assert.match(ultima.t, /Não consegui terminar: 400 recusado/);
  assert.deepEqual([ultima.falha?.causa, ultima.falha?.bruto], ["400 recusado", "400 recusado"], "a tela mostra o cartão da falha");
  assert.deepEqual(ultima.acoes!.map((a) => a.acao), ["continuar"]);
  assert.match(JSON.stringify(c.registro.historico("p")), /list_dir/, "o turno que deu certo ficou no histórico");
  assert.deepEqual(c.conv.agir(ultima.trabalho!, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.t().estado, "concluido");
});

test("configuração que lança ao começar vira “Não comecei”, e a conversa continua usável", async () => {
  let quebrado = true;
  const c = chat({ mes: conta(10), roteiro: () => turno("Oi.") });
  const especialistas = c.host.especialistas;
  c.host.especialistas = () => {
    if (quebrado) throw new Error("pasta ilegível");
    return especialistas();
  };
  await c.falar("oi");
  assert.match(c.textos(), /Não comecei “oi”: pasta ilegível/);
  assert.equal(c.host.mes!.uso().reservadoUsd, 0);
  quebrado = false;
  await c.falar("oi");
  assert.equal(c.t().estado, "concluido");
});

test("banco que não salva não derruba o turno já pago", async () => {
  const c = chat({ roteiro: () => turno("Pronto.") });
  c.repo.salvar = () => {
    throw new Error("disco cheio");
  };
  const { error } = console;
  console.error = () => {};
  try {
    await c.falar("oi");
  } finally {
    console.error = error;
  }
  assert.match(c.textos(), /Pronto\./);
});

test("Parar logo depois de uma pergunta oferece Continuar, sem cartão pendente", async () => {
  const c = chat({ roteiro: () => turno(PERGUNTA), aoReceber: (m, conv) => void (m.ask && conv.parar()) });
  await c.falar("faça o x");
  assert.equal(c.t().estado, "parado");
  assert.equal(c.t().cartao, undefined);
  assert.deepEqual(c.mensagens.at(-1)!.acoes?.map((a) => a.acao), ["continuar"]);
});

// ---------------------------------------------------------------- nível, domínios e @

test("nível: “Só nesta mensagem” não muda o projeto, e trocar no meio vale só para o próximo trabalho", async () => {
  let projeto: Nivel = "medio";
  let c!: ReturnType<typeof chat>;
  c = chat({ nivel: () => projeto, roteiro: () => ((projeto = "medio"), turno("Oi.")) });
  await c.falar("um", { nivel: "baixo", soNesta: true });
  assert.deepEqual([c.t().nivel, c.t().soNesta], ["baixo", true]);
  assert.deepEqual([c.mensagens[0].nivel, c.mensagens[0].soNesta], ["baixo", true]);
  projeto = "baixo";
  await c.falar("dois");
  assert.equal(c.t().nivel, "baixo", "a troca no meio não mudou este");
  await c.falar("três");
  assert.equal(c.t().nivel, "medio");
});

test("domínios: só os que a pessoa escreveu, um conjunto só do começo ao fim, também depois de reabrir", async () => {
  const vistos: Set<string>[] = [];
  const espiar = (c: ReturnType<typeof chat>) => vistos.push((c.conv as unknown as { atual: { ctx: { dominios: Set<string> } } }).atual.ctx.dominios);
  const pergunta = [fauxToolCall("perguntar", { pergunta: "Sigo https://do-modelo.com?", opcoes: ["Sim, https://da-opcao.com", "Não"], recomendada: "Não" })];
  let a!: ReturnType<typeof chat>;
  a = chat({ roteiro: (_a, _x, n) => (espiar(a), n < 3 ? turno(pergunta) : turno("Pronto.")) });
  await a.falar("siga https://www.exemplo.com/a?b=1, veja www.outro.com.br. O README.md e nome@email.com não contam");
  assert.deepEqual([...vistos[0]], ["exemplo.com", "outro.com.br"]);
  assert.deepEqual(a.t().ctx.dominios, ["exemplo.com", "outro.com.br"]);
  a.conv.responder(a.cartoes()[0].ask!.id, ["Sim, https://da-opcao.com"], "use também http://escrito.org");
  await a.fim();
  assert.equal(vistos[1], vistos[0], "o mesmo conjunto");
  assert.deepEqual([...vistos[1]], ["exemplo.com", "outro.com.br", "escrito.org"], "nem a pergunta nem a opção liberam");
  let b!: ReturnType<typeof chat>;
  b = chat({ antes: a.antes(), roteiro: () => (espiar(b), turno("Pronto.")) });
  b.conv.retomar();
  await b.escolher("Não");
  assert.deepEqual([...vistos[2]], ["exemplo.com", "outro.com.br", "escrito.org"]);
});

test("@especialista: só no texto da pessoa e só com id que existe; e-mail, pacote e endereço não chamam ninguém", async () => {
  const ids = ["explorador", "produto", "revisor-codigo"];
  assert.deepEqual(citadosComArroba("@explorador veja, e depois @revisor-codigo. (@Produto)", ids), ["explorador", "revisor-codigo", "produto"]);
  for (const t of ["user@explorador.com", "@explorador/pacote", "https://x.com/@explorador", "@explorador.com", "@exploradores", "@explorador_2", "a @ninguem", "x@explorador"]) assert.deepEqual(citadosComArroba(t, ids), [], t);
  const c = chat({ especialistas: [explorador()], roteiro: (_a, _x, n) => (n === 1 ? turno([fauxToolCall("perguntar", { pergunta: "Chamo @explorador?", opcoes: ["@explorador", "não"], recomendada: "não" })]) : turno("Ok.")) });
  await c.falar("escreva para user@explorador.com");
  assert.deepEqual(c.t().ctx.chamadosComArroba, []);
  await c.escolher("@explorador");
  assert.deepEqual(c.t().ctx.chamadosComArroba, []);
  await c.falar("@explorador ache");
  assert.deepEqual(c.t().ctx.chamadosComArroba, [["explorador", 0]]);
});

// ---------------------------------------------------------------- registro, tela e vez de gravar

test("registro e custo levam os tokens de verdade, com cache e fonte; o recibo soma as execuções", async () => {
  const c = chat({ roteiro: (_a, _x, n) => (n === 1 ? turno([ler()]) : turno("Oi.")) });
  await c.falar("oi");
  const [no] = c.registro.nos("p");
  assert.deepEqual([no.input, no.output, no.cacheRead, no.cacheWrite, no.turnos], [20, 10, 200, 40, 2]);
  assert.deepEqual([c.custos[0].cacheRead, c.custos[0].cacheWrite, c.custos[0].fonte], [100, 20, "provider"]);
  assert.deepEqual(c.t().recibo!.agentes.map((a) => [a.nome, a.turnos]), [["Chefe", 2]]);
});

test("narração: sem texto, usa a primeira frase do raciocínio, que nunca entra no histórico como texto", async () => {
  const c = chat({ roteiro: (_a, _x, n) => (n === 1 ? turno([fauxThinking("**Lendo a pasta**\n\nVejo primeiro o que já existe. Depois decido."), ler()]) : turno("Oi.")) });
  await c.falar("oi");
  assert.deepEqual(c.eventos.filter((e) => e.type === "narration").map((e) => e.text), ["Vejo primeiro o que já existe."]);
  const h = c.registro.historico("p");
  assert.ok(!h.some((m) => typeof m.content !== "string" && m.content.some((p) => p.type === "text" && /Vejo primeiro/.test(p.text))));
  assert.ok(h.some((m) => m.role === "assistant" && m.content.some((p) => p.type === "thinking")), "o raciocínio volta como raciocínio");
  assert.equal(fraseDeAndamento(fauxAssistantMessage([fauxThinking("a".repeat(500)), ler()])).length, 200);
  assert.equal(fraseDeAndamento(fauxAssistantMessage([{ ...fauxThinking("segredo"), redacted: true }, ler()])), "");
  assert.equal(fraseDeAndamento(fauxAssistantMessage([fauxThinking("Penso."), fauxText("Digo."), ler()])), "Digo.");
});

test("vez de gravar: com alguém na área, a ferramenta do Chefe é recusada com o nome dele; livre, a área é solta no fim", async () => {
  const c = chat({
    roteiro: (_a, _x, n) =>
      n === 1
        ? turno([fauxToolCall("write_file", { path: "src/a.txt", content: "1" }), fauxToolCall("bash", { command: "node -e 0" }), fauxToolCall("bash", { command: "ls" }), fauxToolCall("write_file", { path: "b.txt", content: "2" })])
        : turno("Oi."),
  });
  const pedidos: (string | undefined)[] = [];
  let soltas = 0;
  (c.conv as unknown as { delegacao: { vezDoChefe: unknown } }).delegacao.vezDoChefe = (p?: string) => {
    pedidos.push(p);
    return p === "b.txt" ? { ok: true, soltar: () => soltas++ } : { ok: false, quem: "Implementador", areas: ["src/**"] };
  };
  await c.falar("grave");
  const saidas = c.m.pedidos[1].messages.filter((m) => m.role === "toolResult").map((m) => (m.content[0] as { text: string }).text);
  assert.match(saidas[0], /^erro: Implementador está gravando em src\/\*\*; espere a entrega dele/);
  assert.match(saidas[1], /^erro: Implementador está gravando/);
  assert.doesNotMatch(saidas[2], /Implementador/, "ler não precisa da vez");
  assert.match(saidas[3], /^ok/);
  assert.deepEqual(pedidos, ["src/a.txt", undefined, "b.txt"]);
  assert.equal(soltas, 1);
});

test("a tela recebe o trabalho: etapa, gasto e estado no evento, em estado() e na equipe", async () => {
  let c!: ReturnType<typeof chat>;
  c = chat({ roteiro: (_a, _x, n) => (assert.equal(c.conv.estado().trabalho!.estado, "rodando"), n === 1 ? turno([ler()]) : turno("Feito.")), testes: ["exit 0"] });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  const evs = c.eventos.filter((e) => e.type === "trabalho");
  assert.deepEqual([...new Set(evs.map((e) => e.etapa))], ["fazer", "conferir", "entregar"]);
  assert.equal(evs.at(-1)!.estado, "concluido");
  assert.ok((evs.at(-1)!.custoUsd as number) > 0);
  const equipe = c.eventos.filter((e) => e.type === "equipe");
  assert.ok(equipe[0].trabalho);
  assert.equal(equipe.at(-1)!.trabalho, undefined, "acabou: nada em curso");
  assert.equal(c.conv.estado().trabalho, undefined);
});

// ---------------------------------------------------------------- roteiros do demo

test("demo: as marcas da onda 2 chegam ao limite, ao conserto e à permissão sem modelo", async () => {
  const demo = (o: Partial<Opcoes>) => chat({ roteiro: (_a, ctx) => turno(roteiroPrincipal(ctx) as FauxContentBlock[] | string), ...o });
  const semParar = demo({ nivel: () => "baixo" });
  await semParar.falar("[demo:sem-fim] leia");
  assert.equal(semParar.t().limite, "turnos");
  const lidos = semParar.m.pedidos.at(-1)!.messages.flatMap((m) => (m.role === "assistant" ? m.content.flatMap((p) => (p.type === "toolCall" ? [String(p.arguments.path)] : [])) : []));
  assert.equal(new Set(lidos).size, 29, "um argumento diferente por turno");

  const teste = ["node --test test/demo-soma.test.mjs"];
  const quebrado = demo({ testes: teste, nivel: () => "baixo" });
  quebrado.m.patch = MUDANCA;
  await quebrado.falar("[demo:quebra] faça a soma");
  assert.equal(quebrado.t().limite, "correcoes");

  const consertado = demo({ testes: teste });
  consertado.m.patch = MUDANCA;
  await consertado.falar("[demo:quebra-uma] faça a soma");
  assert.deepEqual([consertado.t().estado, consertado.t().contadores.correcoes], ["concluido", 1]);

  const bash = demo({});
  await bash.falar("[demo:grava-bash] crie a nota");
  assert.match(bash.textos(), /Feito: gravei `demo\/crie-a-nota\.md` pelo terminal/);
  assert.equal(bash.t().ctx.escreveu, true);

  const rede = demo({ aoReceber: (m, conv) => void (m.ask?.kind === "permission" && setImmediate(() => conv.responder(m.ask!.id, ["Negar"], ""))) });
  await rede.falar("[demo:rede] instale");
  assert.equal(rede.cartoes("permission").length, 1, "rede pergunta até no modo autônomo");
  assert.match(rede.textos(), /não foi liberado/);

  const plano = demo({});
  await plano.falar("[demo:segundo-plano] suba o servidor");
  try {
    assert.match(plano.textos(), /o processo ficou rodando|não dá para deixar um processo rodando/);
  } finally {
    await plano.conv.fechar();
  }
});

// ---------------------------------------------------------------- revisão da T2.1

for (const foto of [true, false]) test(`${foto ? "com" : "sem"} a foto, o que foi gravado depois da última conferência é conferido de novo ao bater no limite`, async () => {
  const testes = ["exit 1"];
  let c!: ReturnType<typeof chat>;
  c = chat({
    testes,
    roteiro: (_a, _x, n) => {
      if (n === 3) {
        testes[0] = "exit 0";
        c.m.patch = OUTRA;
        c.m.agora += 21 * 60_000;
      }
      return turno(n === 2 ? "Feito." : [fauxToolCall("write_file", { path: "a.txt", content: String(n) })]);
    },
  });
  c.m.patch = MUDANCA;
  if (!foto) c.host.snapshot = async () => undefined;
  await c.falar("faça o x");
  assert.equal(c.t().limite, "tempo");
  assert.deepEqual(c.t().recibo!.itens.filter((i) => /testes do projeto/.test(i.texto)).map((i) => i.situacao), ["conferido por comando"], "vale o resultado de depois do conserto");
});

test("sem foto nenhuma, continuar depois de uma pergunta não diz que a pasta mudou", async () => {
  const c = chat({ roteiro: (_a, _x, n) => turno(n === 1 ? [fauxToolCall("write_file", { path: "a.txt", content: "1" })] : n === 2 ? PERGUNTA : "Fiz.") });
  c.host.snapshot = async () => undefined;
  await c.falar("faça o x");
  await c.escolher("A");
  assert.ok(c.t().recibo!.itens.some((i) => /Não deu para ver tudo o que mudou/.test(i.texto)));
  assert.ok(!c.t().recibo!.itens.some((i) => /antes da pausa/.test(i.texto)));
});

test("Parar com outro trabalho esperando, ou na fila: cada um fica com o botão Continuar no chat", async () => {
  let soltar!: () => void;
  const presa = new Promise<void>((ok) => (soltar = ok));
  const c = chat({ nivel: () => "baixo", roteiro: async (a, x, n) => (n === 1 ? turno(PERGUNTA) : n <= 31 ? semFim(a, x, n) : n === 32 ? (await presa, turno("Outra.")) : turno("Fiz.")) });
  await c.falar("primeiro");
  const espera = c.t().id;
  c.conv.enviar("segundo", { ultracode: true });
  await c.fim();
  const naFila = c.trabalhos().find((t) => t.id !== espera)!.id;
  c.conv.enviar("terceiro");
  await ate(() => c.m.chamadas === 32, "terceiro rodando");
  assert.deepEqual(c.conv.agir(naFila, "continuar"), { ok: true });
  c.conv.parar();
  soltar();
  await c.fim();
  for (const id of [espera, naFila]) {
    assert.equal(c.repo.ler("p", id)!.estado, "parado");
    const m = c.mensagens.filter((x) => x.trabalho === id).at(-1)!;
    assert.deepEqual(m.acoes?.map((a) => a.acao), ["continuar"], id === espera ? "o que esperava" : "o da fila");
  }
  assert.deepEqual(c.conv.agir(espera, "continuar"), { ok: true });
  await c.fim();
  assert.equal(c.repo.ler("p", espera)!.estado, "concluido");
});

test("parar um trabalho cuja resposta está na fila tira a resposta da fila, também na tela", async () => {
  let soltar!: () => void;
  const presa = new Promise<void>((ok) => (soltar = ok));
  const c = chat({ roteiro: async (_a, _x, n) => (n === 1 ? turno(PERGUNTA) : (await presa, turno("Outra."))) });
  await c.falar("primeiro");
  const { id } = c.t();
  c.conv.enviar("segundo", { ultracode: true });
  await ate(() => c.m.chamadas === 2, "segundo rodando");
  c.conv.responder(c.cartoes()[0].ask!.id, ["B"], "");
  assert.equal(c.mensagens.at(-1)!.queued, true);
  assert.deepEqual(c.conv.agir(id, "parar"), { ok: true });
  soltar();
  await c.fim();
  assert.equal(c.m.chamadas, 2, "a resposta não rodou");
  assert.equal(c.mensagens.filter((x) => x.from === "me").at(-1)!.discarded, true);
});

test("pedido longo: a resposta dada sem saldo chega ao Chefe quando o trabalho continua", async () => {
  let limite = 1;
  const mes = new LimiteMensal(":memory:", { limite: () => limite, simulado: () => false });
  const c = chat({ mes, roteiro: (_a, _x, n) => (n === 1 ? turno(PERGUNTA) : turno("Certo.")) });
  await c.falar(`faça o x ${"com muitos detalhes ".repeat(400)}`);
  mes.registrar({ usd: 2, agente: "outro", modelo: "m" });
  await c.escolher("B");
  limite = 10;
  assert.deepEqual(c.conv.agir(c.t().id, "continuar"), { ok: true });
  await c.fim();
  const chegou = JSON.stringify(c.m.pedidos[1].messages.at(-1));
  assert.match(chegou, /faça o x com muitos/);
  assert.match(chegou, /A ou B\?”: B/);
});

test("app fechado duas vezes no mesmo trabalho: o segundo aviso é outro, no fim da conversa", async () => {
  const presas: ((t: TurnResult) => void)[] = [];
  const prende = () => new Promise<TurnResult>((ok) => presas.push(ok));
  const a = chat({ roteiro: prende });
  a.conv.enviar("faça o x");
  await ate(() => a.m.chamadas === 1, "a rodando");
  const b = chat({ antes: a.antes(), roteiro: prende });
  b.conv.retomar();
  const { id } = b.t();
  assert.deepEqual(b.conv.agir(id, "continuar"), { ok: true });
  await ate(() => b.m.chamadas === 1, "b rodando");
  const d = chat({ antes: a.antes(), roteiro: () => turno("Fiz.") });
  d.conv.retomar();
  assert.notEqual(d.mensagens[0].id, b.mensagens[0].id, "com o id de antes, ele tomaria o lugar do primeiro, lá em cima");
  for (const s of presas) s(turno("Tarde demais."));
  await a.fim();
  await b.fim();
});

test("erro do provedor depois de uma devolução: a resposta já paga e a falha ficam no histórico", async () => {
  const c = chat({ testes: ["exit 1"], roteiro: (_a, _x, n) => (n === 1 ? turno("Mudei o x.") : turno("", { parada: "error", erro: "400 pedido inválido" })) });
  c.m.patch = MUDANCA;
  await c.falar("mude o x");
  assert.equal(c.t().estado, "parado");
  const h = JSON.stringify(c.registro.historico("p"));
  assert.match(h, /Mudei o x\./);
  assert.match(h, /\[Armes, testes\]/);
});

test("app fechado no meio, com a pasta diferente: o teste que falha não sai como “já falhava antes”", async () => {
  let soltar!: (t: TurnResult) => void;
  const a = chat({ roteiro: (_a, _x, n) => (n === 1 ? turno([ler()]) : new Promise<TurnResult>((ok) => (soltar = ok))) });
  a.conv.enviar("faça o x");
  await ate(() => a.m.chamadas === 2 && a.t().contadores.turnos === 1, "segundo turno preso");
  const b = chat({ antes: a.antes(), testes: ["exit 1"], roteiro: (_a, _x, n) => turno(n === 1 ? [fauxToolCall("write_file", { path: "a.txt", content: "1" })] : "Feito.") });
  b.host.compararTestes = true;
  b.m.patch = MUDANCA; // pode ter sido o próprio trabalho, no turno que se perdeu
  b.conv.retomar();
  assert.deepEqual(b.conv.agir(b.t().id, "continuar"), { ok: true });
  await b.fim();
  assert.ok(!situacoes(b.t()).includes("já falhava antes"));
  assert.match(b.t().recibo!.itens.find((i) => i.situacao === "não concluído")!.detalhe!, /Não sei se já falhava antes/);
  soltar(turno("Tarde demais."));
  await a.fim();
});
