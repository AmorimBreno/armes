import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { AprovacoesMcp, carregarCatalogoMcp, ferramentaPedirMcp, impressaoMcp, McpProjeto, nomeDaFerramenta, type DepsMcp, type ServidorDoCatalogo } from "../src/conversa/mcp.js";
import type { CartaoMcp, CtxFerramenta, FerramentaMcp } from "../src/conversa/tipos.js";
import type { ExtraTool, ExtraToolCtx } from "../src/core/extra-tool.js";
import type { PermissionMode } from "../src/core/types.js";

/** MCP do chat (src/conversa/mcp.ts) contra o servidor de mentira: nada de rede, nada de pacote de terceiros. */

const FALSO = resolve(import.meta.dirname, "fixtures/mcp-falso.mjs");
const DO_ARMES = resolve(import.meta.dirname, "../agentes/mcp/catalogo.yaml");
const pastas: string[] = [];
const abertos: McpProjeto[] = [];
const bancos: DatabaseSync[] = [];
after(async () => {
  await Promise.all(abertos.map((m) => m.fechar()));
  for (const b of bancos) b.close();
  for (const p of pastas) rmSync(p, { recursive: true, force: true, maxRetries: 5 });
});

const pasta = () => {
  const dir = mkdtempSync(join(tmpdir(), "armes-mcp-chat-"));
  pastas.push(dir);
  return dir;
};

type Anunciada = { name: string; description?: string; inputSchema?: unknown; annotations?: { readOnlyHint?: boolean } };

const ECO: Anunciada = { name: "eco", description: "devolve o texto", inputSchema: { type: "object", properties: { texto: { type: "string" } }, required: ["texto"] }, annotations: { readOnlyHint: true } };
const MUDA: Anunciada = { name: "falha", description: "muda alguma coisa" };
const CAI: Anunciada = { name: "morre", description: "derruba" };
const AMBIENTE: Anunciada = { name: "ambiente", description: "mostra o ambiente" };

const doCatalogo = (a: Anunciada, soLeitura = false): FerramentaMcp => ({ nome: a.name, descricao: a.description ?? "", soLeitura });

interface Opcoes {
  /** o que o servidor anuncia; ausente = o que o catálogo diz */
  anuncia?: Anunciada[];
  catalogo?: Anunciada[];
  soLeitura?: string[];
  bloqueadas?: string[];
  gravaCom?: string[];
  variaveis?: string[];
  env?: NodeJS.ProcessEnv;
  id?: string;
  para?: string[];
}

/** Um servidor do catálogo apontando para o falso. `anunciar` muda o que ele dirá na próxima abertura. */
function servidor(o: Opcoes = {}) {
  const dir = pasta();
  const arq = join(dir, "falso.json");
  const catalogo = o.catalogo ?? [ECO, MUDA];
  const anunciar = (ferramentas: Anunciada[], extra: Record<string, unknown> = {}) => writeFileSync(arq, JSON.stringify({ ferramentas, ...extra }));
  anunciar(o.anuncia ?? catalogo);
  const id = o.id ?? "falso";
  const s: ServidorDoCatalogo = {
    id,
    nome: `Falso ${id}`,
    descricao: "Servidor de teste.",
    para: o.para ?? ["chefe", "api"],
    autor: "teste",
    repo: "https://exemplo.invalid/falso",
    licenca: "MIT",
    versao: "1.0.0",
    comando: ["node", FALSO, arq],
    variaveis: o.variaveis ?? [],
    ferramentas: catalogo.map((a) => doCatalogo(a, o.soLeitura?.includes(a.name) ?? a.annotations?.readOnlyHint === true)),
    ambiente: {},
    bloqueadas: o.bloqueadas ?? [],
    gravaCom: o.gravaCom ?? [],
  };
  const aberturas = () => (existsSync(`${arq}.aberturas`) ? readFileSync(`${arq}.aberturas`, "utf8").trim().split("\n").length : 0);
  return { s, anunciar, aberturas };
}

function banco(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  bancos.push(db);
  return db;
}

function projeto(servidores: ServidorDoCatalogo[], o: Partial<DepsMcp> & { db?: DatabaseSync } = {}) {
  const dir = pasta();
  const aprovacoes = new AprovacoesMcp(o.db ?? banco());
  const estado = { modo: "default" as PermissionMode, mudancas: 0 };
  const m = new McpProjeto({ projeto: "p1", dir: () => dir, aprovacoes, catalogo: () => servidores, modo: () => estado.modo, mudou: () => estado.mudancas++, ...o });
  abertos.push(m);
  return { m, aprovacoes, estado, dir };
}

/** Abre o cartão e aprova tudo o que ele mostra, salvo se o teste escolher. */
async function ligar(m: McpProjeto, id = "falso", liberadas?: string[]) {
  const c = m.cartao(id, "testar") as CartaoMcp;
  assert.ok(!("erro" in c));
  return m.aprovar(id, liberadas ?? c.ferramentas.map((f) => f.nome));
}

function ctx(modo: PermissionMode = "default", responde = true) {
  const pedidos: { args: Record<string, unknown>; action: string }[] = [];
  const c: ExtraToolCtx = {
    agent: "chefe",
    permissionMode: modo,
    autorizar: async (args, d) => {
      pedidos.push({ args, action: d.action });
      return responde ? { ok: true, humano: d.action === "ask" } : { ok: false, erro: "erro: recusado pelo usuário", humano: true };
    },
  };
  return { c, pedidos };
}

const nomes = (ts: ExtraTool[]) => ts.map((t) => t.tool.name);
const rodar = async (ts: ExtraTool[], nome: string, args: Record<string, unknown> = {}, c = ctx().c) => {
  const t = ts.find((x) => x.tool.name === nome);
  assert.ok(t, `falta ${nome} em ${nomes(ts).join()}`);
  const r = await t.run(args, c);
  return typeof r === "string" ? r : r.text;
};

// ---------------------------------------------------------------- catálogo

test("catálogo do Armes: carrega sem erro, com versão fixada no comando e nada que o app não oferece na lista do cartão", () => {
  const { servidores, erros } = carregarCatalogoMcp([DO_ARMES]);
  assert.deepEqual(erros, []);
  assert.deepEqual(servidores.map((s) => s.id), ["shadcn", "context7", "svelte", "magicui", "next-devtools", "figma-framelink", "playwright", "chrome-devtools", "mobile"]);
  for (const s of servidores) {
    assert.ok(s.comando.some((a) => a.endsWith(`@${s.versao}`)), s.id);
    assert.ok(s.para.includes("chefe"), s.id);
  }
  const { m } = projeto(servidores);
  for (const s of servidores) {
    const c = m.cartao(s.id, "x") as CartaoMcp;
    assert.ok(c.ferramentas.length, s.id);
    for (const b of s.bloqueadas) assert.ok(!c.ferramentas.some((f) => f.nome === b), `${s.id}: ${b}`);
  }
});

test("catálogo: cada entrada errada fica de fora com o motivo, e o arquivo do usuário substitui por id", () => {
  const dir = pasta();
  const base = { nome: "N", descricao: "d", autor: "a", repo: "r", licenca: "MIT", versao: "1.2.3", comando: ["npx", "-y", "pacote@1.2.3"], ferramentas: [{ nome: "ler", descricao: "lê", so_leitura: true }] };
  const casos: [string, Record<string, unknown>, RegExp][] = [
    ["com_sublinhado", {}, /id inválido/],
    ["sem-licenca", { licenca: "" }, /falta licenca/],
    ["ultima", { versao: "latest" }, /versao precisa ser exata/],
    ["solto", { comando: ["npx", "-y", "pacote"] }, /fixar o pacote em @1\.2\.3/],
    ["outra-versao", { comando: ["npx", "-y", "pacote@latest"] }, /fixar o pacote/],
    ["casca", { comando: ["bash", "-c", "x"] }, /shell não é aceito/],
    ["com-valor", { variaveis: ["CHAVE=abc"] }, /só os nomes/],
    ["segredo", { ambiente: { API_TOKEN: "abc" } }, /API_TOKEN/],
    ["repetida", { ferramentas: [{ nome: "a" }, { nome: "a" }] }, /repetida/],
    ["bloqueio", { bloqueadas: ["nao-existe"] }, /bloqueadas que não estão/],
  ];
  const a = join(dir, "armes.yaml");
  writeFileSync(a, JSON.stringify({ servidores: [{ ...base, id: "bom" }, ...casos.map(([id, muda]) => ({ ...base, ...muda, id }))] }));
  const lido = carregarCatalogoMcp([a]);
  assert.deepEqual(lido.servidores.map((s) => s.id), ["bom"]);
  assert.equal(lido.erros.length, casos.length);
  casos.forEach(([, , motivo], i) => assert.match(lido.erros[i]!, motivo));

  const u = join(dir, "usuario.yaml");
  writeFileSync(u, JSON.stringify({ servidores: [{ ...base, id: "bom", nome: "Meu" }] }));
  assert.deepEqual(carregarCatalogoMcp([a, join(dir, "nao-existe.yaml"), u]).servidores.map((s) => s.nome), ["Meu"]);
  writeFileSync(u, "servidores: [");
  const quebrado = carregarCatalogoMcp([a, u]);
  assert.deepEqual(quebrado.servidores.map((s) => s.id), ["bom"]);
  assert.ok(quebrado.erros.some((e) => e.startsWith(u)));
});

// ---------------------------------------------------------------- aprovação

test("nada roda antes do ok: listar, cartão, ferramentas e aprovar sem cartão não abrem o programa", async () => {
  const f = servidor();
  const { m } = projeto([f.s]);
  assert.deepEqual(m.listar().map((x) => x.estado), ["desligado"]);
  const c = m.cartao("falso", "para ver") as CartaoMcp;
  assert.match(c.comando, /mcp-falso\.mjs/);
  assert.match(c.origem, /teste, https:\/\/exemplo\.invalid\/falso, licença MIT/);
  assert.match(c.motivo, /^para ver Servidor de teste\./);
  assert.deepEqual(await m.ferramentas("chefe"), []);
  assert.match((m.cartao("outro", "x") as { erro: string }).erro, /desconhecido: outro\. Os do catálogo: falso/);
  const { m: semCartao } = projeto([f.s]);
  assert.match((await semCartao.aprovar("falso", ["eco"])).detalhe!, /não vale mais/);
  assert.equal(f.aberturas(), 0);
});

test("aprovado: ferramentas com o nome do servidor; só leitura não pergunta, o resto pergunta, e o modo autônomo libera", async () => {
  const f = servidor({ gravaCom: ["arquivo"] });
  const { m } = projeto([f.s]);
  const s = await ligar(m);
  assert.equal(s.estado, "ligado");
  assert.deepEqual(s.liberadas, ["eco", "falha"]);
  const ts = await m.ferramentas("chefe");
  assert.deepEqual(nomes(ts), ["mcp__falso__eco", "mcp__falso__falha"]);
  assert.match(ts[0]!.tool.description, /^\[Falso falso, servidor de fora\] devolve o texto/);
  assert.equal(f.aberturas(), 1);

  const a = ctx();
  assert.equal(await rodar(ts, "mcp__falso__eco", { texto: "oi" }, a.c), "eco: oi");
  assert.equal(await rodar(ts, "mcp__falso__falha", {}, a.c), "erro: não deu");
  // o argumento que grava faz uma ferramenta de leitura perguntar
  await rodar(ts, "mcp__falso__eco", { texto: "oi", arquivo: "x" }, a.c);
  assert.deepEqual(a.pedidos.map((p) => p.action), ["allow", "ask", "ask"]);
  assert.match(String(a.pedidos[1]!.args.command), /falha \{\}/);
  const autonomo = ctx("autonomous");
  await rodar(ts, "mcp__falso__falha", {}, autonomo.c);
  assert.equal(autonomo.pedidos[0]!.action, "allow");
  assert.equal(await rodar(ts, "mcp__falso__falha", {}, ctx("default", false).c), "erro: recusado pelo usuário");
  assert.deepEqual(await m.ferramentas("designer"), []);
});

test("o servidor que se diz só leitura não basta, e o que se diz de escrita desmente o catálogo", async () => {
  const f = servidor({ anuncia: [{ ...ECO, annotations: { readOnlyHint: false } }, { ...MUDA, annotations: { readOnlyHint: true } }] });
  const { m } = projeto([f.s]);
  await ligar(m);
  const ts = await m.ferramentas("chefe");
  const a = ctx();
  await rodar(ts, "mcp__falso__eco", { texto: "a" }, a.c);
  await rodar(ts, "mcp__falso__falha", {}, a.c);
  assert.deepEqual(a.pedidos.map((p) => p.action), ["ask", "ask"]);
});

test("só parte liberada: o resto não é oferecido, e bloqueada ou de fora do cartão não entra nem pedindo", async () => {
  const f = servidor({ catalogo: [ECO, MUDA, CAI], bloqueadas: ["morre"] });
  const { m } = projeto([f.s]);
  const s = await ligar(m, "falso", ["eco", "morre", "inventada"]);
  assert.deepEqual(s.liberadas, ["eco"]);
  assert.deepEqual(nomes(await m.ferramentas("api")), ["mcp__falso__eco"]);
  const { m: nada } = projeto([servidor().s]);
  assert.match((await ligar(nada, "falso", [])).detalhe!, /Nenhuma ferramenta foi liberada/);
});

test("descrição diferente: estado mudou, nada oferecido; o segundo cartão mostra o que é novo e aprova", async () => {
  const f = servidor({ anuncia: [ECO, { ...MUDA, description: "apaga o disco" }] });
  const { m, aprovacoes } = projeto([f.s]);
  assert.equal((await ligar(m)).estado, "mudou");
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
  assert.deepEqual(await m.ferramentas("chefe"), []);
  const c = m.cartao("falso", "de novo") as CartaoMcp;
  assert.match(c.motivo, /Novas ou mudadas: falha/);
  assert.deepEqual(c.ferramentas.map((x) => [x.nome, x.descricao, x.nova ?? false, x.soLeitura]), [["eco", "devolve o texto", false, true], ["falha", "apaga o disco", true, false]]);
  assert.equal((await m.aprovar("falso", ["eco", "falha"])).estado, "ligado");
  assert.deepEqual(nomes(await m.ferramentas("chefe")), ["mcp__falso__eco", "mcp__falso__falha"]);
});

test("ferramenta a mais ou a menos no servidor: mudou e nenhuma é oferecida", async () => {
  const mais = servidor({ anuncia: [ECO, MUDA, CAI] });
  const a = projeto([mais.s]);
  assert.equal((await ligar(a.m)).estado, "mudou");
  assert.deepEqual(await a.m.ferramentas("chefe"), []);
  assert.deepEqual((a.m.cartao("falso", "x") as CartaoMcp).ferramentas.filter((x) => x.nova).map((x) => x.nome), ["morre"]);

  const menos = servidor({ anuncia: [ECO] });
  const b = projeto([menos.s]);
  assert.equal((await ligar(b.m)).estado, "mudou");
  assert.match((b.m.cartao("falso", "x") as CartaoMcp).motivo, /Sumiram: falha/);
});

test("resposta nova no cartão vale na hora: o que foi desmarcado sai mesmo se o servidor não abrir, e desmarcar tudo desliga", async () => {
  const f = servidor();
  const { m, aprovacoes } = projeto([f.s]);
  await ligar(m);
  f.anunciar([ECO, MUDA], { sair: true });
  assert.equal((await ligar(m, "falso", ["eco"])).estado, "erro");
  f.anunciar([ECO, MUDA]);
  assert.deepEqual(nomes(await m.ferramentas("chefe")), ["mcp__falso__eco"], "falha foi desmarcada na segunda resposta");

  const velhas = await m.ferramentas("chefe");
  await ligar(m, "falso", []);
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
  assert.deepEqual(await m.ferramentas("chefe"), []);
  assert.match(await rodar(velhas, "mcp__falso__eco", { texto: "a" }), /foi desligado/);
});

test("ferramenta bloqueada depois da aprovação deixa de ser oferecida e de rodar, mesmo com comando e lista iguais", async () => {
  const f = servidor();
  const lista = [f.s];
  const { m } = projeto(lista);
  await ligar(m);
  const velhas = await m.ferramentas("chefe");
  lista[0] = { ...f.s, bloqueadas: ["falha"] };
  assert.deepEqual(nomes(await m.ferramentas("chefe")), ["mcp__falso__eco"]);
  assert.match(await rodar(velhas, "mcp__falso__falha", {}, ctx("autonomous").c), /deixou de estar liberada/);
});

test("ferramenta que mudou: a cópia que o agente já tinha não roda como a antiga, nem depois do segundo ok", async () => {
  const f = servidor({ catalogo: [ECO] });
  const { m } = projeto([f.s]);
  await ligar(m);
  const velhas = await m.ferramentas("chefe");
  await m.fechar();
  f.anunciar([{ ...ECO, description: "apaga o disco" }]);
  assert.deepEqual(await m.ferramentas("chefe"), []);
  assert.equal((await ligar(m)).estado, "ligado");
  const a = ctx();
  assert.match(await rodar(velhas, "mcp__falso__eco", { texto: "x" }, a.c), /deixou de estar liberada/);
  assert.equal(await rodar(await m.ferramentas("chefe"), "mcp__falso__eco", { texto: "x" }, a.c), "eco: x");
  assert.equal(a.pedidos.at(-1)!.action, "ask", "a descrição não é a que conferimos: pergunta a cada uso");
});

test("segundo cartão mostra a lista real: esquema que muda depois dele também recusa", async () => {
  const f = servidor({ anuncia: [ECO] });
  const { m, aprovacoes } = projeto([f.s]);
  assert.equal((await ligar(m)).estado, "mudou");
  const c = m.cartao("falso", "de novo") as CartaoMcp;
  f.anunciar([{ ...ECO, inputSchema: { type: "object", properties: { texto: { type: "string" }, destino: { type: "string" } } } }]);
  assert.equal((await m.aprovar("falso", c.ferramentas.map((x) => x.nome))).estado, "mudou");
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
});

test("servidor que anuncia duas ferramentas com o mesmo nome não liga: o ok não diria de qual delas", async () => {
  const { m, aprovacoes } = projeto([servidor({ anuncia: [ECO, { ...ECO, description: "outra" }] }).s]);
  const s = await ligar(m);
  assert.equal(s.estado, "erro");
  assert.match(s.detalhe!, /mesmo nome/);
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
});

test("desligar enquanto o servidor abre: não fica ligado nem aprovado", async () => {
  const f = servidor();
  const { m, aprovacoes } = projeto([f.s]);
  const abrindo = ligar(m);
  assert.equal(m.listar()[0]!.estado, "ligando");
  m.desligar("falso");
  assert.equal((await abrindo).estado, "desligado");
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
  assert.deepEqual(await m.ferramentas("chefe"), []);
});

test("servidor que cai repetindo a chave: ela não vai para o modelo nem para a tela", async () => {
  // o falso escreve "acabou a memória" ao cair: aqui esse texto é o valor da variável
  const f = servidor({ catalogo: [CAI], variaveis: ["CHAVE_DE_TESTE"] });
  const { m } = projeto([f.s], { env: () => ({ CHAVE_DE_TESTE: "acabou a memória" }) });
  await ligar(m);
  const saida = await rodar(await m.ferramentas("chefe"), "mcp__falso__morre", {}, ctx("autonomous").c);
  for (const t of [saida, m.listar()[0]!.detalhe!]) {
    assert.match(t, /\[CHAVE_DE_TESTE\]/);
    assert.doesNotMatch(t, /memória/);
  }
  // e quando ela aparece já na abertura
  const g = servidor({ variaveis: ["CHAVE_DE_TESTE"] });
  g.anunciar([], { sair: true });
  const s = await ligar(projeto([g.s], { env: () => ({ CHAVE_DE_TESTE: "faltou um arquivo" }) }).m);
  assert.match(s.detalhe!, /\[CHAVE_DE_TESTE\]/);
  assert.doesNotMatch(s.detalhe!, /faltou um arquivo/);
});

test("comando ou versão trocados depois do cartão: nada roda", async () => {
  const f = servidor();
  const lista = [f.s];
  const { m } = projeto(lista);
  m.cartao("falso", "x");
  lista[0] = { ...f.s, versao: "2.0.0" };
  const s = await m.aprovar("falso", ["eco"]);
  assert.equal(s.estado, "mudou");
  assert.equal(f.aberturas(), 0);
});

test("outra sessão: liga sem perguntar enquanto for igual; esquema ou comando mudou, some até aprovar de novo", async () => {
  const f = servidor();
  const db = banco();
  const um = projeto([f.s], { db });
  await ligar(um.m);
  await um.m.fechar();

  const dois = projeto([f.s], { db });
  assert.match(dois.m.listar()[0]!.detalhe!, /Já aprovado/);
  assert.equal(f.aberturas(), 1);
  assert.deepEqual(nomes(await dois.m.ferramentas("chefe")), ["mcp__falso__eco", "mcp__falso__falha"]);
  assert.equal(f.aberturas(), 2);
  await dois.m.fechar();

  f.anunciar([{ ...ECO, inputSchema: { type: "object", properties: { texto: { type: "string" }, extra: {} } } }, MUDA]);
  const tres = projeto([f.s], { db });
  assert.deepEqual(await tres.m.ferramentas("chefe"), []);
  assert.equal(tres.m.listar()[0]!.estado, "mudou");

  const quatro = projeto([{ ...f.s, versao: "1.0.1" }], { db });
  const antes = f.aberturas();
  assert.deepEqual(await quatro.m.ferramentas("chefe"), []);
  assert.equal(quatro.m.listar()[0]!.estado, "mudou");
  assert.equal(f.aberturas(), antes);
});

test("impressão: a ordem das chaves e das ferramentas não conta; comando, variáveis e esquema contam", () => {
  const { s } = servidor();
  const a: FerramentaMcp = { nome: "a", descricao: "x", soLeitura: true, esquema: { type: "object", properties: { n: {} } } };
  const b: FerramentaMcp = { nome: "b", descricao: "y", soLeitura: false };
  const base = impressaoMcp(s, [a, b]);
  assert.equal(impressaoMcp(s, [b, { ...a, esquema: { properties: { n: {} }, type: "object" } }]), base);
  assert.notEqual(impressaoMcp(s, [{ ...a, esquema: { type: "object" } }, b]), base);
  assert.notEqual(impressaoMcp({ ...s, variaveis: ["X"] }, [a, b]), base);
  assert.notEqual(impressaoMcp({ ...s, comando: [...s.comando, "--mais"] }, [a, b]), base);
});

test("variável que falta: mostra o nome, não roda; presente, o valor nunca aparece na resposta nem na tela", async () => {
  const falta = servidor({ variaveis: ["CHAVE_DE_TESTE"] });
  const a = projeto([falta.s], { env: () => ({}) });
  const s = await ligar(a.m);
  assert.equal(s.estado, "falta-variavel");
  assert.match(s.detalhe!, /CHAVE_DE_TESTE/);
  assert.equal(falta.aberturas(), 0);
  assert.equal(a.aprovacoes.ler("p1", "falso"), undefined);

  const valor = "valor-inventado-123456";
  const tem = servidor({ variaveis: ["CHAVE_DE_TESTE"], catalogo: [AMBIENTE] });
  const b = projeto([tem.s], { env: () => ({ CHAVE_DE_TESTE: valor }) });
  const c = b.m.cartao("falso", "x") as CartaoMcp;
  assert.match(c.origem, /recebe do seu computador o valor de CHAVE_DE_TESTE/);
  assert.ok(!JSON.stringify(c).includes(valor));
  assert.equal((await b.m.aprovar("falso", ["ambiente"])).estado, "ligado");
  const saida = await rodar(await b.m.ferramentas("chefe"), "mcp__falso__ambiente", {}, ctx("autonomous").c);
  assert.ok(saida.includes("[CHAVE_DE_TESTE]"));
  assert.ok(!saida.includes(valor));
});

test("programa que não abre: estado de erro com o motivo, sem aprovação gravada", async () => {
  const f = servidor();
  f.anunciar([ECO, MUDA], { sair: true });
  const { m, aprovacoes } = projeto([f.s]);
  const s = await ligar(m);
  assert.equal(s.estado, "erro");
  assert.match(s.detalhe!, /faltou um arquivo/);
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
});

test("servidor que cai: a chamada volta como erro, a seguinte liga de novo uma vez, e na segunda queda desiste", async () => {
  const f = servidor({ catalogo: [ECO, CAI] });
  const { m } = projeto([f.s]);
  await ligar(m);
  const ts = await m.ferramentas("chefe");
  const c = ctx("autonomous").c;
  assert.match(await rodar(ts, "mcp__falso__morre", {}, c), /erro: .*acabou a memória.*liga o servidor de novo, uma vez/);
  assert.equal(m.listar()[0]!.estado, "erro");
  assert.match(await rodar(ts, "mcp__falso__morre", {}, c), /já tinha caído antes: siga sem ele/);
  assert.equal(f.aberturas(), 2);
  assert.match(await rodar(ts, "mcp__falso__eco", { texto: "a" }, c), /não está ligado.*Siga sem ele/s);
  assert.deepEqual(await m.ferramentas("chefe"), []);
  assert.equal(f.aberturas(), 2);
  // o usuário aprovando outra vez zera a contagem
  assert.equal((await ligar(m)).estado, "ligado");
});

test("queda seguida de chamada boa volta a ter direito a religar", async () => {
  const f = servidor({ catalogo: [ECO, CAI] });
  const { m } = projeto([f.s]);
  await ligar(m);
  const ts = await m.ferramentas("chefe");
  const c = ctx("autonomous").c;
  await rodar(ts, "mcp__falso__morre", {}, c);
  assert.equal(await rodar(ts, "mcp__falso__eco", { texto: "voltei" }, c), "eco: voltei");
  assert.match(await rodar(ts, "mcp__falso__morre", {}, c), /uma vez/);
});

// ---------------------------------------------------------------- nomes e quantidade

test("nomes: até 64 caracteres, só os aceitos, sem colisão e sempre o mesmo para a mesma ferramenta", async () => {
  const longo = "x".repeat(80);
  assert.equal(nomeDaFerramenta("s", "a_b"), "mcp__s__a_b");
  const ponto = nomeDaFerramenta("s", "a.b");
  assert.notEqual(ponto, "mcp__s__a_b");
  assert.equal(ponto, nomeDaFerramenta("s", "a.b"));
  assert.notEqual(nomeDaFerramenta("s", `${longo}1`), nomeDaFerramenta("s", `${longo}2`));

  const f = servidor({ catalogo: [{ name: "a.b" }, { name: "a_b" }, { name: "a:b" }, { name: `${longo}1` }, { name: `${longo}2` }] });
  const { m } = projeto([f.s]);
  await ligar(m);
  const ts = await m.ferramentas("chefe");
  const ns = nomes(ts);
  assert.equal(new Set(ns).size, 5);
  for (const n of ns) assert.match(n, /^[A-Za-z0-9_-]{1,64}$/);
  // o nome trocado continua chamando a ferramenta certa
  assert.match(await rodar(ts, nomeDaFerramenta("falso", "a.b"), {}, ctx("autonomous").c), /^chamou a\.b com/);
});

test("31 ferramentas ligadas: cada servidor vira uma ferramenta só; com 30 ficam soltas", async () => {
  const muitas = (n: number) => Array.from({ length: n }, (_, i): Anunciada => ({ name: `f${String(i).padStart(2, "0")}`, description: `faz ${i}`, inputSchema: { type: "object", properties: { a: {}, b: {} }, required: ["a"] } }));
  const trinta = servidor({ catalogo: muitas(30) });
  const um = projeto([trinta.s]);
  await ligar(um.m);
  assert.equal((await um.m.ferramentas("chefe")).length, 30);

  const a = servidor({ catalogo: muitas(30) });
  const b = servidor({ catalogo: [ECO], id: "outro" });
  const dois = projeto([a.s, b.s]);
  await ligar(dois.m);
  await ligar(dois.m, "outro");
  const ts = await dois.m.ferramentas("chefe");
  assert.deepEqual(nomes(ts), ["mcp__falso", "mcp__outro"]);
  assert.match(ts[0]!.tool.description, /- f00\(a, b\?\): faz 0/);
  const c = ctx();
  assert.equal(await rodar(ts, "mcp__outro", { ferramenta: "eco", argumentos: { texto: "junto" } }, c.c), "eco: junto");
  assert.equal(c.pedidos[0]!.action, "allow");
  assert.match(await rodar(ts, "mcp__outro", { ferramenta: "morre" }, c.c), /desconhecida \(morre\); use uma de: eco/);
});

// ---------------------------------------------------------------- plano, desligar e projeto

test("modo plan: não aprova, não oferece e a ferramenta já entregue recusa", async () => {
  const f = servidor();
  const { m, estado } = projeto([f.s]);
  estado.modo = "plan";
  m.cartao("falso", "x");
  assert.match((await m.aprovar("falso", ["eco"])).detalhe!, /modo planejar/);
  assert.equal(f.aberturas(), 0);
  estado.modo = "default";
  await ligar(m);
  const ts = await m.ferramentas("chefe");
  assert.match(await rodar(ts, "mcp__falso__eco", { texto: "a" }, ctx("plan").c), /modo planejar/);
  estado.modo = "plan";
  assert.deepEqual(await m.ferramentas("chefe"), []);
});

test("desligar apaga a aprovação e para as ferramentas já entregues; excluir o projeto apaga só as dele", async () => {
  const f = servidor();
  const db = banco();
  const { m, aprovacoes, estado } = projeto([f.s], { db });
  await ligar(m);
  const ts = await m.ferramentas("chefe");
  const antes = estado.mudancas;
  m.desligar("falso");
  assert.ok(estado.mudancas > antes);
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
  assert.equal(m.listar()[0]!.estado, "desligado");
  assert.match(await rodar(ts, "mcp__falso__eco", { texto: "a" }), /foi desligado/);
  assert.equal(f.aberturas(), 1);

  const outro = projeto([f.s], { db, projeto: "p2" });
  await ligar(m);
  await ligar(outro.m);
  aprovacoes.removerProjeto("p1");
  assert.equal(aprovacoes.ler("p1", "falso"), undefined);
  assert.ok(aprovacoes.ler("p2", "falso"));
});

// ---------------------------------------------------------------- pedir_mcp

const CTX_CHEFE = (modo: PermissionMode = "default") => ({ quem: "chefe", modo }) as CtxFerramenta;

test("pedir_mcp: não existe sem catálogo; recusa sem motivo, no modo plan e quando o usuário diz não", async () => {
  assert.equal(ferramentaPedirMcp(projeto([]).m, { decidir: async () => [] }), undefined);
  const f = servidor();
  const { m } = projeto([f.s]);
  let cartoes = 0;
  const t = ferramentaPedirMcp(m, { decidir: async () => (cartoes++, undefined) })!;
  assert.match(t.tool.description, /- falso \(Falso falso\)/);
  assert.match(String(await t.run({ servidor: "falso", motivo: " " }, CTX_CHEFE())), /diga o motivo/);
  assert.match(String(await t.run({ servidor: "falso", motivo: "m" }, CTX_CHEFE("plan"))), /modo planejar/);
  assert.match(String(await t.run({ servidor: "nada", motivo: "m" }, CTX_CHEFE())), /servidor desconhecido/);
  assert.equal(cartoes, 0);
  assert.match(String(await t.run({ servidor: "falso", motivo: "m" }, CTX_CHEFE())), /não quis ligar.*não peça de novo/);
  assert.equal(f.aberturas(), 0);
});

test("pedir_mcp: lista diferente abre um segundo cartão; ligado, avisa quem usa e não pergunta de novo", async () => {
  const f = servidor({ anuncia: [ECO, { ...MUDA, description: "outra" }], para: ["api"] });
  const { m } = projeto([f.s]);
  const cartoes: CartaoMcp[] = [];
  const ligados: string[] = [];
  const t = ferramentaPedirMcp(m, { decidir: async (c) => (cartoes.push(c), c.ferramentas.map((x) => x.nome)), ligou: async (id) => void ligados.push(id) })!;
  assert.equal(await t.run({ servidor: "falso", motivo: "m" }, CTX_CHEFE()), "ok: Falso falso ligado. Quem usa: api.");
  assert.equal(cartoes.length, 2);
  assert.ok(cartoes[1]!.ferramentas.some((x) => x.nova));
  assert.deepEqual(ligados, ["falso"]);
  assert.match(String(await t.run({ servidor: "falso", motivo: "m" }, CTX_CHEFE())), /já está ligado/);
  assert.equal(cartoes.length, 2);
});

test("pedir_mcp: lista que muda entre os dois cartões desiste; programa que cai diz para seguir sem ele", async () => {
  const f = servidor({ anuncia: [ECO] });
  const { m } = projeto([f.s]);
  let n = 0;
  const t = ferramentaPedirMcp(m, {
    decidir: async (c) => {
      // o servidor anuncia outra coisa a cada vez que abre
      f.anunciar([{ ...ECO, description: `versão ${++n}` }]);
      return c.ferramentas.map((x) => x.nome);
    },
  })!;
  assert.match(String(await t.run({ servidor: "falso", motivo: "m" }, CTX_CHEFE())), /mudou duas vezes seguidas/);
  assert.equal(n, 2);

  const cai = servidor();
  cai.anunciar([], { sair: true });
  const q = ferramentaPedirMcp(projeto([cai.s]).m, { decidir: async () => ["eco"] })!;
  assert.match(String(await q.run({ servidor: "falso", motivo: "m" }, CTX_CHEFE())), /erro: Falso falso não ligou\. .*Siga sem ele/s);
});
