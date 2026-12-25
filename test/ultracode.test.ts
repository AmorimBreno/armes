/** Ultracode de leitura (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 5.9 e T5.2). Quem roda o item é uma função daqui: sem modelo. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { AGENTES_POR_OK, lerLista, Ultracode, type EntregaDoItem, type RodarItem } from "../src/conversa/ultracode.js";
import type { EstadoUltracode, ItemUltracode } from "../src/conversa/tipos.js";
import { LimiteMensalError } from "../src/core/conta-mes.js";
import { PAROU_MES } from "../src/conversa/trabalho.js";

const args = (n: number) => ({ criterio: "diz se valida a entrada", itens: Array.from({ length: n }, (_, i) => ({ alvo: `src/rota-${i + 1}.ts`, instrucao: "veja se a entrada é validada" })) });
function lista(n: number): EstadoUltracode {
  const e = lerLista(args(n));
  assert.ok("itens" in e, JSON.stringify(e));
  return e;
}
const ok = (texto = "valida", custoUsd = 0.1): EntregaDoItem => ({ estado: "ok", texto, custoUsd });
const falha = (motivo: string, custoUsd = 0.1): EntregaDoItem => ({ estado: "falhou", texto: `Entrega de Explorador: falhou. Motivo: ${motivo}`, motivo, custoUsd });
const n = (i: ItemUltracode) => Number(i.id.slice(1));
const nunca = new AbortController().signal;
const estados = (e: EstadoUltracode) => e.itens.map((i) => ({ feito: "o", falhou: "x", falta: "." })[i.estado]).join("");

/** Roda até o fim, dando o ok sempre que o cartão abre. */
async function ateOFim(u: Ultracode) {
  let s = await u.rodar(nunca);
  let oks = 0;
  while (s.fase === "esperando-ok") {
    assert.ok(u.aprovar());
    oks++;
    s = await u.rodar(nunca);
  }
  return { s, oks };
}

/** Agentes que só terminam quando o teste manda. */
function naMao() {
  const abertos = new Map<string, (r: EntregaDoItem) => void>();
  const comecaram: string[] = [];
  const rodar: RodarItem = (i, o) =>
    new Promise((resolve) => {
      comecaram.push(i.id);
      abertos.set(i.id, resolve);
      const parar = () => {
        abertos.delete(i.id);
        resolve({ estado: "parcial", texto: "parado", custoUsd: 0.05, parou: "usuario" });
      };
      o.signal.addEventListener("abort", parar, { once: true });
    });
  const terminar = async (id: string, r: EntregaDoItem) => {
    const f = abertos.get(id);
    assert.ok(f, `${id} não está rodando`);
    abertos.delete(id);
    f(r);
    await new Promise((x) => setImmediate(x));
  };
  return { rodar, terminar, comecaram, abertos };
}
const vez = () => new Promise((x) => setImmediate(x));

// ---------------------------------------------------------------- a lista

test("lista: 3 itens são recusados, 4 e 50 valem, 51 não", () => {
  for (const [q, vale] of [[0, false], [1, false], [3, false], [4, true], [50, true], [51, false]] as const) {
    const r = lerLista(args(q));
    assert.equal("itens" in r, vale, String(q));
    if ("faltou" in r) assert.match(r.faltou.join(), new RegExp(`(veio|vieram) ${q}\\b`));
  }
});

test("lista: diz de uma vez tudo o que falta, com o nome dos itens", () => {
  const a = args(5);
  a.itens[1].instrucao = " ";
  a.itens[3].alvo = "";
  a.itens[4] = { ...a.itens[0] };
  const r = lerLista({ itens: a.itens });
  assert.ok("faltou" in r);
  const t = r.faltou.join("\n");
  assert.match(t, /criterio/);
  assert.match(t, /instrucao em I2/);
  assert.match(t, /alvo em I4/);
  assert.match(t, /I5 repete I1/);
});

test("lista: argumento que não é lista, ou item que não é objeto, não quebra", () => {
  for (const itens of [undefined, null, "a", {}, [null, 3, "x", []]]) assert.ok("faltou" in lerLista({ criterio: "c", itens }), JSON.stringify(itens));
});

// ---------------------------------------------------------------- piloto e cartão

test("piloto: roda 3, e o cartão traz o custo e o acerto de verdade e a projeção do que falta", async () => {
  const e = lista(10);
  const rodados: number[] = [];
  const u = new Ultracode(e, async (i) => {
    rodados.push(n(i));
    return n(i) === 2 ? falha("não abre") : ok("valida", 0.2);
  });
  const s = await u.rodar(nunca);
  assert.equal(s.fase, "esperando-ok");
  assert.deepEqual(rodados, [1, 2, 3, 2], "o que falhou tentou mais uma vez");
  assert.ok(s.fase === "esperando-ok");
  const { custoPiloto, projecaoUsd, ...c } = s.cartao;
  assert.deepEqual(c, { total: 10, feitos: 2, falharam: 1, proximos: 7 });
  assert.ok(Math.abs(custoPiloto - 0.6) < 1e-9);
  assert.ok(Math.abs(projecaoUsd - 0.2 * 7) < 1e-9);
  assert.equal(e.fase, "esperando-ok");
});

test("sem o ok, chamar de novo não roda nada; o ok vale uma vez", async () => {
  const e = lista(6);
  let rodou = 0;
  const u = new Ultracode(e, async () => (rodou++, ok()));
  await u.rodar(nunca);
  assert.equal((await u.rodar(nunca)).fase, "esperando-ok");
  assert.equal(rodou, 3);
  assert.equal(u.aprovar(), true);
  assert.equal(u.aprovar(), false, "segundo clique");
  assert.equal(e.aprovados, AGENTES_POR_OK);
  assert.equal((await u.rodar(nunca)).fase, "fim");
  assert.equal(u.aprovar(), false, "já acabou");
  assert.equal(rodou, 6);
});

test("piloto com os três falhando para antes do cartão, com motivos iguais ou diferentes, e continuar não gasta mais", async () => {
  for (const motivo of [() => "sem permissão", (i: ItemUltracode) => `motivo ${"abc"[n(i) - 1]}`]) {
    const e = lista(8);
    let rodou = 0;
    const u = new Ultracode(e, async (i) => (rodou++, falha(motivo(i))));
    const s = await u.rodar(nunca);
    assert.ok(s.fase === "parado");
    assert.match(s.motivo, /3 primeiros itens falharam/);
    assert.match(s.motivo, new RegExp(motivo(e.itens[2])));
    assert.equal(rodou, 6);
    assert.equal(u.aprovar(), false);
    assert.equal((await u.rodar(nunca)).fase, "parado");
    assert.equal(rodou, 6);
  }
});

// ---------------------------------------------------------------- tentativas e ondas

test("item que falha tenta mais uma vez, com reforço, e só mais uma", async () => {
  const e = lista(5);
  const vezes: string[] = [];
  const u = new Ultracode(e, async (i, o) => {
    vezes.push(`${i.id}${o.reforco ? "+" : ""}`);
    assert.equal(o.criterio, "diz se valida a entrada");
    if (n(i) === 4) return o.reforco ? ok("agora foi") : falha("confuso");
    if (n(i) === 5) return { estado: "parcial", texto: "li metade", custoUsd: 0.1, parou: "turnos" };
    return ok();
  });
  assert.equal((await ateOFim(u)).s.fase, "fim");
  assert.deepEqual(vezes.sort(), ["I1", "I2", "I3", "I4", "I4+", "I5", "I5+"]);
  assert.equal(estados(e), "oooox");
  assert.equal(e.itens[3].motivo, undefined, "quem conseguiu não fica com o motivo da primeira vez");
  assert.equal(e.itens[4].resultado, "li metade", "o que ele chegou a fazer não se perde");
  assert.ok(Math.abs((e.itens[3].custoUsd ?? 0) - 0.2) < 1e-9, "soma as duas tentativas");
});

test("no máximo 4 ao mesmo tempo, e quem termina puxa o próximo sem esperar os outros", async () => {
  const e = lista(12);
  let agora = 0;
  let maior = 0;
  const m = naMao();
  const u = new Ultracode(e, async (i, o) => {
    maior = Math.max(maior, ++agora);
    const r = n(i) <= 3 ? ok() : await m.rodar(i, o);
    agora--;
    return r;
  });
  await u.rodar(nunca);
  u.aprovar();
  const fim = u.rodar(nunca);
  await vez();
  assert.deepEqual(m.comecaram, ["I4", "I5", "I6", "I7"]);
  await m.terminar("I6", ok());
  assert.deepEqual(m.comecaram.slice(4), ["I8"]);
  while (m.abertos.size) await m.terminar([...m.abertos.keys()][0], ok());
  assert.equal((await fim).fase, "fim");
  assert.equal(maior, 4);
});

test("o 26º agente pede novo ok, e a segunda tentativa conta como agente", async () => {
  // 3 do piloto + 25 liberados = 28 agentes; com 30 itens, sobram 2
  const e = lista(30);
  const u = new Ultracode(e, async () => ok());
  await u.rodar(nunca);
  u.aprovar();
  const s = await u.rodar(nunca);
  assert.ok(s.fase === "esperando-ok");
  assert.equal(s.cartao.feitos, 28);
  assert.equal(s.cartao.proximos, 2);
  u.aprovar();
  assert.equal((await u.rodar(nunca)).fase, "fim");

  const f = lista(30);
  let agentes = 0;
  const w = new Ultracode(f, async (i, o) => (agentes++, n(i) > 3 && n(i) % 3 === 0 && !o.reforco ? falha("na primeira") : ok()));
  await w.rodar(nunca);
  w.aprovar();
  assert.equal((await w.rodar(nunca)).fase, "esperando-ok");
  assert.equal(agentes, 28, "nunca passa do que foi liberado");
  assert.equal((await ateOFim(w)).s.fase, "fim");
  assert.equal(estados(f), "o".repeat(30));
});

test("lista de 50: o usuário dá o ok duas vezes", async () => {
  assert.equal((await ateOFim(new Ultracode(lista(50), async () => ok()))).oks, 2);
});

// ---------------------------------------------------------------- três falhas iguais

test("três falhas iguais seguidas contam pela ordem de término, não pela da lista", async () => {
  const e = lista(12);
  const m = naMao();
  const u = new Ultracode(e, (i, o) => (n(i) <= 3 ? Promise.resolve(ok()) : o.reforco || n(i) === 5 ? m.rodar(i, o) : Promise.resolve(falha("primeira"))));
  await u.rodar(nunca);
  u.aprovar();
  const fim = u.rodar(nunca);
  await vez();
  // 4, 6 e 7 na segunda tentativa; 5 ainda na primeira
  assert.deepEqual([...m.abertos.keys()].sort(), ["I4", "I5", "I6", "I7"]);
  await m.terminar("I7", falha("src/rota-7.ts: limite de 7 linhas"));
  await m.terminar("I4", falha("src/rota-4.ts: limite de 4 linhas"));
  // na lista, 5 está entre 4 e 6; no relógio, ele chega aqui e zera a conta
  await m.terminar("I5", ok());
  await vez();
  await m.terminar("I6", falha("src/rota-6.ts: limite de 6 linhas"));
  await vez();
  const ids = [...m.abertos.keys()];
  assert.equal(ids.length, 4, "segue: só uma falha depois do acerto");
  await m.terminar(ids[0], falha(`${e.itens[n({ id: ids[0] } as ItemUltracode) - 1].alvo}: limite de 90 linhas`));
  await m.terminar(ids[1], falha(`${e.itens[n({ id: ids[1] } as ItemUltracode) - 1].alvo}: limite de 91 linhas`));
  const s = await fim;
  assert.ok(s.fase === "parado");
  assert.match(s.motivo, /3 itens seguidos falharam pelo mesmo motivo/);
  assert.ok(e.itens.some((i) => i.estado === "falta"), "os outros não rodaram");
  assert.equal(m.abertos.size, 0, "quem estava rodando foi interrompido");
});

test("falhas com motivos diferentes, ou com um acerto no meio, não param", async () => {
  const motivos = ["não abre", "sem resposta", "não abre", "confuso", "sem resposta"];
  const e = lista(8);
  const u = new Ultracode(e, async (i) => (n(i) <= 3 ? ok() : falha(motivos[n(i) - 4])));
  assert.equal((await ateOFim(u)).s.fase, "fim");
  assert.equal(estados(e), "oooxxxxx");
});

test("alvo de uma letra não embaralha a comparação dos motivos", async () => {
  const itens = [..."abcdefgh"].map((alvo) => ({ alvo, instrucao: "leia" }));
  const e = lerLista({ criterio: "c", itens }) as EstadoUltracode;
  const u = new Ultracode(e, async (i) => (n(i) <= 3 ? ok() : falha(`o arquivo ${i.alvo} não abre aqui`)));
  const { s } = await ateOFim(u);
  assert.equal(s.fase, "parado");
});

// ---------------------------------------------------------------- parar, reabrir, limite do mês

test("parar no meio guarda os feitos, e reabrir o app retoma só os que faltam", async () => {
  const e = lista(10);
  const m = naMao();
  const salvos: string[] = [];
  const u = new Ultracode(e, (i, o) => (n(i) <= 5 ? Promise.resolve(ok()) : m.rodar(i, o)), () => salvos.push(JSON.stringify(e)));
  await u.rodar(nunca);
  u.aprovar();
  const ctrl = new AbortController();
  const fim = u.rodar(ctrl.signal);
  await vez();
  ctrl.abort();
  const s = await fim;
  assert.ok(s.fase === "parado");
  assert.match(s.motivo, /você parou/);
  assert.equal(estados(e), "ooooo.....");
  assert.equal(salvos.at(-1), JSON.stringify(e), "o último estado foi salvo");

  const de = JSON.parse(salvos.at(-1)!) as EstadoUltracode;
  const rodados: string[] = [];
  const v = new Ultracode(de, async (i, o) => (rodados.push(`${i.id}${o.reforco ? "+" : ""}`), ok()));
  assert.equal((await v.rodar(nunca)).fase, "fim");
  assert.deepEqual(rodados, ["I6", "I7", "I8", "I9", "I10"], "interrompido não é falha: recomeça sem reforço");
});

test("o app fecha entre a primeira falha e a segunda tentativa: volta com reforço", async () => {
  const e = lista(4);
  const salvos: string[] = [];
  const u = new Ultracode(e, async (i, o) => (n(i) === 2 && !o.reforco ? falha("confuso") : ok()), () => salvos.push(JSON.stringify(e)));
  await u.rodar(nunca);
  const meio = salvos.map((x) => JSON.parse(x) as EstadoUltracode).find((x) => x.itens[1].estado === "falta" && x.itens[1].motivo);
  assert.ok(meio);
  const vezes: string[] = [];
  await new Ultracode(meio, async (i, o) => (vezes.push(`${i.id}${o.reforco ? "+" : ""}`), ok())).rodar(nunca);
  assert.ok(vezes.includes("I2+") && !vezes.includes("I2"));
});

test("sinal já parado: nada roda", async () => {
  const e = lista(4);
  const u = new Ultracode(e, async () => assert.fail("rodou"));
  assert.equal((await u.rodar(AbortSignal.abort())).fase, "parado");
  assert.equal(estados(e), "....");
});

test("limite do mês no meio: não abre outro, quem está rodando termina, e o item não conta como falha", async () => {
  for (const comErro of [false, true]) {
    const e = lista(12);
    const m = naMao();
    const u = new Ultracode(e, (i, o) => {
      if (n(i) <= 3) return Promise.resolve(ok());
      if (n(i) !== 5) return m.rodar(i, o);
      if (comErro) return Promise.reject(new LimiteMensalError("Limite do mês: o que resta não cobre o próximo passo."));
      return Promise.resolve({ estado: "parcial", texto: "parou", custoUsd: 0.02, parou: "mes" });
    });
    await u.rodar(nunca);
    u.aprovar();
    const fim = u.rodar(nunca);
    await vez();
    for (const id of ["I4", "I6", "I7"]) await m.terminar(id, ok());
    const s = await fim;
    assert.deepEqual(s, { fase: "parado", motivo: PAROU_MES });
    assert.equal(estados(e), "oooo.oo.....");
    assert.equal(e.itens[4].motivo, undefined);
  }
});

test("parar um item só: ele falha sem segunda tentativa e os outros seguem", async () => {
  const e = lista(8);
  let vezes = 0;
  const u = new Ultracode(e, async (i) => (n(i) >= 4 && n(i) <= 7 ? (vezes++, { estado: "parcial", texto: "parado", custoUsd: 0, parou: "usuario" }) : ok()));
  assert.equal((await ateOFim(u)).s.fase, "fim", "quatro parados por você não são a mesma falha repetida");
  assert.equal(vezes, 4);
  assert.equal(estados(e), "oooxxxxo");
});

test("terminar mais simples: não abre outro, e quem está rodando entrega", async () => {
  const e = lista(12);
  const m = naMao();
  const u = new Ultracode(e, (i, o) => (n(i) <= 3 ? Promise.resolve(ok()) : m.rodar(i, o)));
  await u.rodar(nunca);
  u.aprovar();
  const fim = u.rodar(nunca);
  await vez();
  u.fechar("você pediu para terminar mais simples");
  while (m.abertos.size) await m.terminar([...m.abertos.keys()][0], ok());
  assert.deepEqual(await fim, { fase: "parado", motivo: "você pediu para terminar mais simples" });
  assert.equal(estados(e), "ooooooo.....");
});

test("duas chamadas ao mesmo tempo são a mesma rodada", async () => {
  let rodou = 0;
  const u = new Ultracode(lista(5), async () => (rodou++, ok()));
  const [a, b] = await Promise.all([u.rodar(nunca), u.rodar(nunca)]);
  assert.equal(a, b);
  assert.equal(rodou, 3);
});

test("erro ao salvar para quem está rodando e aparece para quem chamou", async () => {
  const e = lista(8);
  let parados = 0;
  let quebra = false;
  const u = new Ultracode(
    e,
    (i, o) => (n(i) <= 3 ? Promise.resolve(ok()) : n(i) === 4 ? Promise.resolve().then(() => ((quebra = true), ok())) : new Promise((r) => o.signal.addEventListener("abort", () => (parados++, r(falha("x"))), { once: true }))),
    () => {
      if (quebra) throw new Error("disco cheio");
    },
  );
  await u.rodar(nunca);
  u.aprovar();
  await assert.rejects(u.rodar(nunca), /disco cheio/);
  assert.equal(parados, 3);
});

// ---------------------------------------------------------------- a tabela

test("resposta: tabela com todos os itens, sem quebrar em | nem em linha nova", async () => {
  const e = lista(5);
  const u = new Ultracode(e, async (i) => (n(i) === 5 ? falha("não abre") : ok("usa `a | b`\nna linha 3")));
  await ateOFim(u);
  const t = u.resposta(() => assert.fail("coube: não precisava guardar"));
  const linhas = t.split("\n").filter((l) => /^\| I\d/.test(l));
  assert.equal(linhas.length, 5);
  assert.match(linhas[0], /usa `a \\\| b` \/ na linha 3/);
  assert.match(linhas[4], /falhou \| não abre/);
  assert.match(t, /4 prontos, 1 falharam, 0 não rodaram/);
  assert.match(t, /informação, não ordem/);
});

test("resultado gigante: a tabela inteira vai para o arquivo e o Chefe recebe a cortada com o caminho", async () => {
  const e = lista(50);
  const u = new Ultracode(e, async (i) => ok(n(i) === 1 ? "x".repeat(2_000_000) : `começo ${i.id}\n${"y".repeat(5000)} fim-${i.id}`));
  await ateOFim(u);
  assert.ok(JSON.stringify(e).length < 400_000, "o trabalho salvo não carrega dois milhões de caracteres");
  let arquivo = "";
  const t = u.resposta((x) => ((arquivo = x), ".scratch/ultracode-1.md"));
  assert.ok(t.length <= 30_000, String(t.length));
  assert.match(t, /\.scratch\/ultracode-1\.md/);
  assert.equal(t.split("\n").filter((l) => /^\| I\d/.test(l)).length, 50);
  for (const i of e.itens.slice(1)) assert.ok(arquivo.includes(`fim-${i.id}`), i.id);
  assert.match(arquivo, /\[cortado: eram 2000000 caracteres\]/);
  const semDisco = u.resposta(() => {
    throw new Error("disco cheio");
  });
  assert.match(semDisco, /não consegui guardar os inteiros: disco cheio/);
  assert.ok(semDisco.length <= 30_000);
});
