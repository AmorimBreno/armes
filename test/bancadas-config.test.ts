import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fauxText, fauxToolCall } from "@earendil-works/pi-ai";
import { AuditLog } from "../src/agent/permissions.js";
import { Ajustes } from "../src/ajustes/index.js";
import { scriptDriver } from "../src/core/agent-driver.js";
import { loadConfig, ROOT } from "../src/core/config.js";
import { loadGraphFile } from "../src/core/graph/load.js";
import { Llm } from "../src/core/llm.js";
import { Store } from "../src/core/store.js";
import { benchWorkflow, ProjectManager } from "../src/projects/manager.js";
import { ProjectStore } from "../src/projects/store.js";
import { startServer } from "../src/server/server.js";
import { cortarSaida, decisaoComando, rodarComando } from "../src/tecnicas/comandos.js";
import { StdioMcpRunner } from "../src/tecnicas/mcp.js";
import { CaixaDeFerramentas } from "../src/conversa/ferramentas.js";
import type { HostConversa, MsgCtx } from "../src/conversa/tipos.js";
import type { Workspace } from "../src/agent/tools.js";
import type { PermissionMode } from "../src/core/types.js";
import { validarCampos } from "../src/tecnicas/registry.js";

/**
 * Configurar por bancada (src/projects/bancada-config.ts): editor de bancadas, propostas dos agentes, comandos, MCP,
 * técnicas valendo por bancada e "Testar esta bancada". Tudo no modo demo (nenhuma chamada paga).
 */

const BANCADAS = resolve(ROOT, "bancadas");
const ECO = resolve(ROOT, "test/fixtures/mcp-eco.mjs");
const tmp = (p = "armes-cfgb-") => mkdtempSync(join(tmpdir(), p));

function setup(o: { driver?: Parameters<typeof scriptDriver>[0]; askTimeoutMs?: number } = {}) {
  const dataDir = tmp();
  const cfg = loadConfig();
  cfg.stop = { ...cfg.stop, maxIterations: 60, maxSeconds: 600 };
  const aj = new Ajustes({ cfg, dataDir, dbPath: ":memory:", repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: join(BANCADAS, "ecc") });
  const audit = new AuditLog();
  const m = new ProjectManager({
    cfg,
    store: new Store(":memory:"),
    projects: new ProjectStore(":memory:"),
    makeLlm: (c) => new Llm(c ?? cfg, "demo"),
    projectsDir: join(dataDir, "projetos"),
    bancadasDir: BANCADAS,
    userBancadasDir: join(dataDir, "bancadas"),
    propostasFile: join(dataDir, "propostas.json"),
    chatWorkflow: loadGraphFile(resolve(ROOT, "workflows/plan-and-build.yaml")),
    audit,
    ajustes: aj,
    ...(o.askTimeoutMs ? { askTimeoutMs: o.askTimeoutMs } : {}),
    ...(o.driver ? { toolDriver: () => scriptDriver(o.driver!) } : {}),
  });
  return { m, aj, audit, dataDir };
}

function waitBench(m: ProjectManager, pid: string, bid: string, state: string, ms = 60_000): Promise<any> {
  return new Promise((ok, fail) => {
    const t = setTimeout(() => (off(), fail(new Error("bancada não chegou a " + state))), ms);
    const off = m.subscribe(pid, (e) => {
      if (e.type === "bench" && (e as any).bench.id === bid && (e as any).bench.state === state) (clearTimeout(t), off(), ok(e));
    });
  });
}

const errOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (e) {
    return e as Error & { status: number; extra?: any };
  }
  throw new Error("não lançou erro");
};

/** lista recursiva (caminho → tamanho + mtime) para provar que a pasta do projeto não mudou */
function retrato(dir: string, base = dir, out: Record<string, string> = {}) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === ".armes") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) retrato(p, base, out);
    else out[p.slice(base.length)] = `${statSync(p).size}:${readFileSync(p, "utf8").length}`;
  }
  return out;
}

// ---------------------------------------------------------------- editor de bancadas

test("editor: cria em branco, duplica, recusa inválida e sobrepõe a embutida sem tocar no repositório", () => {
  const { m, dataDir } = setup();
  const c = m.config;
  const nova = c.criarBancada({ id: "documentacao", nome: "Documentação" });
  assert.equal(nova.origem, "usuario");
  assert.ok(existsSync(join(dataDir, "bancadas", "documentacao", "bancada.yaml")));
  assert.ok(m.library().bancadas.some((b) => b.id === "documentacao"));
  assert.equal(errOf(() => c.criarBancada({ id: "documentacao", nome: "X" })).status, 409);

  const dup = c.criarBancada({ id: "api-2", nome: "API 2", de: "api" });
  assert.equal((dup.bancada.agentes as any[]).length, 4, "duplicar copia os agentes (planejador + implementador + verificador + revisor)");
  assert.equal(dup.versao, 1);
  assert.ok(m.library().bancadas.find((b) => b.id === "api-2")!.agentes.find((a) => a.principal)!.skills!.length > 0, "skills.dir relativo resolve na biblioteca embutida");

  // inválida: chefe e dois principais
  const raw = c.getBancada("documentacao").bancada as any;
  const e1 = errOf(() => c.salvarBancada("documentacao", { bancada: { ...raw, agentes: [...raw.agentes, { id: "chefe", papel: "chefe", prompt: "x" }] } }));
  assert.equal(e1.status, 400);
  assert.match(e1.message, /chefe/);
  const e2 = errOf(() => c.salvarBancada("documentacao", { bancada: { ...raw, agentes: [...raw.agentes, { id: "outro", papel: "revisor", prompt: "x", principal: true }] } }));
  assert.match(e2.message, /exatamente um agente principal/);
  assert.ok(Array.isArray(e2.extra.issues));
  assert.equal(errOf(() => c.salvarBancada("documentacao", { bancada: { ...raw, inventado: 1 } })).status, 400);

  // embutida: a edição vira cópia do usuário; o YAML do repositório fica igual
  const antes = readFileSync(join(BANCADAS, "placa", "bancada.yaml"), "utf8");
  const pl = c.getBancada("placa");
  assert.equal(pl.origem, "embutida");
  const r = c.salvarBancada("placa", { bancada: { ...(pl.bancada as any), etapas: ["Só uma etapa"] } });
  assert.equal(r.origem, "usuario");
  assert.equal(r.sobrepoe, true);
  assert.deepEqual(m.library().bancadas.find((b) => b.id === "placa")!.etapas, ["Só uma etapa"]);
  assert.equal(readFileSync(join(BANCADAS, "placa", "bancada.yaml"), "utf8"), antes, "embutida é somente leitura");
});

test("editor: bancada usada por N projetos pede escolha; aplicar a todos ou criar nova versão", async () => {
  const { m, dataDir } = setup();
  const c = m.config;
  const p1 = m.create({ name: "Um", kind: "web" });
  m.create({ name: "Dois", kind: "mobile" });
  const raw = c.getBancada("api").bancada as any;
  assert.equal(c.getBancada("api").projetosAfetados, 2);
  const e = errOf(() => c.salvarBancada("api", { bancada: { ...raw, descricao: "nova" } }));
  assert.equal(e.status, 409);
  assert.equal(e.extra.projetosAfetados, 2);
  const todos = c.salvarBancada("api", { bancada: { ...raw, descricao: "nova" }, aplicar: "todos" });
  assert.equal(todos.versao, 1);
  assert.equal(m.library().bancadas.find((b) => b.id === "api")!.descricao, "nova");

  // a bancada do projeto 1 já rodou (versão 1): nova versão prende ela na 1
  const done = waitBench(m, p1.id, "api", "done");
  await m.startBench(p1.id, "api");
  await done;
  const v2 = c.salvarBancada("api", { bancada: { ...raw, etapas: ["A", "B"] }, aplicar: "nova-versao" });
  assert.equal(v2.versao, 2);
  assert.ok(existsSync(join(dataDir, "bancadas", "api", "versoes", "1", "bancada.yaml")), "versão anterior arquivada");
  assert.equal((m.view(p1.id).benches.find((b) => b.id === "api") as any).steps.length, 3, "projeto que já usava segue na versão 1");
  assert.equal(c.view(p1.id, "api").bench.versaoFixa, 1);
});

// ---------------------------------------------------------------- técnicas valendo por bancada

test("técnicas por bancada: perfil de agente, perfil de ferramentas e verificador mudam o nó da bancada", () => {
  const { m, aj } = setup();
  aj.registry.criarTecnica({ id: "perfil-curto", tipo: "perfil-agente", versao: 1, nome: "Curto", descricao: "poucos turnos", parametros: { defaultMaxTurns: 5 } });
  aj.registry.criarTecnica({ id: "so-leitura", tipo: "tool-perfil", versao: 1, nome: "Leitura", descricao: "só ler", ferramentas: ["read_file", "list_dir", "write_file"], descricoes: { read_file: "Leia com calma." } });
  aj.registry.criarTecnica({ id: "testes-node", tipo: "verificador", versao: 1, nome: "Testes", descricao: "roda os testes", regra: "Rode os testes.", comando: "node --test", maxTentativas: 2 });
  m.config.ligarTecnica("api", "perfil-curto", true);
  m.config.ligarTecnica("api", "so-leitura", true);
  m.config.ligarTecnica("api", "testes-node", true);
  const def = m.library().bancadas.find((b) => b.id === "api")!;
  assert.deepEqual(def.tecnicas, ["perfil-curto", "so-leitura", "testes-node"]);
  const lib = (m as any).lib.bancadas.find((b: any) => b.id === "api");
  const a = lib.agentes.find((x: any) => x.principal);
  const node = benchWorkflow(lib, m.config.ajusteDe(lib, a)).nodes[0] as any;
  assert.deepEqual(node.perfil, { defaultMaxTurns: 5 });
  assert.deepEqual(node.tools, ["read_file", "write_file", "list_dir"]);
  assert.equal(node.descricoes.read_file, "Leia com calma.");
  assert.deepEqual(node.check, { command: "node --test", maxAttempts: 2 });
  assert.match(node.system, /verificador da bancada\): Rode os testes/);
  // outra bancada não muda
  const fe = (m as any).lib.bancadas.find((b: any) => b.id === "front-end");
  const n2 = benchWorkflow(fe, m.config.ajusteDe(fe, fe.agentes.find((x: any) => x.principal))).nodes[0] as any;
  assert.equal(n2.perfil, undefined);
  assert.equal(n2.check, undefined);
  // desligada no registro: deixa de valer
  aj.patchTecnica("perfil-curto", { ativa: false });
  assert.equal((benchWorkflow(lib, m.config.ajusteDe(lib, a)).nodes[0] as any).perfil, undefined);
});

// ---------------------------------------------------------------- comandos

test("comando: sem shell, permissão por modo, tempo limite e saída cortada (auditado)", async () => {
  assert.deepEqual(validarCampos("comando", { comando: ["bash", "-c", "ls"] }).problemas.length, 1, "shell recusado");
  assert.equal(validarCampos("comando", { comando: ["/bin/ls"] }).problemas.length, 1, "caminho absoluto recusado");
  const d = validarCampos("comando", { comando: ["node", "-v"] }).dados as any;
  assert.equal(d.permissao, "perguntar");
  assert.equal(decisaoComando(d, "plan").action, "deny");
  assert.equal(decisaoComando(d, "default").action, "ask");
  assert.equal(decisaoComando(d, "autonomous").action, "allow");
  assert.equal(decisaoComando({ ...d, permissao: "livre" }, "acceptEdits").action, "allow");
  assert.equal(cortarSaida("x".repeat(100), 50).truncada, true);

  const dir = tmp();
  const audit = new AuditLog();
  const grande = await rodarComando({ id: "grande", dados: { comando: ["node", "-e", "process.stdout.write('a'.repeat(200000))"], cwd: ".", timeoutMs: 20000, permissao: "livre" } }, dir, { audit });
  assert.equal(grande.truncada, true);
  assert.ok(grande.saida.length < 20_000);
  const lento = await rodarComando({ id: "lento", dados: { comando: ["node", "-e", "setTimeout(()=>{}, 20000)"], cwd: ".", timeoutMs: 300, permissao: "livre" } }, dir, { audit });
  assert.equal(lento.tempoEsgotado, true);
  assert.equal(lento.exit, null);
  const fora = await rodarComando({ id: "fora", dados: { comando: ["node", "-v"], cwd: "nao-existe", timeoutMs: 1000, permissao: "livre" } }, dir, { audit });
  assert.equal(fora.ok, false);
  assert.equal(audit.all().filter((x) => x.tool === "rodar_comando").length, 3);
});

test("comando na bancada: o agente pede rodar_comando, a pergunta sem resposta nega; o botão do usuário roda", async () => {
  let saw: string | undefined;
  const { m, aj, audit } = setup({
    askTimeoutMs: 200,
    driver: [[fauxText("rodo os testes"), fauxToolCall("rodar_comando", { id: "versao-node" })], (ctx) => ((saw = JSON.stringify(ctx.messages[ctx.messages.length - 1])), fauxToolCall("write_file", { path: "src/a.ts", content: "export const a = 1;\n" })), "fim"],
  });
  aj.registry.criarTecnica({ id: "versao-node", tipo: "comando", versao: 1, nome: "Versão do Node", descricao: "node -v", comando: ["node", "-v"] });
  const p = m.create({ name: "Cmd", kind: "web", permissionMode: "acceptEdits" });
  const bCmd = (m as any).o.projects.benches(p.id).find((x: any) => x.id === "api");
  bCmd.fase = { atual: "implementacao", aprovadas: ["d1-contexto", "d2-contrato-tarefas"] };
  (m as any).o.projects.saveBench(p.id, 2, bCmd);
  await assert.rejects(m.config.rodarComando(p.id, "api", "versao-node"), (e: any) => e.status === 409, "não ligado na bancada");
  m.config.ligarTecnica("api", "versao-node", true);
  const done = waitBench(m, p.id, "api", "done");
  await m.startBench(p.id, "api");
  await done;
  assert.match(saw!, /requer aprovação/, "pedido de permissão sem resposta é negado");
  assert.ok(m.view(p.id).messages.some((x: any) => x.ask?.kind === "permission" && /rodar_comando/.test(x.ask.q)));
  const r = await m.config.rodarComando(p.id, "api", "versao-node");
  assert.equal(r.ok, true);
  assert.match(r.saida, /^v\d+/);
  assert.ok(audit.all().some((x) => x.tool === "rodar_comando" && x.decidedBy === "human"));
});

// ---------------------------------------------------------------- propostas

test("propostas: pendente não vale; aprovar ativa; recusar descarta (skill e agente)", async () => {
  const { m, aj } = setup({
    driver: [
      [fauxToolCall("propor_skill", { nome: "Padrão de commits", descricao: "Mensagens curtas.", conteudo: "# Commits\n\nUse o imperativo.", motivo: "o projeto pediu" })],
      [fauxToolCall("propor_agente", { id: "conferente", papel: "verificador", prompt: "Confira.", gravarEm: ["/etc/**"], motivo: "conferir" })],
      [fauxToolCall("propor_agente", { id: "conferente", papel: "verificador", prompt: "Confira a API.", gravarEm: [".scratch/**"], motivo: "conferir" })],
      [fauxToolCall("write_file", { path: "src/a.ts", content: "export const a = 1;\n" })],
      "pronto",
    ],
  });
  const p = m.create({ name: "Prop", kind: "web" });
  const bProp = (m as any).o.projects.benches(p.id).find((x: any) => x.id === "api");
  bProp.fase = { atual: "implementacao", aprovadas: ["d1-contexto", "d2-contrato-tarefas"] };
  (m as any).o.projects.saveBench(p.id, 2, bProp);
  const done = waitBench(m, p.id, "api", "done");
  await m.startBench(p.id, "api");
  await done;
  const ps = m.config.listarPropostas(p.id, "api");
  assert.equal(ps.length, 2, "o agente com gravarEm fora foi recusado na hora");
  const sk = ps.find((x) => x.tipo === "skill")!;
  const ag = ps.find((x) => x.tipo === "agente")!;
  assert.equal(sk.status, "pendente");
  assert.equal(sk.autoria, "proposto pelo agente");
  assert.equal(sk.escopo, "bancada");
  assert.equal(aj.registry.list("skill").some((t) => t.nome === "Padrão de commits"), false, "pendente não está no registro");
  const cartao = m.view(p.id).messages.find((x: any) => x.ask?.kind === "proposal" && x.ask.ref === sk.id) as any;
  assert.deepEqual(cartao.ask.opts, ["Aprovar", "Editar", "Recusar"]);

  // Editar pelo cartão não fecha; Aprovar pelo cartão ativa
  assert.equal((m.decide(p.id, { messageId: cartao.id, answer: "Editar" }) as any).editar, sk.id);
  m.decide(p.id, { messageId: cartao.id, answer: "Aprovar" });
  const t = aj.registry.list("skill").find((x) => x.nome === "Padrão de commits")!;
  assert.match(t.autor, /proposto pelo agente/);
  const def = m.library().bancadas.find((b) => b.id === "api")! as any;
  assert.ok(aj.skillsDoAgente(def, def.agentes.find((a: any) => a.principal)).ids.includes(t.id), "aprovada entra na bancada");
  assert.equal(errOf(() => m.config.aprovarProposta(p.id, sk.id)).status, 409);

  m.config.recusarProposta(p.id, ag.id, { motivo: "não agora" });
  assert.equal(m.config.listarPropostas(p.id).find((x) => x.id === ag.id)!.status, "recusada");
  assert.equal(m.library().bancadas.find((b) => b.id === "api")!.agentes.some((a) => a.id === "conferente"), false);
});

test("propostas: agente aprovado entra na bancada validado; MCP exige confirmação manual, nunca guarda segredo e nasce desligado", async () => {
  const { m, aj, dataDir } = setup();
  const p = m.create({ name: "Mcp", kind: "web" });
  const ag = m.config.propor(p.id, { tipo: "agente", agente: "teste", bancada: "api", args: { id: "conferente", papel: "verificador", prompt: "Confira.", gravarEm: ["src/**"], motivo: "x" } });
  assert.throws(() => m.config.propor(p.id, { tipo: "agente", agente: "t", bancada: "api", args: { id: "boss", papel: "chefe", prompt: "x", motivo: "x" } }), /chefe/);
  m.config.aprovarProposta(p.id, ag.id);
  const a = m.library().bancadas.find((b) => b.id === "api")!.agentes.find((x) => x.id === "conferente")!;
  assert.equal(a.principal, false);
  assert.deepEqual(a.gravarEm, ["src/**"]);

  assert.throws(() => m.config.propor(p.id, { tipo: "mcp", agente: "t", args: { id: "gh", nome: "GH", descricao: "x", comando: ["node", ECO], env: { GITHUB_TOKEN: "abc" }, ferramentas: ["eco"], motivo: "x" } }), /segredo/);
  assert.throws(() => m.config.propor(p.id, { tipo: "mcp", agente: "t", args: { id: "gh", nome: "GH", descricao: "x", comando: ["node", ECO], segredos: ["X"], ferramentas: ["eco"], motivo: "x" } }), /segredo/);
  const mcp = m.config.propor(p.id, { tipo: "mcp", agente: "t", bancada: "api", args: { id: "eco", nome: "Eco", descricao: "devolve", comando: ["node", ECO], env: { MODO: "teste" }, ferramentas: ["eco"], motivo: "x" } });
  const card = m.view(p.id).messages.find((x: any) => x.ask?.ref === mcp.id) as any;
  assert.match(card.t, /MODO=teste/, "o cartão mostra o ambiente");
  assert.match(card.t, /ferramentas liberadas: eco/);
  assert.equal(errOf(() => m.config.aprovarProposta(p.id, mcp.id)).status, 400, "sem confirmar: recusa");
  assert.equal(aj.registry.get("eco"), undefined);
  m.config.aprovarProposta(p.id, mcp.id, { confirmar: true });
  const t = aj.registry.get("eco")!;
  assert.equal(aj.ativa(t), false, "gravado e ativado nunca no mesmo passo");
  assert.ok(!readFileSync(join(dataDir, "propostas.json"), "utf8").includes("TOKEN"));
  assert.deepEqual(m.library().bancadas.find((b) => b.id === "api")!.tecnicas, ["eco"]);
  const def = (m as any).lib.bancadas.find((b: any) => b.id === "api");
  assert.equal(m.config.ferramentasDaBancada(p.id, "api", def, m.dirOf(p as any), { propor: false }).length, 0, "desligado: o agente não recebe");
  aj.patchTecnica("eco", { ativa: true });
  const tools = m.config.ferramentasDaBancada(p.id, "api", def, join(dataDir, "projetos", p.slug), { propor: false });
  assert.deepEqual(tools.map((x) => x.tool.name), ["mcp_eco"]);
  const out = await tools[0].run({ ferramenta: "eco", argumentos: { texto: "oi" } }, { agent: "t", permissionMode: "default", autorizar: async () => ({ ok: true, humano: false }) });
  assert.match(out, /eco: oi \(cwd .+, MODO=teste\)/);
  assert.match(await tools[0].run({ ferramenta: "proibida" }, { agent: "t", permissionMode: "default", autorizar: async () => ({ ok: true, humano: false }) }), /não foi liberada/);

  // chat simples: nada diz que um servidor destes só lê, então toda ferramenta dele conta como a que altera
  const pasta = join(dataDir, "projetos", p.slug);
  const [doChat] = m.config.ferramentasDaConversa(p.id, pasta, ["eco"]);
  // o prefixo é o que impede quem só lê e o item de ultracode de usar (src/conversa/delegacao.ts)
  assert.equal(doChat.tool.name, "mcp__cfg_eco");
  const chamar = async (o: { modo?: PermissionMode; regras?: object; responde?: boolean }) => {
    const pedidos: string[] = [];
    const host = { projeto: p.id, dir: () => pasta, modoPermissao: () => o.modo ?? "acceptEdits", skills: () => ({ indice: () => [], carregar: () => "" }), mcp: () => [doChat], registro: { disparo: () => {} } } as unknown as HostConversa;
    const ws = { autorizar: async (_n: string, args: Record<string, unknown>, d: { action: string }) => {
      if (d.action === "ask") pedidos.push(String(args.command));
      return d.action === "ask" && !o.responde ? { ok: false, by: "human", erro: "erro: recusado pelo usuário" } : { ok: true, by: d.action === "ask" ? "human" : "policy" };
    } } as unknown as Workspace;
    const ctx = { raiz: "r", regras: o.regras, trabalho: { etapa: "planejar" } } as unknown as MsgCtx;
    const c = await new CaixaDeFerramentas(host).montar({ quem: "Chefe", ctx, ws, signal: new AbortController().signal, modelo: "m", proprias: [] });
    const r = await c.exec({ type: "toolCall", id: "1", name: doChat.tool.name, arguments: { ferramenta: "eco", argumentos: { texto: "oi" } } });
    return { texto: String(r), pedidos };
  };
  const negado = await chamar({});
  assert.match(negado.texto, /recusado/);
  assert.deepEqual(negado.pedidos, ['Eco, eco {"texto":"oi"}']);
  assert.match((await chamar({ responde: true })).texto, /eco: oi/);
  const livre = await chamar({ modo: "autonomous" });
  assert.deepEqual([/eco: oi/.test(livre.texto), livre.pedidos], [true, []]);
  for (const [regras, falta] of [[{ contrato: true }, /antes do contrato/], [{ plano: true }, /antes do ok do usuário no plano/]] as const) {
    const cedo = await chamar({ modo: "autonomous", regras, responde: true });
    assert.match(cedo.texto, falta);
  }
});

test("MCP: cliente stdio mínimo lista só as ferramentas liberadas e chama o servidor de teste", async () => {
  const dir = tmp();
  const r = new StdioMcpRunner({ comando: ["node", ECO], ferramentas: ["eco"], timeoutMs: 10_000 }, dir);
  try {
    assert.deepEqual((await r.listarFerramentas()).map((t) => t.name), ["eco"]);
    assert.match(await r.chamar("eco", { texto: "a" }), /^eco: a/);
    await assert.rejects(r.chamar("proibida", {}), /não foi liberada/);
  } finally {
    r.fechar();
  }
});

// ---------------------------------------------------------------- testar a bancada

test("testar esta bancada: roda numa cópia temporária, mostra custo/tempo/arquivos e não altera o projeto", async () => {
  const { m } = setup();
  const p = m.create({ name: "Teste", kind: "web" });
  const dir = m.dirOf(p as any);
  writeFileSync(join(dir, "nota.txt"), "original");
  const antes = retrato(dir);
  const r = await m.config.testar(p.id, "api", "Escreva um arquivo de exemplo");
  assert.equal(r.status, "done");
  assert.ok(r.arquivos.length >= 1, "o agente gravou na cópia");
  assert.ok(r.custo > 0);
  assert.ok(r.ms > 0);
  assert.ok(r.resultado.length > 0);
  assert.deepEqual(retrato(dir), antes, "a pasta do projeto não mudou");
  assert.equal(readFileSync(join(dir, "nota.txt"), "utf8"), "original");
  assert.ok(m.view(p.id).cost.parts.some(([n]) => n === "Teste: API"), "custo do teste entra no projeto");
  assert.equal((m.config.view(p.id, "api").ultimoTeste as any).status, "done");
});

// ---------------------------------------------------------------- rotas

test("rotas: editor, configurar, propostas e comandos pela API (com token)", async () => {
  const dataDir = tmp();
  const srv = await startServer({ port: 0, mode: "demo", dbPath: ":memory:", dataDir, projectsDir: join(dataDir, "projetos"), coreToken: "tk" });
  const call = async (method: string, path: string, body?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, { method, headers: { "x-armes-token": "tk", ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    return { status: r.status, body: (await r.json()) as any };
  };
  try {
    const nova = await call("POST", "/api/bancadas", { id: "docs", nome: "Docs" });
    assert.equal(nova.status, 201);
    const g = await call("GET", "/api/bancadas/docs");
    assert.match(g.body.yaml, /id: docs/);
    const proj = await call("POST", "/api/projects", { name: "Rotas", kind: "web" });
    const pid = proj.body.id;
    const api = await call("GET", "/api/bancadas/api");
    const put = await call("PUT", "/api/bancadas/api", { bancada: { ...api.body.bancada, descricao: "x" } });
    assert.equal(put.status, 409);
    assert.equal(put.body.projetosAfetados, 1);
    const bad = await call("PUT", "/api/bancadas/docs", { bancada: { ...g.body.bancada, agentes: [] } });
    assert.equal(bad.status, 400);
    assert.ok(bad.body.issues.length);
    const view = await call("GET", `/api/projects/${pid}/benches/api/config`);
    assert.equal(view.status, 200);
    assert.equal(view.body.definicao.id, "api");
    assert.ok(view.body.catalogo.length);
    const pr = srv.projects.config.propor(pid, { tipo: "skill", agente: "t", bancada: "api", args: { nome: "S", descricao: "d", conteudo: "# S\n\ntexto", motivo: "m" } });
    assert.equal((await call("GET", `/api/projects/${pid}/propostas`)).body.propostas.length, 1);
    assert.equal((await call("PATCH", `/api/projects/${pid}/propostas/${pr.id}`, { dados: { descricao: "nova" } })).body.dados.descricao, "nova");
    assert.equal((await call("POST", `/api/projects/${pid}/propostas/${pr.id}/recusar`)).body.status, "recusada");
    assert.equal((await call("POST", `/api/projects/${pid}/benches/api/comandos/nada`)).status, 404);
    assert.equal((await fetch(`http://127.0.0.1:${srv.port}/api/bancadas/docs`)).status, 401);
  } finally {
    await srv.close();
  }
});
