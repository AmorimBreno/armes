/**
 * Níveis pela porta do app (T2.3 de docs/PLANO-IMPLEMENTACAO-NIVEIS.md): rotas, limite do mês, trabalhos salvos e encerramento.
 * Tudo em modo demo ou sem chamar modelo. O que é da `Conversa` (botões, cartões que voltam) entra como dublê: aqui se confere
 * o que o servidor e o gerente de projetos fazem com a resposta dela.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test, type TestContext } from "node:test";
import { AuditLog } from "../src/agent/permissions.js";
import { Conversa } from "../src/conversa/conversa.js";
import { Processos } from "../src/conversa/ferramentas/processos.js";
import { NIVEIS_PRONTOS } from "../src/conversa/niveis.js";
import { NIVEIS, type HostConversa, type Nivel, type TrabalhoSalvo } from "../src/conversa/tipos.js";
import { RepositorioSqlite } from "../src/conversa/trabalho.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm, type AgentDriverSpec } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import type { ConversasDoProjeto } from "../src/projects/conversa-projeto.js";
import { ProjectManager, type ProjectManagerOptions } from "../src/projects/manager.js";
import { ProjectStore, type ProjectMessage } from "../src/projects/store.js";
import { gastoAnterior, startServer } from "../src/server/server.js";
import { LimiteMensal } from "../src/tecnicas/limite-mensal.js";
import { MetricStore, type Medicao } from "../src/tecnicas/metricas.js";

const pastas: string[] = [];
const pasta = () => {
  const d = mkdtempSync(join(tmpdir(), "armes-niveis-api-"));
  pastas.push(d);
  return d;
};
after(() => {
  for (const d of pastas) rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const pausa = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function ate<T>(f: () => Promise<T | undefined | null | false> | T | undefined | null | false, oque: string, ms = 20_000): Promise<T> {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pausa(20)) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oque}`);
}

type Resposta = { status: number; body: any; texto: string };
type Evento = Record<string, any> & { type: string };

/** O servidor de verdade. `raiz` repetida = o app reaberto nos mesmos dados. */
async function servidor(t: TestContext, o: { raiz?: string; mode?: "demo" | null } = {}) {
  const raiz = o.raiz ?? pasta();
  const dbPath = join(raiz, "armes.db");
  const srv = await startServer({
    port: 0, dbPath, project: join(raiz, "projeto"), projectsDir: join(raiz, "projetos"), dataDir: raiz, uiDir: join(raiz, "ui"),
    ...(o.mode === null ? {} : { mode: "demo" as const }),
  });
  let fechado = false;
  const fechar = async () => {
    if (fechado) return;
    fechado = true;
    // quem ainda trabalha para antes: o banco fecha junto com o servidor
    const ids = srv.projects.list(true).map((p) => p.id);
    for (const id of ids) srv.projects.stop(id);
    srv.session.stop();
    await ate(() => !srv.session.isBusy && !srv.projects.list(true).some((p) => p.ocupado), "tudo parado");
    await srv.close();
  };
  t.after(fechar);
  const base = `http://127.0.0.1:${srv.port}`;
  const call = async (method: string, url: string, body?: unknown): Promise<Resposta> => {
    const r = await fetch(base + url, { method, ...(body !== undefined ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const texto = await r.text();
    return { status: r.status, body: JSON.parse(texto), texto };
  };
  const criar = async (extra: object = {}) => {
    const r = await call("POST", "/api/projects", { name: "Loja", kind: "web", modo: "conversa", permissionMode: "autonomous", ...extra });
    assert.equal(r.status, 201, r.texto);
    return { id: r.body.id as string, dir: join(raiz, "projetos", r.body.slug as string) };
  };
  /** eventos de um SSE; a ligação cai quando o servidor fecha */
  const ouvir = async (url: string) => {
    const eventos: Evento[] = [];
    const r = await fetch(base + url);
    void (async () => {
      let resto = "";
      for await (const c of r.body!.pipeThrough(new TextDecoderStream() as never) as unknown as AsyncIterable<string>) {
        const partes = (resto + c).split("\n\n");
        resto = partes.pop()!;
        for (const p of partes) {
          const d = p.split("\n").find((l) => l.startsWith("data: "));
          if (d) eventos.push(JSON.parse(d.slice(6)));
        }
      }
    })().catch(() => {});
    return eventos;
  };
  /** outra conexão no mesmo arquivo: prepara dados sem passar pelo servidor */
  const banco = <T>(f: (db: DatabaseSync) => T): T => {
    const db = new DatabaseSync(dbPath);
    try {
      return f(db);
    } finally {
      db.close();
    }
  };
  const gastar = (usd: number, o: { simulado?: boolean; agente?: string } = {}) =>
    banco((db) => {
      const d = new Date();
      db.prepare("INSERT INTO gastos_mes (ts, mes, projeto, agente, modelo, usd, estimado, simulado) VALUES (?,?,NULL,?,'x',?,0,?)")
        .run(d.getTime(), `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, o.agente ?? "teste", usd, o.simulado === false ? 0 : 1);
    });
  return { srv, raiz, dbPath, call, criar, ouvir, banco, gastar, fechar };
}

/** O anfitrião que o gerente montou para a conversa de um projeto. */
const conversasDe = (m: ProjectManager) => (m as unknown as { conversas: ConversasDoProjeto }).conversas;
const anfitriao = (m: ProjectManager, pid: string): HostConversa => (conversasDe(m).conversa(pid) as unknown as { h: HostConversa }).h;

/** O gerente sem servidor, para o que precisa da conta do mês na mão. */
function gerente(o: { limite?: number; makeLlm?: () => Llm; snapshot?: ProjectManagerOptions["snapshot"] } = {}) {
  const raiz = pasta();
  const cfg = loadConfig();
  const projects = new ProjectStore(":memory:");
  const conta = { limite: o.limite ?? 10 };
  const mes = new LimiteMensal(projects.conexao, { limite: () => conta.limite, simulado: () => true });
  const m = new ProjectManager({
    cfg, projects, mes,
    store: new Store(":memory:"),
    makeLlm: (c) => o.makeLlm?.() ?? new Llm(c ?? cfg, "demo", { mes }),
    projectsDir: join(raiz, "projetos"),
    bancadasDir: resolve(ROOT, "bancadas"),
    agentesDir: resolve(ROOT, "agentes"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit: new AuditLog(),
    ...(o.snapshot ? { snapshot: o.snapshot } : {}),
  });
  const criar = (name: string, extra: object = {}) => m.create({ name, kind: "web", modo: "conversa", permissionMode: "autonomous", ...extra }).id;
  return { m, mes, projects, conta, criar };
}

const trabalho = (projeto: string, o: Partial<TrabalhoSalvo> = {}): TrabalhoSalvo => ({
  id: "t1", projeto, versao: 1, mensagens: [], raiz: "", nivel: "medio", soNesta: false, estado: "esperando_resposta", etapa: "fazer",
  contadores: { turnos: 1, delegacoes: 0, correcoes: 0, tempoAtivoMs: 0, custoUsd: 0, cotas: 1 },
  ctx: { pedido: "segredo do laço", porTarefa: [], devolucoes: [], recusados: [], chamadosComArroba: [], escreveu: false, revisado: false, houveRevisao: false, dominios: [], avisos: [] },
  revisoes: [], criado: 1, atualizado: 1, ...o,
});
const guardar = (dbPath: string, t: TrabalhoSalvo) => {
  const db = new DatabaseSync(dbPath);
  new RepositorioSqlite(db).salvar(t);
  db.close();
};
const PRONTO = NIVEIS_PRONTOS.find((n) => n !== "medio");
const BLOQUEADO = NIVEIS.find((n) => n !== "medio" && !NIVEIS_PRONTOS.includes(n));

// ---------------------------------------------------------------- nível

test("banco antigo sem a coluna nivel abre: verificacao forte vira Alto, sem nada vira Médio, e nada é gravado", async (t) => {
  const a = await servidor(t);
  const velho = await a.criar({ verificacao: "forte" });
  const mudo = await a.criar();
  await a.fechar();
  a.banco((db) => db.exec("ALTER TABLE projects DROP COLUMN nivel"));
  const b = await servidor(t, { raiz: a.raiz });
  const v = (await b.call("GET", `/api/projects/${velho.id}`)).body;
  assert.equal(v.nivel, "alto");
  assert.deepEqual(v.niveis.map((n: { id: string }) => n.id), NIVEIS);
  assert.equal(typeof v.podeCapturar, "boolean");
  assert.ok(v.especialistas.length > 3 && v.especialistas.every((e: any) => e.id && e.nome && e.papel && e.grupo && e.aPartirDe && typeof e.disponivel === "boolean"));
  assert.equal(v.usoMes.limiteUsd, 30);
  assert.equal((await b.call("GET", `/api/projects/${mudo.id}`)).body.nivel, "medio");
  assert.equal(anfitriao(b.srv.projects, velho.id).nivel(), "forte", "as conferências de hoje continuam vendo o nome antigo");
  assert.equal(anfitriao(b.srv.projects, mudo.id).nivel(), "medio");
  assert.deepEqual(b.banco((db) => db.prepare("SELECT DISTINCT nivel FROM projects").all().map((r) => r.nivel)), [null]);
});

test("nível: desconhecido dá 400, bloqueado dá 409 com código, e a mensagem recusada não deixa rastro", async (t) => {
  const s = await servidor(t);
  const p = await s.criar({ nivel: "medio" });
  assert.equal((await s.call("POST", "/api/projects", { name: "X", kind: "web", nivel: "forte" })).status, 400, "só o nome novo");
  assert.equal((await s.call("PATCH", `/api/projects/${p.id}/nivel`, { nivel: "turbo" })).status, 400);
  assert.equal((await s.call("PATCH", "/api/projects/nao-existe/nivel", { nivel: "medio" })).status, 404);
  assert.equal((await s.call("POST", `/api/projects/${p.id}/nivel`, { nivel: "medio" })).status, 405);
  if (!BLOQUEADO) return;
  const antes = (await s.call("GET", `/api/projects/${p.id}`)).body.messages.length;
  for (const [m, url, corpo] of [
    ["POST", "/api/projects", { name: "Y", kind: "web", nivel: BLOQUEADO }],
    ["PATCH", `/api/projects/${p.id}/nivel`, { nivel: BLOQUEADO }],
    ["POST", `/api/projects/${p.id}/messages`, { text: "oi", nivel: BLOQUEADO }],
  ] as const) {
    const r = await s.call(m, url, corpo);
    assert.deepEqual([r.status, r.body.codigo], [409, "nivel-bloqueado"], url);
  }
  const v = (await s.call("GET", `/api/projects/${p.id}`)).body;
  assert.deepEqual([v.nivel, v.messages.length], ["medio", antes]);
  assert.equal((await s.call("GET", "/api/projects")).body.length, 1);
});

test("nível pela mensagem: grava no projeto; com soNesta, só acompanha a mensagem", { skip: !PRONTO && "nenhum nível além do Médio pode ser escolhido ainda" }, async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  const enviar = t.mock.method(Conversa.prototype, "enviar", () => ({ ok: true }));
  const nivel = async () => (await s.call("GET", `/api/projects/${p.id}`)).body.nivel;
  const extra = () => { const { nivel, soNesta, ultracode } = (enviar.mock.calls.at(-1)!.arguments[1] ?? {}) as Record<string, unknown>; return { nivel, soNesta, ultracode }; };
  assert.equal((await s.call("POST", `/api/projects/${p.id}/messages`, { text: "a", nivel: PRONTO, soNesta: true, ultracode: true })).status, 202);
  assert.deepEqual(extra(), { nivel: PRONTO, soNesta: true, ultracode: true });
  assert.equal(await nivel(), "medio");
  assert.equal((await s.call("POST", `/api/projects/${p.id}/messages`, { text: "b", nivel: PRONTO })).status, 202);
  assert.deepEqual(extra(), { nivel: PRONTO, soNesta: undefined, ultracode: undefined });
  assert.equal(await nivel(), PRONTO);
  assert.equal((await s.call("PATCH", `/api/projects/${p.id}/nivel`, { nivel: "medio" })).body.nivel, "medio");
  assert.equal((await s.call("POST", `/api/projects/${p.id}/messages`, { text: "c", nivel: PRONTO, soNesta: "sim" })).status, 400);
  assert.equal(await nivel(), "medio", "recusada, não grava o nível");
});

test("rota antiga de verificação grava os dois campos no chat simples e só o dela nas bancadas", async (t) => {
  const s = await servidor(t);
  const [chat, bancadas] = [await s.criar(), await s.criar({ modo: "bancadas" })];
  for (const p of [chat, bancadas]) assert.equal((await s.call("PATCH", `/api/projects/${p.id}/verificacao`, { nivel: "economica" })).status, 200);
  const linhas = s.banco((db) => db.prepare("SELECT id, nivel, verificacao FROM projects").all());
  const de = (id: string) => { const r = linhas.find((l) => l.id === id)!; return [r.nivel, r.verificacao]; };
  assert.deepEqual(de(chat.id), ["baixo", "economica"]);
  assert.deepEqual(de(bancadas.id), [null, "economica"]);
});

// ---------------------------------------------------------------- o que chega à conversa

test("a conversa recebe a conta do mês, os trabalhos, os textos, o modelo do Chefe e o banco dos processos, sem teto próprio", async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  const h = anfitriao(s.srv.projects, p.id);
  assert.deepEqual(h.modeloDoChefe?.(), { modelo: "google/gemini-4-carbon", esforco: "high" });
  assert.ok((h.preco?.("google/gemini-4-carbon")?.input ?? 0) > 0);
  assert.equal(typeof h.veImagem?.("google/gemini-4-carbon"), "boolean");
  assert.equal(h.mes?.uso().simulado, true);
  assert.equal(h.compararTestes, true);
  assert.ok(existsSync(h.textosDoChefe!), h.textosDoChefe);
  assert.equal(h.limiteUsd, undefined);
  assert.ok(h.bancoDeProcessos);
  assert.equal(h.conferenciaLiberada?.("abc"), false);
  h.liberarConferencia?.("abc");
  assert.deepEqual([h.conferenciaLiberada?.("abc"), h.conferenciaLiberada?.("outra")], [true, false]);
  h.trabalhos!.salvar(trabalho(p.id));
  assert.equal((await s.call("GET", `/api/projects/${p.id}/trabalhos/t1`)).body.id, "t1", "é o mesmo repositório das rotas");
});

test("medição do chat simples: cache somado à entrada e origem do custo, com demo quando não há fonte", async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  const { custo } = anfitriao(s.srv.projects, p.id);
  const turno = { agente: "principal", papel: "chefe", input: 10, output: 5, custoUsd: 0.5, turnos: 1 };
  custo({ ...turno, modelo: "a", cacheRead: 100, cacheWrite: 20, fonte: "provider" });
  custo({ ...turno, modelo: "b" });
  const [a, b] = ["a", "b"].map((x) => s.srv.ajustes.metricas.listarExecucoes({ projeto: p.id }).find((e) => e.modelo === x)!);
  assert.deepEqual([a.tokensInput, a.cacheRead, a.cacheWrite, a.fonteCusto, a.custoProvedor], [130, 100, 20, "provider", 0.5]);
  assert.equal(b.fonteCusto, "demo");
});

test("o Chefe sai com o modelo dele nos cinco níveis", async () => {
  const pedidos: AgentDriverSpec[] = [];
  const cfg = loadConfig();
  const { m, criar } = gerente({
    makeLlm: () => {
      const llm = new Llm(cfg, "demo");
      const original = llm.agentDriver.bind(llm);
      llm.agentDriver = (spec) => { pedidos.push(spec); return original(spec); };
      Object.defineProperty(llm, "mode", { value: "live" });
      return llm;
    },
  });
  const pid = criar("Loja");
  const host = anfitriao(m, pid);
  host.modeloDoChefe = () => ({ modelo: "google/gemini-4-carbon", esforco: "high" });
  for (const n of NIVEIS) {
    host.nivel = () => n;
    m.send(pid, `oi no ${n}`);
    await ate(() => !conversasDe(m).ocupada(pid), "fim da mensagem");
  }
  await m.close();
  assert.deepEqual(pedidos.map((p) => [p.modelo, p.reasoning]), NIVEIS.map(() => ["google/gemini-4-carbon", "high"]));
});

// ---------------------------------------------------------------- limite do mês

test("limite atingido: chat, bancada, chat global e cartão dão 409 com código, o cartão continua aberto, e subir o limite religa", async (t) => {
  const s = await servidor(t);
  const [p, b] = [await s.criar(), await s.criar({ modo: "bancadas", benches: ["api"] })];
  const projetos = new ProjectStore(s.dbPath);
  t.after(() => projetos.close());
  const pergunta: ProjectMessage = { id: "q1", from: "ai", t: "A ou B?", ts: Date.now(), ask: { q: "A ou B?", opts: ["A", "B"], picked: null, kind: "question", ref: "q1", pending: true } };
  projetos.saveMessage(p.id, pergunta);
  const menu = projetos.messages(b.id).find((m) => m.ask?.kind === "menu")!;
  const [noProjeto, noGlobal] = [await s.ouvir(`/api/projects/${p.id}/events`), await s.ouvir("/api/global/events")];
  s.gastar(30);
  for (const [url, corpo] of [
    [`/api/projects/${p.id}/messages`, { text: "oi" }],
    [`/api/projects/${b.id}/messages`, { text: "oi" }],
    [`/api/projects/${b.id}/benches/api/start`, {}],
    ["/api/global/messages", { text: "oi" }],
    [`/api/projects/${p.id}/decision`, { messageId: "q1", answer: "A" }],
    [`/api/projects/${b.id}/decision`, { messageId: menu.id, answer: menu.ask!.opts[0] }],
  ] as const) {
    const r = await s.call("POST", url, corpo);
    assert.deepEqual([r.status, r.body.codigo], [409, "limite-mensal"], `${url} ${r.texto}`);
  }
  assert.equal(projetos.getMessage(p.id, "q1")!.ask!.picked, null);
  assert.equal(projetos.getMessage(b.id, menu.id)!.ask!.picked, null);
  assert.deepEqual((await s.call("GET", "/api/global")).body.messages, [], "a pergunta recusada não fica no chat global");
  const cheio = (await s.call("GET", "/api/usage/mes")).body;
  assert.deepEqual([cheio.atingido, cheio.gastoUsd, cheio.limiteUsd, cheio.simulado], [true, 30, 30, true]);

  const r = await s.call("PUT", "/api/settings/models", { limites: { mensalUsd: 100 } });
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.body.limites.mensalUsd, 100);
  for (const eventos of [noProjeto, noGlobal]) {
    const e = await ate(() => eventos.find((x) => x.type === "uso-mes"), "evento uso-mes");
    assert.deepEqual([e.atingido, e.limiteUsd, e.gastoUsd], [false, 100, 30]);
    assert.ok(e.ts > 0 && e.seq === undefined, "tem hora e não fica no histórico");
  }
  assert.equal((await s.call("POST", `/api/projects/${p.id}/decision`, { messageId: "q1", answer: "A" })).status, 200);
});

test("Configurações por HTTP: limite de 1 a 10.000, null volta a 30, e o modelo do Chefe vai e volta", async (t) => {
  const s = await servidor(t);
  const por = (corpo: object) => s.call("PUT", "/api/settings/models", corpo);
  for (const ruim of [0, 10_001, "30"]) assert.equal((await por({ limites: { mensalUsd: ruim } })).status, 400, String(ruim));
  assert.equal((await por({ limites: { mensalUsd: 12.5 } })).body.limites.mensalUsd, 12.5);
  assert.equal((await por({ limites: { mensalUsd: null } })).body.limites.mensalUsd, 30);
  assert.equal((await por({ conversa: { chefe: { modelo: "nao/existe" } } })).status, 400);
  const v = (await s.call("GET", "/api/settings")).body;
  const outro = v.modelos.catalogo?.find((m: { id: string }) => m.id !== "google/gemini-4-carbon")?.id ?? v.catalogo?.[0]?.id;
  if (outro) {
    assert.equal((await por({ conversa: { chefe: { modelo: outro, esforco: "low" } } })).status, 200);
    assert.deepEqual(s.srv.ajustes.modeloDoChefe(), { modelo: outro, esforco: "low" });
  }
  assert.equal((await por({ conversa: { chefe: null } })).status, 200);
  assert.deepEqual(s.srv.ajustes.modeloDoChefe(), { modelo: "google/gemini-4-carbon", esforco: "high" });
});

test("sem modelo para o Chefe: 409 com código, antes de gravar qualquer coisa", async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  t.mock.method(s.srv.ajustes, "modeloDoChefe", () => ({ papel: "chefe", motivo: "Escolha um modelo em Configurações, Modelos." }));
  const r = await s.call("POST", `/api/projects/${p.id}/messages`, { text: "oi" });
  assert.deepEqual([r.status, r.body.codigo], [409, "sem-modelo"]);
  assert.ok(!(await s.call("GET", `/api/projects/${p.id}`)).body.messages.some((m: ProjectMessage) => m.from === "me"));
});

test("80% pelo chat global: uma mensagem nele e uma em cada projeto aberto, uma vez só", async () => {
  const { m, mes, projects, criar } = gerente({ limite: 10 });
  const [aberto, fechado] = [criar("Aberto"), criar("Fechado")];
  m.subscribe(aberto, () => {});
  const avisos = (id: string) => projects.messages(id).filter((x) => /do limite do mês|limite do mês acabou/.test(x.t));
  mes.registrar({ usd: 7.9, agente: "Chat global", modelo: "x" });
  assert.equal(avisos("$global").length, 0);
  mes.registrar({ usd: 0.2, agente: "Chat global", modelo: "x" });
  mes.registrar({ usd: 0.2, agente: "Chat global", modelo: "x" });
  assert.deepEqual([avisos("$global").length, avisos(aberto).length, avisos(fechado).length], [1, 1, 0]);
  assert.match(avisos(aberto)[0].t, /81% do limite do mês: US\$ 8\.10 de US\$ 10\.00 \(gasto simulado/);
  assert.equal(avisos(aberto)[0].system, true);
  await m.close();
});

test("80% por um projeto: a mensagem fica só nele; projeto que não existe mais avisa no chat global", async () => {
  const a = gerente({ limite: 10 });
  const [um, outro] = [a.criar("Um"), a.criar("Outro")];
  a.m.subscribe(outro, () => {});
  a.mes.registrar({ usd: 10, agente: "chefe", modelo: "x", projeto: um });
  const n = (g: ReturnType<typeof gerente>, id: string) => g.projects.messages(id).filter((x) => /limite do mês/.test(x.t)).length;
  assert.deepEqual([n(a, um), n(a, outro), n(a, "$global")], [1, 0, 0]);
  assert.match(a.projects.messages(um).at(-1)!.t, /O limite do mês acabou/);
  await a.m.close();
  const b = gerente({ limite: 10 });
  b.mes.registrar({ usd: 9, agente: "chefe", modelo: "x", projeto: "p-excluido" });
  assert.equal(n(b, "$global"), 1);
  await b.m.close();
});

test("uso-mes: no máximo um por segundo, e o último valor sempre chega; fechado, mais nada", async () => {
  const { m, mes, criar } = gerente({ limite: 1000 });
  const pid = criar("Loja");
  const usos: Evento[] = [];
  m.subscribe(pid, (e) => { if (e.type === "uso-mes") usos.push(e as Evento); });
  const t0 = Date.now();
  for (let i = 0; i < 20; i++) mes.registrar({ usd: 1, agente: "a", modelo: "x" });
  assert.ok(Date.now() - t0 > 900 || usos.length === 1, `${usos.length} eventos de uma vez`);
  const ultimo = await ate(() => usos.find((u) => u.gastoUsd === 20), "o último valor");
  assert.ok(ultimo.ts - usos[0].ts >= 990, "respeitou o ritmo");
  const antes = usos.length;
  mes.registrar({ usd: 1, agente: "a", modelo: "x" });
  await m.close();
  await pausa(1100);
  assert.equal(usos.length, antes);
});

test("gasto da sessão de um projeto entra na conta do mês com o projeto; o da sessão principal, sem", async (t) => {
  const s = await servidor(t);
  const p = await s.criar({ modo: "bancadas" });
  assert.equal((await s.call("POST", `/api/projects/${p.id}/messages`, { text: "oi, como está o projeto?" })).status, 202);
  assert.equal((await s.call("POST", "/api/message", { text: "oi" })).status, 202);
  const donos = await ate(() => {
    const ds = s.banco((db) => db.prepare("SELECT DISTINCT projeto, simulado FROM gastos_mes ORDER BY projeto").all());
    return ds.length >= 2 && ds;
  }, "os dois gastos");
  assert.deepEqual(donos.map((d) => [d.projeto, d.simulado]), [[null, 1], [p.id, 1]]);
});

test("semente: soma o mês desde o dia 1 em duas linhas, sem o modo demo", () => {
  const ms = new MetricStore(":memory:");
  const base: Medicao = { run: "", ts: 0, origem: "chat", projeto: "p", modelo: "x", custo: 1, sucesso: true, turnos: 1, status: "done", tecnicas: [] };
  const linhas: Partial<Medicao>[] = [
    { ts: 200, custo: 1, fonteCusto: "provider" }, { ts: 201, custo: 2, fonteCusto: "table" }, { ts: 202, custo: 4, fonteCusto: "catalog" },
    { ts: 203, custo: 8 }, { ts: 204, custo: 16, fonteCusto: "demo" }, { ts: 99, custo: 32, fonteCusto: "provider" },
  ];
  linhas.forEach((l, i) => ms.registrar({ ...base, run: `r${i}`, ...l }));
  assert.deepEqual(gastoAnterior(ms, 100), [{ usd: 7, agente: "antes do limite mensal" }, { usd: 8, agente: "antes do limite mensal, origem não registrada" }]);
  assert.deepEqual(gastoAnterior(ms, 1000), []);
  ms.close();
});

const CHAVES = ["OPENROUTER_API_KEY", "ARMES_OPENROUTER_KEY", "ARMES_MODE", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"];

test("subir sem chave e mandar a chave troca a conta simulada pela real na hora; a chave não aparece em lugar nenhum", async (t) => {
  const salvas = CHAVES.map((k) => [k, process.env[k]] as const);
  for (const k of CHAVES) delete process.env[k];
  t.after(() => { for (const [k, v] of salvas) if (v !== undefined) process.env[k] = v; });
  const s = await servidor(t, { mode: null });
  const p = await s.criar();
  const eventos = await s.ouvir(`/api/projects/${p.id}/events`);
  s.gastar(2);
  s.gastar(5, { simulado: false });
  const uso = async () => { const u = (await s.call("GET", "/api/usage/mes")).body; return [u.simulado, u.gastoUsd]; };
  assert.deepEqual(await uso(), [true, 2]);
  // montada aqui para nenhum leitor de segredos confundir com uma de verdade
  const chave = ["sk", "or", "v1", "teste0".repeat(8)].join("-");
  const respostas = [await s.call("POST", "/api/config/key", { key: chave })];
  assert.equal(respostas[0].status, 200);
  assert.deepEqual(await uso(), [false, 5]);
  await ate(() => eventos.find((e) => e.type === "uso-mes" && e.simulado === false), "a tela troca sem esperar um gasto");
  for (const url of [`/api/projects/${p.id}`, "/api/settings", "/api/usage/mes", "/api/health", "/api/global", `/api/projects/${p.id}/trabalhos/x`]) respostas.push(await s.call("GET", url));
  assert.equal((await s.call("DELETE", "/api/config/key")).status, 200);
  assert.deepEqual(await uso(), [true, 2]);
  await ate(() => eventos.filter((e) => e.type === "uso-mes").at(-1)?.simulado === true, "e volta para a simulada");
  assert.ok(![...respostas.map((r) => r.texto), JSON.stringify(eventos)].some((x) => x.includes(chave)));
  await s.fechar();
  for (const f of readdirSync(s.raiz, { withFileTypes: true })) if (f.isFile()) assert.ok(!readFileSync(join(s.raiz, f.name)).includes(chave), f.name);
});

// ---------------------------------------------------------------- trabalhos

test("app reaberto: o primeiro GET retoma os trabalhos que esperam, uma vez; sem nada esperando, a conversa nem é criada", async (t) => {
  const a = await servidor(t);
  const [com, sem] = [await a.criar(), await a.criar()];
  await a.fechar();
  guardar(a.dbPath, trabalho(com.id));
  guardar(a.dbPath, trabalho(com.id, { id: "t2", estado: "rodando", criado: 2 }));
  guardar(a.dbPath, trabalho(sem.id, { id: "t3", estado: "concluido" }));
  const retomar = t.mock.method(Conversa.prototype, "retomar", () => {});
  const b = await servidor(t, { raiz: a.raiz });
  for (let i = 0; i < 2; i++) for (const p of [com, sem]) assert.equal((await b.call("GET", `/api/projects/${p.id}`)).status, 200);
  assert.equal(retomar.mock.callCount(), 1);
  assert.equal(conversasDe(b.srv.projects).estado(sem.id), undefined);
  const t2 = (await b.call("GET", `/api/projects/${com.id}/trabalhos/t2`)).body;
  assert.deepEqual([t2.estado, t2.interrompido], ["parado", true]);
  assert.ok(!("ctx" in t2) && !JSON.stringify(t2).includes("segredo do laço"));
});

test("app reaberto: o primeiro GET já traz o cartão que esperava, e o segundo não duplica", async (t) => {
  const a = await servidor(t);
  const p = await a.criar();
  await a.fechar();
  guardar(a.dbPath, trabalho(p.id, { cartao: { id: "c1", q: "A ou B?", opts: ["A", "B"], kind: "question", livre: true, texto: "A ou B?" } }));
  const b = await servidor(t, { raiz: a.raiz });
  const abertos = async () => (await b.call("GET", `/api/projects/${p.id}`)).body.messages.filter((m: ProjectMessage) => m.ask && !m.ask.picked).map((m: ProjectMessage) => m.ask!.q);
  assert.deepEqual(await abertos(), ["A ou B?"]);
  assert.deepEqual(await abertos(), ["A ou B?"]);
});

test("ação de trabalho: 400, 404 e 409 com o motivo; aceita, os botões antigos saem da mensagem; sem saldo, só o que gasta é recusado", async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  guardar(s.dbPath, trabalho(p.id, { estado: "esperando_limite" }));
  const projetos = new ProjectStore(s.dbPath);
  t.after(() => projetos.close());
  const acoes = [{ acao: "continuar" as const, rotulo: "Continuar", precisaDeSaldo: true }];
  const comBotoes = () => projetos.saveMessage(p.id, { id: "r1", from: "ai", t: "Parei.", ts: 1, trabalho: "t1", acoes });
  const botoes = () => projetos.getMessage(p.id, "r1")!.acoes;
  comBotoes();
  const agir = (corpo: object, tid = "t1") => s.call("POST", `/api/projects/${p.id}/trabalhos/${tid}/acao`, corpo);
  assert.equal((await agir({ acao: "voar" })).status, 400);
  assert.equal((await agir({ acao: "continuar", texto: 3 })).status, 400);
  assert.equal((await agir({ acao: "continuar" }, "t9")).status, 404);
  assert.equal((await s.call("GET", `/api/projects/${p.id}/trabalhos/t9`)).status, 404);

  let resposta: ReturnType<Conversa["agir"]> = { ok: false, motivo: "este trabalho já terminou" };
  const feitas = t.mock.method(Conversa.prototype, "agir", () => resposta);
  const recusada = await agir({ acao: "revisar-diff" });
  assert.deepEqual([recusada.status, recusada.body.error], [409, "este trabalho já terminou"]);
  assert.deepEqual(botoes(), acoes, "recusada, os botões ficam");

  s.gastar(30);
  const semSaldo = await agir({ acao: "continuar" });
  assert.deepEqual([semSaldo.status, semSaldo.body.codigo], [409, "limite-mensal"]);
  assert.equal(feitas.mock.callCount(), 1, "sem saldo, a conversa nem é chamada");
  assert.deepEqual(botoes(), acoes);
  resposta = { ok: true };
  assert.equal((await agir({ acao: "parar" })).status, 200, "parar não gasta");
  assert.equal(botoes(), undefined);

  comBotoes();
  await s.call("PUT", "/api/settings/models", { limites: { mensalUsd: 100 } });
  const ok = await agir({ acao: "continuar", texto: " siga " });
  assert.deepEqual([ok.status, ok.body], [200, { ok: true }]);
  assert.deepEqual(feitas.mock.calls.at(-1)!.arguments, ["t1", "continuar", { texto: "siga" }]);
  assert.equal(botoes(), undefined);
});

test("mensagem da conversa: nível, recibo, botões e o limite do cartão chegam à tela", async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  const h = anfitriao(s.srv.projects, p.id);
  const recibo = { trabalho: "t1", nivel: "medio" as Nivel, estado: "concluido" as const, agentes: [], custoUsd: 0.1, tempoAtivoMs: 10, arquivos: 1, itens: [] };
  const limite = { qual: "turnos" as const, uso: "60 de 60 turnos", subirPara: "alto" as Nivel };
  h.mensagem({ id: "m1", from: "me", t: "faça", nivel: "medio", soNesta: true });
  h.mensagem({ id: "m2", from: "ai", t: "Pronto.", trabalho: "t1", recibo, acoes: [{ acao: "revisar-diff", rotulo: "Revisar este diff" }] });
  h.mensagem({ id: "m3", from: "ai", t: "Parei.", ask: { id: "m3", q: "E agora?", opts: ["Continuar", "Parar"], kind: "limite", texto: "x", limite } });
  h.evento({ type: "trabalho", id: "t1", nivel: "medio", etapa: "fazer", estado: "rodando", custoUsd: 0, turnos: 1, tempoAtivoMs: 0 });
  const ms = (await s.call("GET", `/api/projects/${p.id}`)).body.messages as ProjectMessage[];
  const de = (id: string) => ms.find((m) => m.id === id)!;
  assert.deepEqual([de("m1").nivel, de("m1").soNesta], ["medio", true]);
  assert.deepEqual([de("m2").trabalho, de("m2").recibo, de("m2").acoes?.[0].acao], ["t1", recibo, "revisar-diff"]);
  assert.deepEqual([de("m3").ask!.kind, de("m3").ask!.limite], ["limite", limite]);
});

test("decisão com marcados: a lista de ids chega à conversa; outra coisa dá 400", async (t) => {
  const s = await servidor(t);
  const p = await s.criar();
  const h = anfitriao(s.srv.projects, p.id);
  h.mensagem({ id: "c1", from: "ai", t: "Plano", ask: { id: "c1", q: "Aprovar?", opts: ["Aprovar", "Parar"], kind: "plano", texto: "x" } });
  const responder = t.mock.method(Conversa.prototype, "responder", () => true);
  const decidir = (marcados: unknown) => s.call("POST", `/api/projects/${p.id}/decision`, { messageId: "c1", answer: "Aprovar", marcados });
  assert.equal((await decidir("P1")).status, 400);
  assert.equal((await decidir([1])).status, 400);
  assert.equal(responder.mock.callCount(), 0);
  assert.equal((await decidir(["planejador", "revisor-codigo"])).status, 200);
  assert.deepEqual(responder.mock.calls[0].arguments, ["c1", ["Aprovar"], "", { marcados: ["planejador", "revisor-codigo"] }]);
});

// ---------------------------------------------------------------- encerramento

test("excluir com processo vivo na pasta: espera fechar, apaga a pasta e o que é do projeto no banco", async (t) => {
  const s = await servidor(t);
  const [p, outro] = [await s.criar(), await s.criar()];
  const db = anfitriao(s.srv.projects, p.id).bancoDeProcessos!;
  const processos = new Processos({ projeto: p.id, db });
  t.after(() => processos.pararTodos());
  const { id } = processos.iniciar(`"${process.execPath.replaceAll("\\", "/")}" -e "console.log('no ar'); setTimeout(() => {}, 60000)"`, { cwd: p.dir });
  let saida = "";
  await ate(() => (saida += processos.ver(id).saida).includes("no ar"), "processo no ar");
  t.mock.method(Conversa.prototype, "fechar", () => processos.pararTodos());
  db.prepare("INSERT OR IGNORE INTO conversa_processos (pid, inicio, projeto, comando) VALUES (999999999, '1', ?, 'sobra')").run(p.id);
  guardar(s.dbPath, trabalho(p.id, { estado: "concluido" }));
  guardar(s.dbPath, trabalho(outro.id, { id: "t2", estado: "concluido" }));
  const r = await s.call("POST", `/api/projects/${p.id}/excluir`, { confirmar: "Loja" });
  assert.equal(r.status, 200, r.texto);
  assert.ok(!existsSync(p.dir));
  assert.deepEqual(db.prepare("SELECT id FROM conversa_trabalhos").all().map((x) => x.id), ["t2"]);
  assert.deepEqual(db.prepare("SELECT * FROM conversa_processos WHERE projeto = ?").all(p.id), []);
  assert.equal((await s.call("GET", `/api/projects/${p.id}/trabalhos/t1`)).status, 404);
});

test("arquivar chama fechar e não espera; fechar o servidor espera as conversas", async (t) => {
  const s = await servidor(t);
  const [p, q] = [await s.criar(), await s.criar()];
  for (const x of [p, q]) anfitriao(s.srv.projects, x.id);
  const soltar: (() => void)[] = [];
  const fechar = t.mock.method(Conversa.prototype, "fechar", () => new Promise<void>((ok) => soltar.push(ok)));
  assert.equal((await s.call("DELETE", `/api/projects/${p.id}`)).body.archived, true, "responde com o fechar ainda pendente");
  assert.equal(fechar.mock.callCount(), 1);
  soltar.pop()!();
  let saiu = false;
  const fim = s.fechar().then(() => { saiu = true; });
  await ate(() => fechar.mock.callCount() >= 3, "fechar das duas conversas");
  await pausa(50);
  assert.equal(saiu, false);
  for (const f of soltar) f();
  await fim;
});

test("subida: a anotação de um processo que não existe mais sai do banco", async (t) => {
  const a = await servidor(t);
  await a.fechar();
  a.banco((db) => db.prepare("INSERT INTO conversa_processos (pid, inicio, projeto, comando) VALUES (999999999, '1', 'p', 'servidor')").run());
  const b = await servidor(t, { raiz: a.raiz });
  assert.deepEqual(b.banco((db) => db.prepare("SELECT * FROM conversa_processos").all()), []);
});

test("núcleo com níveis se anuncia em /api/versao", async (t) => {
  const s = await servidor(t);
  assert.ok((await s.call("GET", "/api/versao")).body.recursos.includes("niveis"));
});

// ---------------------------------------------------------------- respostas de cartão que começam gasto

/** Gerente com um projeto em bancadas, e a conta que o teste enche quando quiser. */
function emBancadas(extra: object) {
  const g = gerente({ limite: 10 });
  const pid = g.criar("Loja", { modo: "bancadas", ...extra });
  const responder = (messageId: string, answer: string, texto?: string) => g.m.decide(pid, { messageId, answer, ...(texto ? { texto } : {}) });
  const aberto = (id: string) => g.projects.getMessage(pid, id)!.ask!.picked === null;
  const encher = () => g.mes.registrar({ usd: 10, agente: "teste", modelo: "x" });
  return { ...g, pid, responder, aberto, encher };
}

test("plano esperando aprovação e mês no limite: aprovar e refazer dão 409 e o cartão continua aberto; subindo o limite, aprova", async () => {
  const g = emBancadas({ benches: ["api"], permissionMode: "default" });
  g.m.send(g.pid, "Implemente a página inicial do projeto");
  const card = await ate(() => g.projects.messages(g.pid).find((x) => x.ask?.kind === "approval" && !x.ask.picked), "cartão do plano");
  g.encher();
  const recusa = { status: 409, codigo: "limite-mensal" };
  assert.throws(() => g.responder(card.id, "Aprovar"), recusa);
  assert.throws(() => g.responder(card.id, "Pedir ajuste", "troque o título"), recusa);
  assert.ok(g.aberto(card.id));
  g.conta.limite = 100;
  g.responder(card.id, "Aprovar");
  assert.ok(!g.aberto(card.id));
  // a aprovação começou a execução: parada aqui para o pedido de permissão dela não segurar o processo
  g.m.stop(g.pid);
  await g.m.close();
});

test("fase de bancada e mês no limite: só a aprovação que encerra passa, também com fases puladas", async () => {
  const g = emBancadas({ benches: ["front-end"] });
  const linha = g.projects.benches(g.pid).find((x) => x.id === "front-end")!;
  const puladas = ["referencias", "design-system", "animacoes", "fluxo", "resumo"];
  const cartao = (id: string, fase: string, aprovadas: string[]) => {
    linha.fase = { atual: fase, aprovadas: [...aprovadas], puladas: [...puladas], tarefas: [] };
    linha.state = "waiting";
    g.projects.saveBench(g.pid, 0, linha);
    g.projects.saveMessage(g.pid, { id, from: "ai", t: "Aprovar?", ts: 1, bench: "front-end", ask: { q: "Aprovar?", opts: ["Aprovar e seguir", "Pedir ajuste"], picked: null, kind: "phase", bench: "front-end", fase, ref: id, pending: true } });
    return id;
  };
  g.encher();
  const recusa = { status: 409, codigo: "limite-mensal" };
  const meio = cartao("f1", "layout", []);
  assert.throws(() => g.responder(meio, "Aprovar e seguir"), recusa, "aprovar começa a fase seguinte");
  assert.ok(g.aberto(meio));
  const fim = cartao("f2", "detalhes", ["layout", "elementos", "animacoes-ui"]);
  assert.throws(() => g.responder(fim, "Pedir ajuste"), recusa);
  assert.ok(g.aberto(fim));
  g.responder(fim, "Aprovar e seguir");
  assert.ok(!g.aberto(fim));
  await g.m.close();
});

test("sem chave, responder cartão que começa execução dá 409 e nada é simulado; Parar continua valendo", async (t) => {
  const salvas = CHAVES.map((k) => [k, process.env[k]] as const);
  for (const k of CHAVES) delete process.env[k];
  t.after(() => { for (const [k, v] of salvas) if (v !== undefined) process.env[k] = v; });
  const a = await servidor(t, { mode: null });
  const p = await a.criar();
  await a.fechar();
  guardar(a.dbPath, trabalho(p.id, { estado: "esperando_resposta", limite: "turnos", cartao: { id: "c1", q: "Como seguimos?", opts: ["Continuar", "Parar"], kind: "limite", texto: "x" } }));
  guardar(a.dbPath, trabalho(p.id, { id: "t2", criado: 2, cartao: { id: "c2", q: "A ou B?", opts: ["A", "B"], kind: "question", livre: true, texto: "A ou B?" } }));
  const s = await servidor(t, { raiz: a.raiz, mode: null });
  await s.call("GET", `/api/projects/${p.id}`);
  const decidir = (messageId: string, answer: string) => s.call("POST", `/api/projects/${p.id}/decision`, { messageId, answer });
  for (const [id, answer] of [["c1", "Continuar"], ["c2", "A"]]) {
    const r = await decidir(id, answer);
    assert.equal(r.status, 409, `${id} ${r.texto}`);
    assert.match(r.body.error, /chave/);
  }
  const abertos = (await s.call("GET", `/api/projects/${p.id}`)).body.messages.filter((m: ProjectMessage) => m.ask && !m.ask.picked).map((m: ProjectMessage) => m.id);
  assert.deepEqual(abertos, ["c1", "c2"]);
  assert.equal(s.banco((db) => db.prepare("SELECT COUNT(*) AS n FROM gastos_mes").get()!.n), 0);
  assert.equal((await decidir("c1", "Parar")).status, 200);
});

test("restaurar uma foto espera a conversa fechar antes de mexer na pasta", async (t) => {
  const passos: string[] = [];
  const snapshot = {
    create: async () => { passos.push("foto"); return { ok: true as const, id: "antes", label: "antes" }; },
    restore: async () => { passos.push("restaura"); return { ok: true as const }; },
    sameTree: async () => true,
  };
  const g = gerente({ snapshot: snapshot as unknown as ProjectManagerOptions["snapshot"] });
  const pid = g.criar("Loja", { modo: "bancadas", benches: ["api"] });
  const linha = g.projects.benches(pid).find((x) => x.id === "api")!;
  linha.snapshots = [{ id: "s1", label: "v1", at: 1 }];
  g.projects.saveBench(pid, 0, linha);
  anfitriao(g.m, pid);
  let soltar = () => {};
  const fechar = t.mock.method(Conversa.prototype, "fechar", () => new Promise<void>((ok) => (soltar = ok)));
  const fim = g.m.restoreBench(pid, "api", "s1");
  await ate(() => fechar.mock.callCount() === 1, "fechar");
  await pausa(50);
  assert.deepEqual(passos, []);
  soltar();
  await fim;
  assert.deepEqual(passos, ["foto", "restaura"]);
  fechar.mock.restore();
  await g.m.close();
});

test("subida num banco sem a conta do mês: o gasto já medido no mês entra nela, sem o do modo demo", async (t) => {
  const a = await servidor(t);
  const medir = (run: string, custo: number, fonteCusto: Medicao["fonteCusto"]) => a.srv.ajustes.metricas.registrar({ run, ts: Date.now(), origem: "chat", projeto: "p", modelo: "x", custo, fonteCusto, sucesso: true, turnos: 1, status: "done", tecnicas: [] });
  medir("r1", 3, "provider");
  medir("r2", 5, "demo");
  await a.fechar();
  a.banco((db) => db.exec("DROP TABLE gastos_mes"));
  const b = await servidor(t, { raiz: a.raiz });
  assert.deepEqual(b.banco((db) => db.prepare("SELECT agente, usd, simulado FROM gastos_mes").all().map((r) => [r.agente, r.usd, r.simulado])), [["antes do limite mensal", 3, 0]]);
});
