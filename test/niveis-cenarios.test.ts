/**
 * Cenários de ponta a ponta dos cinco níveis (T7.1 de docs/PLANO-IMPLEMENTACAO-NIVEIS.md), só pela porta do app: o servidor de
 * verdade em modo demo, as rotas que a tela usa e a pasta do projeto no disco. O que cada peça faz por dentro está em
 * `niveis-*.test.ts`; aqui se confere o que chega ao usuário, do pedido ao recibo, também com o app fechado no meio.
 */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import type { AcaoTrabalho, EstadoTrabalho, Nivel, Recibo } from "../src/conversa/tipos.js";
import { LlmAbortError } from "../src/core/llm.js";
import type { ProjectMessage } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";

const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-cenarios-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const d of pastas) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

/** Sem a espera do streaming simulado. `lento`: devagar o bastante para fechar o app no meio de um turno de `[demo:lento]`. */
const ritmo = (lento = false) => void (process.env.ARMES_DEMO_RITMO = lento ? "400" : "0");
ritmo();
after(() => void delete process.env.ARMES_DEMO_RITMO);

async function ate<T>(f: () => Promise<T | undefined | null | false> | T | undefined | null | false, oque: string, ms = 60_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise((ok) => setTimeout(ok, 20))) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

/** O app aberto. `raiz` repetida = o mesmo app, reaberto. `fechar` é o que o app faz ao sair: ninguém para nada antes. */
async function app(t: TestContext, raiz = pasta()) {
  const dbPath = join(raiz, "armes.db");
  const srv = await startServer({ port: 0, mode: "demo", dbPath, project: join(raiz, "projeto"), projectsDir: join(raiz, "projetos"), dataDir: raiz, uiDir: join(raiz, "ui") });
  let fechado: Promise<void> | undefined;
  const fechar = () => (fechado ??= srv.close());
  t.after(fechar);
  const call = async (method: string, url: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${url}`, { method, ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as any };
  };
  const certo = async (method: string, url: string, body?: unknown) => {
    const r = await call(method, url, body);
    assert.ok(r.status < 300, `${method} ${url}: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const projeto = (id: string) => {
    const url = `/api/projects/${id}`;
    const mensagens = async (): Promise<ProjectMessage[]> => (await certo("GET", url)).messages;
    const livre = () => ate(() => !srv.projects.list(true).find((p) => p.id === id)!.ocupado, "o projeto parar de trabalhar");
    const cartao = async () => (await mensagens()).findLast((m) => m.ask && !m.ask.picked);
    const trabalho = async (tid: string): Promise<{ estado: EstadoTrabalho; interrompido?: boolean; nivel: Nivel; [k: string]: any }> => certo("GET", `${url}/trabalhos/${tid}`);
    return {
      id, mensagens, livre, cartao, trabalho,
      dir: join(raiz, "projetos", srv.projects.list(true).find((p) => p.id === id)!.slug),
      enviar: (text: string, o: object = {}) => certo("POST", `${url}/messages`, { text, ...o }),
      tentar: (text: string, o: object = {}) => call("POST", `${url}/messages`, { text, ...o }),
      responder: (messageId: string, answer: string, o: object = {}) => call("POST", `${url}/decision`, { messageId, answer, ...o }),
      agir: (tid: string, acao: AcaoTrabalho, o: object = {}) => call("POST", `${url}/trabalhos/${tid}/acao`, { acao, ...o }),
      parar: () => certo("POST", `${url}/stop`, {}),
      /** o último recibo da conversa */
      recibo: async (): Promise<Recibo> => {
        const r = (await mensagens()).findLast((m) => m.recibo)?.recibo;
        assert.ok(r, "sem recibo");
        return r;
      },
      /** a última mensagem que oferece esta ação */
      botao: async (acao: AcaoTrabalho) => (await mensagens()).findLast((m) => m.acoes?.some((a) => a.acao === acao)),
      quem: async (): Promise<string[]> => (await certo("GET", `${url}/delegacoes`)).arvore.flatMap((n: any) => (n.filhos ?? []).map((f: any) => f.agente)),
    };
  };
  const criar = async (extra: object = {}) => projeto((await certo("POST", "/api/projects", { name: "Loja", kind: "web", modo: "conversa", permissionMode: "autonomous", ...extra })).id);
  return { srv, mes: srv.mes, raiz, dbPath, call, certo, criar, projeto, fechar };
}
type Projeto = Awaited<ReturnType<Awaited<ReturnType<typeof app>>["criar"]>>;

const itens = (r: Recibo) => Object.fromEntries(r.itens.map((i) => [i.texto, i.situacao]));
const ultima = async (p: Projeto) => (await p.mensagens()).filter((m) => m.from === "ai").at(-1)!.t;

/** Um projeto que já tem comando de teste: `[demo:quebra]` precisa de um que falhe. */
const comTestes = (p: Projeto) => writeFileSync(join(p.dir, "package.json"), JSON.stringify({ type: "module", scripts: { test: "node --test" } }));

// ---------------------------------------------------------------- um por nível

test("Baixo: o Chefe grava sozinho, não chama ninguém e entrega com recibo", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  await p.enviar("[delegar:explorador] crie a página de contato", { nivel: "baixo" });
  await p.livre();
  assert.match(await ultima(p), /no nível Baixo você não pode chamar explorador/);
  assert.deepEqual(await p.quem(), [], "a recusa não gasta com ninguém");
  await p.enviar("crie a página de contato");
  await p.livre();
  const r = await p.recibo();
  assert.deepEqual([r.nivel, r.estado, r.arquivos, r.agentes.map((x) => x.agente)], ["baixo", "concluido", 1, ["principal"]]);
  assert.match(readFileSync(join(p.dir, "demo/crie-a-pagina-de-contato.md"), "utf8"), /crie a página de contato/);
});

test("Médio: chama quem lê, não quem constrói, e a tela sabe o nome de quem trabalhou", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  const eventos: any[] = [];
  t.after(a.srv.projects.subscribe(p.id, (e) => eventos.push(e)));
  await p.enviar("[delegar:explorador] descubra como funciona o login", { nivel: "medio" });
  await p.livre();
  assert.deepEqual(await p.quem(), ["explorador"]);
  assert.deepEqual((await p.recibo()).agentes.map((x) => x.agente), ["principal", "explorador"]);
  const dele = eventos.filter((e) => (e.type === "tool" || e.type === "narration") && e.bench === "conversa");
  assert.ok(dele.length >= 2 && dele.every((e) => e.quem === "Explorador"), JSON.stringify(dele));
  await p.enviar("[delegar:implementador] crie a página de contato");
  await p.livre();
  assert.match(await ultima(p), /no nível Médio você não pode chamar implementador/);
  assert.deepEqual(await p.quem(), ["explorador"]);
  // sem busca na web (o demo não tem) ele seria recusado: a tela já diz
  const pesquisador = (await a.certo("GET", `/api/projects/${p.id}`)).especialistas.find((e: any) => e.id === "pesquisador");
  assert.deepEqual([pesquisador.disponivel, /buscar na web/.test(pesquisador.motivo)], [false, true]);
});

test("Alto: o app chama o revisor sozinho; achado grave volta ao Chefe, é consertado e relido", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  await p.enviar("crie a página de contato [demo:achado:grave]", { nivel: "alto" });
  await p.livre();
  assert.deepEqual(await p.quem(), ["revisor-codigo", "revisor-codigo"], "leu, e releu o conserto");
  assert.match(readFileSync(join(p.dir, "demo/crie-a-pagina-de-contato.mjs"), "utf8"), /conserto do modo demo/);
  const r = await p.recibo();
  assert.equal(r.estado, "concluido");
  assert.ok(r.itens.some((i) => i.situacao === "revisado"), JSON.stringify(r.itens));
});

test("Extra: contrato antes de gravar, provas rodadas, e a tela que ninguém viu fica dita no recibo", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  await p.enviar("crie a página de contato [demo:sem-contrato]", { nivel: "extra" });
  await p.livre();
  const contrato = (await p.mensagens()).find((m) => m.contrato)!.contrato!;
  assert.equal(contrato.itens.length, 3);
  const r = await p.recibo();
  assert.equal(r.estado, "concluido");
  const s = itens(r);
  assert.deepEqual([s["O que você pediu está na pasta do projeto"], s["O que foi gravado abre sem erro"], s["Quem abre a página vê o que foi pedido"]], ["conferido por comando", "conferido por comando", "não conferido"]);
});

test("Máximo: nada é gravado antes do ok; plano recusado volta em outra versão, a velha não vale, e o aprovado é construído e revisado por dois", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  const propostas: string[] = [];
  t.after(a.srv.projects.subscribe(p.id, (e: any) => void (e.type === "tool" && e.name === "propor_plano" && propostas.push(e.status))));
  await p.enviar("crie a página de contato", { nivel: "maximo" });
  await p.livre();
  const raiz = (await a.certo("GET", `/api/projects/${p.id}/delegacoes`)).arvore[0];
  const noPainel = raiz.ferramentas.filter((f: any) => f.nome === "propor_plano").map((f: any) => f.status);
  assert.ok(noPainel.includes("devolvida") && !noPainel.includes("error"), `o app pediu para completar, e isso não é falha: ${noPainel}`);
  assert.deepEqual([...new Set(propostas)], ["ok"], "a tela só fica sabendo do plano que valeu");
  const v1 = (await p.cartao())!;
  assert.equal(v1.ask!.kind, "plano");
  assert.ok(!existsSync(join(p.dir, "demo")) && !existsSync(join(p.dir, "src")));
  assert.equal((await p.responder(v1.id, "Pedir mudança", { texto: "sem formulário" })).status, 200);
  await p.livre();
  const v2 = (await p.cartao())!;
  assert.ok(v2.id !== v1.id && v2.ask!.plano!.versao > v1.ask!.plano!.versao);
  assert.equal((await p.responder(v1.id, "Aprovar", { marcados: [] })).status, 409);
  assert.ok(!existsSync(join(p.dir, "demo")) && !existsSync(join(p.dir, "src")));
  assert.equal((await p.responder(v2.id, "Aprovar", { marcados: ["implementador"], texto: "pode seguir" })).status, 200);
  await p.livre();
  const r = await p.recibo();
  assert.equal(r.estado, "concluido", JSON.stringify(r));
  const doChefe = v2.ask!.plano!.partes.find((x) => x.autor === "chefe")!.arquivos;
  for (const f of ["src/demo/demo-implementador.md", ...doChefe]) assert.ok(existsSync(join(p.dir, f)), f);
  assert.deepEqual(await p.quem(), ["critico-plano", "critico-plano", "implementador", "revisor-codigo", "revisor-codigo"]);
  const leram = (await a.certo("GET", `/api/projects/${p.id}/delegacoes`)).arvore.flatMap((n: any) => n.filhos).filter((n: any) => n.agente === "revisor-codigo").map((n: any) => n.modelo.split("/")[0]);
  assert.equal(new Set(leram).size, 2, `os dois revisores são de fabricantes diferentes: ${leram}`);
  assert.equal(await p.cartao(), undefined);
});

test("Máximo: Parar no cartão do plano não constrói nada", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  await p.enviar("crie a página de contato", { nivel: "maximo" });
  await p.livre();
  const c = (await p.cartao())!;
  assert.equal((await p.responder(c.id, "Parar")).status, 200);
  await p.livre();
  assert.equal((await p.trabalho(c.trabalho!)).estado, "parado");
  assert.ok(!existsSync(join(p.dir, "demo")) && !existsSync(join(p.dir, "src")));
});

test("muitos itens iguais: três de teste, o ok do usuário, e a resposta conta o que falhou; abaixo do Alto a pessoa é avisada", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  await p.enviar("revise os arquivos [demo:itens:6] [demo:item-falha:5]", { nivel: "alto", ultracode: true });
  await p.livre();
  const c = (await p.cartao())!;
  assert.deepEqual([c.ask!.kind, c.ask!.ultracode!.total], ["ultracode", 6]);
  assert.equal((await p.trabalho(c.trabalho!)).ultracode.itens.filter((i: any) => i.estado === "feito").length, 3);
  assert.equal((await p.responder(c.id, "Continuar")).status, 200);
  await p.livre();
  assert.match(await ultima(p), /Lista de 6 itens: 5 /);
  await p.enviar("revise os arquivos [demo:itens:6]", { nivel: "medio", ultracode: true });
  await p.livre();
  assert.equal(await p.cartao(), undefined);
  assert.ok((await p.mensagens()).some((m) => m.system && /a partir do Alto/.test(m.t)), await ultima(p));
});

// ---------------------------------------------------------------- limite do mês

test("limite do mês com três especialistas em paralelo: a soma nunca passa dele em mais de um passo, quem não cabe não começa, e nada fica reservado", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  const pico = { reservas: 0, soma: 0, juntos: 0 };
  t.after(a.mes.onMudanca((u) => {
    pico.reservas = Math.max(pico.reservas, u.reservadoUsd);
    pico.soma = Math.max(pico.soma, u.gastoUsd + u.reservadoUsd);
  }));
  t.after(a.srv.projects.subscribe(p.id, (e: any) => {
    if (e.type === "equipe") pico.juntos = Math.max(pico.juntos, e.agentes.filter((x: any) => x.state === "working").length);
  }));
  const pedido = "[delegar:explorador,seguranca,revisor-codigo] leiam o projeto";
  await p.enviar(pedido, { nivel: "alto" });
  await p.livre();
  const quem = await p.quem();
  assert.deepEqual([[...new Set(quem)].sort(), pico.juntos], [["explorador", "revisor-codigo", "seguranca"], 3], "com saldo, os três andam juntos");
  assert.equal(a.mes.uso().reservadoUsd, 0);

  // sobra para o Chefe e para parte deles
  const outro = await a.criar();
  const u = a.mes.uso();
  a.mes.registrar({ usd: u.restanteUsd - pico.reservas * 0.6, agente: "teste", modelo: "x" });
  pico.soma = 0;
  await outro.enviar(pedido, { nivel: "alto" });
  await outro.livre();
  const fim = a.mes.uso();
  assert.ok(pico.soma <= fim.limiteUsd + 0.1, `chegou a ${pico.soma}`);
  assert.ok(fim.gastoUsd <= fim.limiteUsd + 0.1);
  assert.equal(fim.reservadoUsd, 0, "o que foi reservado e não gasto volta");
  assert.ok((await outro.quem()).length < 3, "alguém não coube");
  assert.match(JSON.stringify(await a.certo("GET", `/api/projects/${outro.id}/delegacoes`)), /limite do mês/i);
});

test("limite do mês no meio do trabalho, com o app reaberto: sem saldo nada continua, e com saldo segue de onde parou", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  const tira = a.srv.projects.subscribe(p.id, (e: any) => {
    // o primeiro turno já foi pago; o próximo não cabe
    if (e.type === "tool") a.mes.registrar({ usd: a.mes.uso().limiteUsd, agente: "teste", modelo: "x" });
  });
  await p.enviar("crie a página de contato", { nivel: "alto" });
  await p.livre();
  tira();
  const parou = (await p.botao("continuar"))!;
  assert.equal((await p.trabalho(parou.trabalho!)).estado, "esperando_limite");
  await a.fechar();

  const b = await app(t, a.raiz);
  const q = b.projeto(p.id);
  assert.equal((await q.trabalho(parou.trabalho!)).estado, "esperando_limite");
  const sem = await q.agir(parou.trabalho!, "continuar");
  assert.deepEqual([sem.status, sem.body.codigo], [409, "limite-mensal"]);
  assert.equal((await q.tentar("outra coisa")).status, 409);
  assert.ok(await q.botao("continuar"), "o botão continua lá");
  await b.certo("PUT", "/api/settings/models", { limites: { mensalUsd: 500 } });
  assert.equal((await q.agir(parou.trabalho!, "continuar")).status, 200);
  await q.livre();
  assert.equal((await q.trabalho(parou.trabalho!)).estado, "concluido");
  assert.ok(existsSync(join(q.dir, "demo/crie-a-pagina-de-contato.mjs")));
});

test("sobra menos que um passo no mês: é limite atingido também para a tela, e a mensagem é recusada antes de entrar no chat", async (t) => {
  const a = await app(t);
  const p = await a.criar();
  a.mes.registrar({ usd: a.mes.uso().restanteUsd - 0.001, agente: "teste", modelo: "x" });
  const antes = (await p.mensagens()).length;
  assert.equal((await a.certo("GET", "/api/usage/mes")).atingido, true);
  const r = await p.tentar("crie a página de contato");
  assert.deepEqual([r.status, r.body.codigo], [409, "limite-mensal"]);
  assert.match(r.body.error, /aumentar o limite/);
  assert.equal((await p.mensagens()).length, antes);
  assert.ok(!existsSync(join(p.dir, "demo")));
});

test("bancada e chat dividem o mesmo limite: um gasta, a conta é uma só, e no fim os dois param", async (t) => {
  const a = await app(t);
  const [chat, bancada] = [await a.criar(), await a.criar({ modo: "bancadas", benches: ["api"], permissionMode: "default" })];
  await Promise.all([chat.enviar("crie a página de contato", { nivel: "medio" }), bancada.enviar("Implemente a página inicial do projeto")]);
  await chat.livre();
  const plano = await ate(async () => (await bancada.mensagens()).find((m) => m.ask?.kind === "approval" && !m.ask.picked), "o plano da bancada");
  const db = new DatabaseSync(a.dbPath);
  t.after(() => db.close());
  const por = Object.fromEntries((db.prepare("SELECT projeto, SUM(usd) AS usd FROM gastos_mes GROUP BY projeto").all() as { projeto: string; usd: number }[]).map((r) => [r.projeto, r.usd]));
  assert.ok(por[chat.id] > 0 && por[bancada.id] > 0, JSON.stringify(por));
  const uso = await a.certo("GET", "/api/usage/mes");
  assert.ok(Math.abs(uso.gastoUsd - por[chat.id] - por[bancada.id]) < 1e-9);
  // o resto do mês vai embora pelo chat, e a bancada também não segue
  a.mes.registrar({ usd: uso.restanteUsd, agente: "chefe", modelo: "x", projeto: chat.id });
  for (const r of [await chat.tentar("mais uma"), await bancada.responder(plano.id, "Aprovar")]) assert.deepEqual([r.status, r.body.codigo], [409, "limite-mensal"]);
  await a.certo("PUT", "/api/settings/models", { limites: { mensalUsd: 500 } });
  assert.equal((await bancada.responder(plano.id, "Aprovar")).status, 200);
  await chat.enviar("mais uma");
  await chat.livre();
});

// ---------------------------------------------------------------- fechar e reabrir

/** Leva um projeto até um ponto, fecha o app, reabre e devolve os dois lados. */
async function reabrir(t: TestContext, pedido: string, o: object, noPonto: (p: Projeto) => Promise<unknown>) {
  const a = await app(t);
  const p = await a.criar();
  ritmo(/\[demo:lento\]/.test(pedido));
  comTestes(p);
  await p.enviar(pedido, o);
  await noPonto(p);
  const antes = await p.cartao();
  await a.fechar();
  ritmo();
  const b = await app(t, a.raiz);
  const q = b.projeto(p.id);
  await q.mensagens();
  // abrir a tela não pode começar nada, e abrir de novo não repete avisos nem cartões
  const n = (await q.mensagens()).length;
  assert.equal((await q.mensagens()).length, n);
  assert.equal(b.srv.projects.list(true).find((x) => x.id === p.id)!.ocupado, false, "nada roda sozinho ao abrir");
  return { b, q, antes };
}

test("reabrir com uma pergunta aberta: o mesmo cartão, e a resposta termina o trabalho", async (t) => {
  const { q, antes } = await reabrir(t, "[demo:pergunta] qual caminho seguir", { nivel: "medio" }, (p) => p.livre());
  const c = (await q.cartao())!;
  assert.deepEqual([c.id, c.ask!.kind], [antes!.id, "question"]);
  assert.equal((await q.trabalho(c.trabalho!)).estado, "esperando_resposta");
  assert.equal((await q.responder(c.id, "Caminho B")).status, 200);
  await q.livre();
  assert.match(await ultima(q), /Você escolheu: Caminho B/);
  assert.equal((await q.trabalho(c.trabalho!)).estado, "concluido");
});

test("reabrir com o limite de turnos batido: o cartão volta, e Entregar como está encerra", async (t) => {
  const { q, antes } = await reabrir(t, "[demo:sem-fim] leia tudo", { nivel: "baixo" }, (p) => p.livre());
  const c = (await q.cartao())!;
  assert.deepEqual([c.id, c.ask!.kind, c.ask!.limite?.qual], [antes!.id, "limite", "turnos"]);
  assert.equal((await q.responder(c.id, "Entregar como está")).status, 200);
  await q.livre();
  assert.equal((await q.trabalho(c.trabalho!)).estado, "concluido");
  assert.equal(await q.cartao(), undefined);
});

test("reabrir com o plano na tela: o mesmo cartão, e aprovar constrói até o recibo", async (t) => {
  const { q, antes } = await reabrir(t, "crie a página de contato", { nivel: "maximo" }, (p) => p.livre());
  const c = (await q.cartao())!;
  assert.deepEqual([c.id, c.ask!.plano], [antes!.id, antes!.ask!.plano]);
  assert.equal((await q.trabalho(c.trabalho!)).estado, "esperando_plano");
  assert.equal((await q.responder(c.id, "Aprovar", { marcados: ["implementador"] })).status, 200);
  await q.livre();
  assert.equal((await q.recibo()).estado, "concluido");
});

test("reabrir com a lista de itens à espera do ok: o mesmo cartão, e os três feitos não rodam de novo", async (t) => {
  const { q, antes } = await reabrir(t, "revise os arquivos [demo:itens:5]", { nivel: "alto", ultracode: true }, (p) => p.livre());
  const c = (await q.cartao())!;
  assert.deepEqual([c.id, c.ask!.kind], [antes!.id, "ultracode"]);
  assert.equal((await q.responder(c.id, "Continuar")).status, 200);
  await q.livre();
  assert.match(await ultima(q), /Lista de 5 itens: 5 /);
  assert.equal((await q.quem()).filter((x) => x === "explorador").length, 5);
});

test("reabrir depois de fechar no meio do trabalho: um aviso só com Continuar, e a mensagem da fila pede para mandar de novo", async (t) => {
  const { q } = await reabrir(t, "[delegar:explorador] [demo:lento] descubra o que existe", { nivel: "medio" }, async (p) => {
    await ate(async () => (await p.quem()).length, "o especialista começar");
    await p.enviar("crie a página de contato");
  });
  const meio = (await q.mensagens()).filter((m) => /O app fechou no meio deste trabalho/.test(m.t));
  assert.equal(meio.length, 1);
  const t1 = await q.trabalho(meio[0].trabalho!);
  assert.deepEqual([t1.estado, t1.interrompido], ["parado", true]);
  const fila = (await q.mensagens()).find((m) => /estava na fila quando o app fechou/.test(m.t))!;
  assert.equal(fila.acoes?.[0].rotulo, "Mandar de novo");
  assert.ok(!existsSync(join(q.dir, "demo")));
  assert.equal((await q.agir(meio[0].trabalho!, "continuar")).status, 200);
  await q.livre();
  assert.equal((await q.trabalho(meio[0].trabalho!)).estado, "concluido");
  assert.equal((await q.agir(fila.trabalho!, "continuar")).status, 200);
  await q.livre();
  assert.ok(existsSync(join(q.dir, "demo/crie-a-pagina-de-contato.md")));
});

test("reabrir com o Máximo no meio da construção: Continuar segue o plano aprovado, sem pedir outro ok", async (t) => {
  const { q } = await reabrir(t, "crie a página de contato [demo:lento]", { nivel: "maximo" }, async (p) => {
    await p.livre();
    assert.equal((await p.responder((await p.cartao())!.id, "Aprovar", { marcados: ["implementador"] })).status, 200);
    await ate(async () => (await p.quem()).includes("implementador"), "a construção começar");
  });
  assert.equal(await q.cartao(), undefined);
  const aviso = (await q.botao("continuar"))!;
  assert.equal((await q.agir(aviso.trabalho!, "continuar")).status, 200);
  await q.livre();
  assert.equal(await q.cartao(), undefined);
  assert.equal((await q.recibo()).estado, "concluido", JSON.stringify(await q.recibo()));
  assert.ok(existsSync(join(q.dir, "src/demo/demo-implementador.md")) && existsSync(join(q.dir, "demo/crie-a-pagina-de-contato.mjs")));
});

test("reabrir com o trabalho parado pelo usuário: o botão Continuar ainda serve", async (t) => {
  const { q } = await reabrir(t, "[delegar:explorador] [demo:lento] descubra o que existe", { nivel: "medio" }, async (p) => {
    await ate(async () => (await p.quem()).length, "o especialista começar");
    await p.parar();
    await p.livre();
  });
  const m = (await q.botao("continuar"))!;
  const antes = await q.trabalho(m.trabalho!);
  assert.deepEqual([antes.estado, !!antes.interrompido], ["parado", false]);
  assert.ok(!(await q.mensagens()).some((x) => /O app fechou no meio/.test(x.t)), "quem parou foi o usuário");
  assert.equal((await q.agir(m.trabalho!, "continuar")).status, 200);
  await q.livre();
  assert.equal((await q.trabalho(m.trabalho!)).estado, "concluido");
});

test("reabrir com o trabalho terminado, bem ou mal: nada volta a perguntar, e a conversa segue", async (t) => {
  const { q } = await reabrir(t, "[demo:quebra] crie a soma", { nivel: "baixo" }, async (p) => {
    await p.livre();
    assert.equal((await p.responder((await p.cartao())!.id, "Entregar como está")).status, 200);
    await p.livre();
    await p.enviar("crie a página de contato");
    await p.livre();
  });
  assert.equal(await q.cartao(), undefined);
  const estados = (await q.mensagens()).filter((m) => m.recibo).map((m) => m.recibo!.estado);
  assert.ok(estados.includes("nao_concluido"), estados.join());
  assert.ok(!(await q.mensagens()).some((m) => /O app fechou/.test(m.t)));
  await q.enviar("crie a página de preços");
  await q.livre();
  assert.ok(existsSync(join(q.dir, "demo/crie-a-pagina-de-precos.md")));
});

// ---------------------------------------------------------------- antes destas colunas

test("banco de antes dos níveis: o projeto antigo abre com a conversa, no nível que correspondia, e trabalha", async (t) => {
  const raiz = pasta();
  const agora = Date.now();
  // o banco como a versão anterior o deixava (docs/API.md de antes de 24/12/2026): sem nivel, sem cache nos nós, sem trabalhos nem conta do mês
  const db = new DatabaseSync(join(raiz, "armes.db"));
  db.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY, slug TEXT UNIQUE, name TEXT, kind TEXT, status TEXT, summary TEXT,
      created_at INTEGER, updated_at INTEGER, archived INTEGER DEFAULT 0, permission_mode TEXT,
      decisions TEXT DEFAULT '[]', files_chars INTEGER DEFAULT 0, tools_chars INTEGER DEFAULT 0,
      chefe TEXT, extras TEXT, aprovacoes TEXT, plataformas TEXT, design_system_compartilhado TEXT, verificacao TEXT,
      comandos_aprovados_hash TEXT, ciclo TEXT, aviso_pre_produto TEXT, integracao_ok TEXT, revisao_final_ok TEXT,
      entregue_em TEXT, fila_perguntas TEXT, pasta_externa TEXT, pasta_confiavel TEXT, reconhecido_em TEXT, modo TEXT
    );
    CREATE TABLE project_benches (project_id TEXT, bench_id TEXT, pos INTEGER, payload TEXT, PRIMARY KEY (project_id, bench_id));
    CREATE TABLE project_messages (project_id TEXT, id TEXT, seq INTEGER, payload TEXT, PRIMARY KEY (project_id, id));
    CREATE TABLE project_events (project_id TEXT, seq INTEGER, ts INTEGER, payload TEXT, PRIMARY KEY (project_id, seq));
    CREATE TABLE project_boards (project_id TEXT PRIMARY KEY, payload TEXT, updated_at INTEGER, rev INTEGER DEFAULT 0);
    CREATE TABLE conversa_nos (
      id TEXT PRIMARY KEY, projeto TEXT, mensagem TEXT, pai TEXT, agente TEXT, pedido TEXT, entrega TEXT, estado TEXT,
      modelo TEXT, reserva TEXT, input INTEGER DEFAULT 0, output INTEGER DEFAULT 0, custo REAL DEFAULT 0, turnos INTEGER DEFAULT 0,
      inicio INTEGER, fim INTEGER, ferramentas TEXT DEFAULT '[]', disparos TEXT DEFAULT '[]'
    );
    CREATE TABLE conversa_historico (projeto TEXT PRIMARY KEY, mensagens TEXT, atualizado INTEGER);
  `);
  const projeto = db.prepare("INSERT INTO projects (id, slug, name, kind, status, summary, created_at, updated_at, permission_mode, verificacao, modo) VALUES (?,?,?,'web','running','',?,?,'autonomous',?,?)");
  projeto.run("p-forte", "forte", "Forte", agora, agora, "forte", "conversa");
  projeto.run("p-mudo", "mudo", "Mudo", agora, agora, null, "conversa");
  projeto.run("p-banc", "banc", "Bancadas", agora, agora, null, null);
  const msg = (m: object & { id: string }, seq: number) => db.prepare("INSERT INTO project_messages VALUES ('p-forte',?,?,?)").run(m.id, seq, JSON.stringify(m));
  msg({ id: "m1", from: "me", t: "crie a vitrine", ts: agora }, 1);
  msg({ id: "m2", from: "ai", t: "Feito: gravei a vitrine.", ts: agora }, 2);
  msg({ id: "m3", from: "ai", t: "Qual cor?", ts: agora, ask: { q: "Qual cor?", opts: ["Azul", "Verde"], picked: null, kind: "question", ref: "m3", pending: true } }, 3);
  db.prepare("INSERT INTO conversa_nos (id, projeto, mensagem, agente, estado, modelo, custo, turnos, inicio) VALUES ('n1','p-forte','m1','chefe','rodando','x',0.2,3,?)").run(agora);
  db.prepare("INSERT INTO conversa_historico VALUES ('p-forte',?,?)").run(JSON.stringify([
    { role: "user", content: "crie a vitrine", timestamp: agora },
    { role: "assistant", content: [{ type: "text", text: "Feito: gravei a vitrine." }], api: "faux", provider: "faux", model: "x", usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: "stop", timestamp: agora },
  ]), agora);
  db.close();
  for (const d of ["forte", "mudo", "banc"]) mkdirSync(join(raiz, "projetos", d), { recursive: true });

  const a = await app(t, raiz);
  const p = a.projeto("p-forte");
  const nivel = async (id: string) => (await a.certo("GET", `/api/projects/${id}`)).nivel;
  assert.deepEqual([await nivel("p-forte"), await nivel("p-mudo")], ["alto", "medio"]);
  assert.deepEqual((await p.mensagens()).map((m) => m.id), ["m1", "m2", "m3"], "a conversa antiga está lá, e só ela");
  assert.equal((await p.responder("m3", "Verde")).status, 200, "a pergunta que ficou aberta ainda aceita resposta");
  await p.livre();
  assert.match(await ultima(p), /Verde/);
  assert.equal((await a.certo("GET", "/api/projects/p-forte/delegacoes")).arvore.find((n: any) => n.id === "n1").estado, "parado", "o que rodava quando a versão antiga fechou");
  await p.enviar("crie a página de contato");
  await p.livre();
  const r = await p.recibo();
  assert.deepEqual([r.nivel, r.estado], ["alto", "concluido"]);
  assert.ok((await p.quem()).includes("revisor-codigo"));
  assert.equal((await a.call("GET", "/api/projects/p-banc")).status, 200);
});

// ---------------------------------------------------------------- fechar com outra coisa trabalhando

test("fechar com o chat global e a sessão principal respondendo: os dois param antes de o banco fechar", async (t) => {
  const erros = t.mock.method(console, "error", () => {});
  const soltos: unknown[] = [];
  const anotar = (e: unknown) => void soltos.push(e);
  process.on("unhandledRejection", anotar);
  t.after(() => void process.off("unhandledRejection", anotar));
  ritmo(true);
  t.after(() => ritmo());
  const a = await app(t);
  // no demo o chat global responde na hora: aqui ele fica à espera do modelo, como na vida real
  const global = a.srv.projects.global as unknown as { abort: AbortController; responder(): Promise<void> };
  global.responder = () => new Promise((_, falha) => global.abort.signal.addEventListener("abort", () => setTimeout(() => falha(new LlmAbortError(undefined!)), 50)));
  await a.certo("POST", "/api/global/messages", { text: "como estão os projetos?" });
  await a.certo("POST", "/api/message", { text: "crie a soma" });
  assert.deepEqual([a.srv.projects.global.isBusy, a.srv.session.isBusy], [true, true]);
  await a.fechar();
  assert.deepEqual([a.srv.projects.global.isBusy, a.srv.session.isBusy], [false, false]);
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual([soltos, erros.mock.calls.map((c) => String(c.arguments[0])).filter((x) => !/ExperimentalWarning/.test(x))], [[], []]);
  const b = await app(t, a.raiz);
  assert.ok((await b.certo("GET", "/api/global")).messages.some((m: ProjectMessage) => /interrompido/.test(m.t)), "o que ficou pela metade é dito");
});
