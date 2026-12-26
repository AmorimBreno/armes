import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, extname, join, normalize, resolve } from "node:path";
import { AuditLog } from "../agent/permissions.js";
import { desktopDoAmbiente } from "../conversa/ferramentas/desktop.js";
import { encerrarOrfaos } from "../conversa/ferramentas/processos.js";
import { Ajustes, AjustesError } from "../ajustes/index.js";
import { loadConfig, loadWorkflow, ROOT } from "../core/config.js";
import { estimarTurno } from "../core/conta-mes.js";
import { loadGraphFile } from "../core/graph/load.js";
import { Llm } from "../core/llm.js";
import type { ArmesConfig } from "../core/types.js";
import { LimiteMensal } from "../tecnicas/limite-mensal.js";
import type { MetricStore } from "../tecnicas/metricas.js";
import { Session } from "../core/session.js";
import { Store } from "../core/store.js";
import { abrirOuRecuperarBanco } from "../core/banco.js";
import { PROTOCOL_VERSION } from "../core/types.js";
import { ProjectFileError } from "../projects/files.js";
import { REFERENCIA_BODY_LIMIT } from "../projects/imagens.js";
import { BOARD_MAX_CHARS, ProjectError, ProjectManager } from "../projects/manager.js";
import { ProjectStore } from "../projects/store.js";
import { bancadasApi } from "./bancadas-api.js";
import { artefatosApi } from "./artefatos-api.js";
import { ambienteDoApp } from "../agent/segredos.js";
import { gitApi } from "./git-api.js";
import { conversaApi } from "./conversa-api.js";
import { consultarSaldoOpenRouter, type SaldoOpenRouter } from "../providers/saldo-openrouter.js";

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

export interface ServerOptions {
  port?: number;
  dbPath?: string;
  mode?: "demo" | "live";
  uiDir?: string;
  /** pasta do projeto dos agentes com ferramentas (padrão: ARMES_PROJECT, `project` da config ou .armes/projeto) */
  project?: string;
  /** workflow (caminho relativo à raiz do Armes) no lugar do da config */
  workflow?: string;
  /** espera pela resposta a um pedido de permissão antes de negar (ms) */
  askTimeoutMs?: number;
  /** pasta das pastas dos projetos (padrão: ARMES_PROJECTS_DIR ou .armes/projetos) */
  projectsDir?: string;
  /** biblioteca de bancadas (padrão: ARMES_BANCADAS_DIR ou bancadas/) */
  bancadasDir?: string;
  /** workflow do chat dos projetos (padrão: ARMES_PROJECT_WORKFLOW ou workflows/plan-and-build.yaml) */
  projectWorkflow?: string;
  /** chave do OpenRouter (padrão: ARMES_OPENROUTER_KEY). Fica só na memória do processo e nunca é registrada. */
  openrouterKey?: string;
  /** fetch da consulta de saldo do OpenRouter (testes) */
  saldoFetch?: typeof fetch;
  /** fetch da busca na web do chat (testes) */
  buscaFetch?: typeof fetch;
  /**
   * Token local (padrão: ARMES_CORE_TOKEN). Definido: toda rota `/api/*` (menos `GET /api/health`) e o `/events` exigem
   * o cabeçalho `x-armes-token` ou `?token=`; sem ele, 401. Indefinido: sem exigência (comportamento antigo).
   */
  coreToken?: string;
  /**
   * Pasta de dados do usuário (padrão: ARMES_DATA_DIR ou a pasta do banco): `config.json` (Configurações) e
   * `tecnicas/` (técnicas do usuário). No app de desktop é o userData (a pasta do armes.db).
   */
  dataDir?: string;
  /** especialistas do chat simples (padrão: ARMES_AGENTES_DIR ou agentes/ do repositório) */
  agentesDir?: string;
  /** modo dos projetos novos quando o pedido não diz (padrão: ARMES_MODO_PADRAO ou bancadas) */
  modoPadrao?: "conversa" | "bancadas";
}

export interface RunningServer {
  server: Server;
  session: Session;
  projects: ProjectManager;
  ajustes: Ajustes;
  /** a conta do mês, para os testes chegarem ao limite sem roteiro */
  mes: LimiteMensal;
  port: number;
  close(): Promise<void>;
}

const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):5173$/;
/** página do app de desktop (protocolo próprio do Electron, docs/PONTE-DESKTOP.md) */
const DESKTOP_ORIGIN = "armes://app";
/** mesmo formato que o cofre do app de desktop aceita (desktop/src/keystore.cjs) */
const OPENROUTER_KEY = /^sk-or-[A-Za-z0-9_-]{16,}$/;
/** limite do corpo nas rotas de projetos (o texto da mensagem tem limite próprio, 20 mil caracteres) */
const PROJECT_BODY_LIMIT = 64 * 1024;
/** PUT /api/projects/:id/board: o quadro inteiro (até 5 MB) mais o envelope { board } */
const BOARD_BODY_LIMIT = BOARD_MAX_CHARS + 1024;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Compara dois textos em tempo constante (resumo SHA-256 dos dois: o tempo não depende do tamanho nem do conteúdo). */
export function sameToken(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

const isLoopback = (a: string | undefined) => a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";

/** Chaves de provedores e ferramentas que NÃO valem quando o núcleo roda com token local (a chave só vem pelo POST). */
const PROVIDER_KEY = /(_API_KEY|_APIKEY)$|^(ARMES_OPENROUTER_KEY|HF_TOKEN|HUGGINGFACE_TOKEN)$/i;
export function providerEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(env)) if (!PROVIDER_KEY.test(k)) out[k] = v;
  return out;
}

/** Sessão sem o caminho absoluto da pasta do projeto (`project` vira só o nome da pasta). */
const hidePath = <T extends { project?: string }>(s: T): Omit<T, "project"> & { projectName?: string } => {
  const { project, ...rest } = s;
  return { ...rest, ...(project ? { projectName: basename(project) } : {}) };
};

/** Corpo JSON: o tipo de mídia (antes do `;`) precisa ser exatamente application/json (`application/jsonXX` não vale). */
export const isJsonType = (ct: unknown) => String(ct ?? "").split(";")[0].trim().toLowerCase() === "application/json";

/** Conferência/recuperação do banco na subida e recusa da visão virtualizada do %APPDATA%: src/core/banco.ts. */
export { abrirOuRecuperarBanco } from "../core/banco.js";

/**
 * Gasto real do mês em que o limite estreia: o que as medições têm desde o dia 1, sem o modo demo. O que não diz de onde veio o
 * preço conta como dinheiro, em linha separada: errar para mais protege o bolso.
 */
export function gastoAnterior(metricas: MetricStore, desde: number): { usd: number; agente: string }[] {
  let comOrigem = 0;
  let semOrigem = 0;
  for (const m of metricas.listarExecucoes({ desde })) {
    if (m.fonteCusto === "demo") continue;
    if (m.fonteCusto) comOrigem += m.custo;
    else semOrigem += m.custo;
  }
  return [
    ...(comOrigem > 0 ? [{ usd: comOrigem, agente: "antes do limite mensal" }] : []),
    ...(semOrigem > 0 ? [{ usd: semOrigem, agente: "antes do limite mensal, origem não registrada" }] : []),
  ];
}

export async function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const cfg = loadConfig();
  if (opts.workflow) cfg.workflow = opts.workflow;
  const wf = loadWorkflow(cfg);
  const mode = opts.mode ?? (process.env.ARMES_MODE as "demo" | "live" | undefined);
  const doApp = ambienteDoApp();
  const coreToken = (opts.coreToken ?? doApp.ARMES_CORE_TOKEN ?? "").trim() || undefined;
  // a chave do OpenRouter fica só nesta variável (memória); o Llm a recebe como ambiente próprio, sem tocar no process.env.
  // Com token local (app de desktop), chaves de provedor herdadas do ambiente são IGNORADAS: a chave só vem pelo POST,
  // então "remover a chave" desliga o modo real de verdade.
  const baseEnv = coreToken ? providerEnv(process.env) : process.env;
  let apiKey = opts.openrouterKey ?? doApp.ARMES_OPENROUTER_KEY ?? undefined;
  const envWithKey = (k: string | undefined) => (k ? { ...baseEnv, OPENROUTER_API_KEY: k } : baseEnv);
  // hasKey = há uma chave que o modelo de fato usa: a do app (POST) ou, sem token e fora do demo, a do ambiente
  const hasKey = () => !!apiKey || (llmMode !== "demo" && !!baseEnv.OPENROUTER_API_KEY);
  let saldoCache: { chave: string; em: number; saldo: SaldoOpenRouter } | undefined;
  // Sem chave e sem pedir o demo de propósito (ARMES_MODE=demo), o núcleo NÃO simula respostas: o que precisa de modelo recusa com 409.
  // O demo explícito segue valendo para testes e demonstrações.
  const demoExplicito = mode === "demo";
  const semChave = () => !demoExplicito && !hasKey();
  const exigeModelo = () => { if (semChave()) throw new HttpError(409, "Adicione a chave do OpenRouter nas Configurações para o Armes responder."); };
  const dbPath = opts.dbPath ?? process.env.ARMES_DB ?? resolve(ROOT, ".armes/armes.db");
  // banco ilegível não derruba a subida: os originais vão para armes.db.corrompido-<ts> e a subida recupera o que der do
  // arquivo principal + WAL (aviso em /api/health). Processo vendo o %APPDATA% virtualizado (app empacotado): recusa.
  const avisos: string[] = [];
  const aviso = abrirOuRecuperarBanco(dbPath);
  if (aviso) avisos.push(aviso);

  // configurações do usuário (modelos, ferramentas, skills, técnicas) e medições das execuções
  const dataDir = resolve(opts.dataDir ?? process.env.ARMES_DATA_DIR ?? (dbPath === ":memory:" ? resolve(ROOT, ".armes") : dirname(dbPath)));
  const ajustes = new Ajustes({ cfg, dataDir, dbPath, repoTecnicasDir: resolve(ROOT, "tecnicas"), eccDir: resolve(opts.bancadasDir ?? process.env.ARMES_BANCADAS_DIR ?? resolve(ROOT, "bancadas"), "ecc") });

  // projetos: tabelas próprias no mesmo arquivo SQLite; uma Session do núcleo por projeto e por bancada
  const projectStore = new ProjectStore(dbPath);
  // servidores e comandos que a última abertura deixou vivos porque caiu
  await encerrarOrfaos(projectStore.conexao);
  // a conta do mês é uma só, e todo `Llm` deste arquivo a recebe: nenhuma chamada paga fica de fora
  const mes = new LimiteMensal(projectStore.conexao, {
    limite: () => ajustes.limites().mensalUsd,
    simulado: () => llmMode === "demo",
    passo: () => {
      const chefe = ajustes.modeloDoChefe();
      return estimarTurno("modelo" in chefe ? ajustes.precoDe(chefe.modelo) : undefined, 0);
    },
    semente: (desde) => gastoAnterior(ajustes.metricas, desde),
  });
  const novoLlm = (c: ArmesConfig = cfg, chave = apiKey) => new Llm(c, mode, { env: envWithKey(chave), mes });
  let llm: Llm;
  try {
    llm = novoLlm();
  } catch (e) {
    // sem chave no modo real: solta o banco antes de desistir, senão o arquivo fica preso no Windows
    projectStore.close();
    ajustes.close();
    throw e;
  }
  let llmMode = llm.mode;
  const store = new Store(dbPath);
  // auditoria das ferramentas no mesmo arquivo SQLite (tabela tool_calls)
  const audit = new AuditLog(dbPath);
  const session = new Session(cfg, wf, llm, store, { audit, project: opts.project, askTimeoutMs: opts.askTimeoutMs });
  session.recover(); // reconcilia execuções que ficaram abertas quando o app foi fechado
  const uiDir = opts.uiDir ?? resolve(ROOT, "ui-dist");

  const desktop = desktopDoAmbiente(doApp);
  const projects = new ProjectManager({
    cfg,
    store,
    projects: projectStore,
    makeLlm: (c) => novoLlm(c),
    ajustes,
    mes,
    ...(desktop ? { desktop } : {}),
    // no demo não há busca: ela é uma chamada paga
    busca: { chave: () => (llmMode === "demo" ? undefined : (apiKey ?? baseEnv.OPENROUTER_API_KEY)), ...(opts.buscaFetch ? { fetch: opts.buscaFetch } : {}) },
    projectsDir: resolve(opts.projectsDir ?? process.env.ARMES_PROJECTS_DIR ?? resolve(ROOT, ".armes/projetos")),
    bancadasDir: resolve(opts.bancadasDir ?? process.env.ARMES_BANCADAS_DIR ?? resolve(ROOT, "bancadas")),
    // chat do projeto: workflow com ferramentas (Planner lê a pasta, aprovação, Implementer grava)
    userBancadasDir: resolve(dataDir, "bancadas"),
    agentesDir: resolve(opts.agentesDir ?? process.env.ARMES_AGENTES_DIR ?? resolve(ROOT, "agentes")),
    userAgentesDir: resolve(dataDir, "agentes"),
    ...((opts.modoPadrao ?? process.env.ARMES_MODO_PADRAO) === "conversa" || (opts.modoPadrao ?? process.env.ARMES_MODO_PADRAO) === "bancadas"
      ? { modoPadrao: (opts.modoPadrao ?? process.env.ARMES_MODO_PADRAO) as "conversa" | "bancadas" }
      : {}),
    propostasFile: resolve(dataDir, "propostas.json"),
    artefatosGlobaisDir: resolve(dataDir, "artefatos-globais"),
    chatWorkflow: loadGraphFile(resolve(ROOT, opts.projectWorkflow ?? process.env.ARMES_PROJECT_WORKFLOW ?? "workflows/plan-and-build.yaml")),
    audit,
    ...(opts.askTimeoutMs !== undefined ? { askTimeoutMs: opts.askTimeoutMs } : {}),
  });

  const readJson = (req: IncomingMessage, limit = PROJECT_BODY_LIMIT) =>
    new Promise<any>((ok, fail) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let over = false;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > limit) over = true;
        else chunks.push(c);
      });
      req.on("end", () => {
        if (over) return fail(new HttpError(413, `corpo grande demais (máximo ${Math.round(limit / 1024)} KB)`));
        const buf = Buffer.concat(chunks).toString("utf8");
        try {
          const v = buf ? JSON.parse(buf) : {};
          if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
          ok(v);
        } catch {
          fail(new HttpError(400, "JSON inválido: envie um objeto"));
        }
      });
      req.on("error", () => fail(new HttpError(400, "falha ao ler o corpo")));
    });

  /** SSE: histórico depois de `after`/Last-Event-ID e depois os eventos ao vivo; `id:` = seq. */
  const sse = (req: IncomingMessage, res: ServerResponse, history: (after: number) => any[], subscribe: (fn: (e: any) => void) => () => void) => {
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    res.flushHeaders(); // sem histórico, a página só saberia que está ligada no primeiro ping, 15 s depois
    const write = (e: any) => res.write(`${e.seq ? `id: ${e.seq}\n` : ""}data: ${JSON.stringify(e)}\n\n`);
    const url = new URL(req.url ?? "/", "http://localhost");
    const after = Number(url.searchParams.get("after") ?? req.headers["last-event-id"] ?? 0) || 0;
    for (const e of history(after)) write(e);
    const off = subscribe(write);
    const ping = setInterval(() => res.write(": ping\n\n"), 15000);
    req.on("close", () => {
      off();
      clearInterval(ping);
    });
  };

  /** Rotas novas (projetos, bancadas, uso, saúde, versão, chave, git). Devolve false se a rota não é delas. */
  async function projectApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const p = url.pathname;
    if (!/^\/api\/(projects|bancadas|usage|saldo|health|versao|config|settings|tecnicas|global)(\/|$)/.test(p)) return false;
    const method = req.method ?? "GET";
    const body = async () => {
      if (!isJsonType(req.headers["content-type"])) throw new HttpError(415, "use application/json");
      return readJson(req);
    };
    const only = (...m: string[]) => {
      if (!m.includes(method)) throw new HttpError(405, `método não permitido (use ${m.join(" ou ")})`);
    };

    if (p === "/api/health") {
      only("GET");
      json(res, 200, { ok: true, protocol: PROTOCOL_VERSION, mode: llmMode, hasKey: hasKey(), semChave: semChave(), projects: projects.list(true).length, ...(avisos.length ? { avisos } : {}) });
      return true;
    }
    if (p === "/api/versao") {
      // CHEF-23: contrato de versão e protocolo para a UI conferir compatibilidade
      only("GET");
      json(res, 200, {
        ok: true,
        protocol: PROTOCOL_VERSION,
        versao: "0.1.0",
        recursos: [
          "produto",
          "multiplataforma",
          "verificacao",
          "decisoes",
          "handoffs",
          "custos",
          "retrabalho",
          "git",
          "ciclo",
          "contratos",
          "entrega",
          "pendencias",
          "abrir-pasta",
          "reconhecimento",
          "observacoes",
          "mapa",
          "licoes",
          "stocktake",
          "niveis",
          "artefato-arquivo",
        ],
      });
      return true;
    }
    if (p === "/api/config/key") {
      only("POST", "DELETE");
      // só o processo principal do app (na mesma máquina, sem Origin de página) entrega ou tira a chave
      if (!isLoopback(req.socket.remoteAddress) || req.headers.origin) throw new HttpError(403, "a chave só pode ser enviada pelo processo local do app");
      if (method === "DELETE") {
        apiKey = undefined;
        projects.setLlmFactory((c) => novoLlm(c));
        try {
          const plain = novoLlm();
          llmMode = plain.mode;
          session.setLlm(plain);
          mes.limiteMudou(); // a tela passa da conta real para a simulada, ou de volta, sem esperar o próximo gasto
          json(res, 200, { ok: true, mode: llmMode, hasKey: hasKey() });
        } catch (e) {
          // ARMES_MODE=live sem chave: o núcleo fica sem modelo até a chave voltar
          json(res, 200, { ok: true, hasKey: hasKey(), warning: e instanceof Error ? e.message : String(e) });
        }
        return true;
      }
      const b = await body();
      if (typeof b.key !== "string" || !OPENROUTER_KEY.test(b.key.trim())) throw new HttpError(400, "chave do OpenRouter inválida (formato sk-or-...)");
      const key = b.key.trim();
      let next: Llm;
      try {
        next = novoLlm(cfg, key);
      } catch (e) {
        throw new HttpError(400, `não consegui usar a chave: ${e instanceof Error ? e.message : String(e)}`);
      }
      apiKey = key;
      llmMode = next.mode;
      // a sessão principal (UI antiga) também passa a usar a chave: já, se livre; senão quando o trabalho atual terminar
      session.setLlm(next);
      projects.setLlmFactory((c) => novoLlm(c));
      mes.limiteMudou();
      json(res, 200, { ok: true, mode: llmMode, hasKey: true });
      return true;
    }
    if (/^\/api\/(settings|tecnicas)(\/|$)/.test(p)) {
      await settingsApi(res, method, p, body, only);
      return true;
    }
    if (method === "POST" && /^\/api\/projects\/[^/]+\/benches\/[^/]+\/testar$/.test(p)) exigeModelo();
    if (await bancadasApi({ method, p, res, projects, body, json })) return true;
    if (await artefatosApi({ method, p, url, res, projects, body, json })) return true;
    if (await gitApi({ method, p, url, res, projects, body, json })) return true;
    if (await conversaApi({ method, p, url, res, projects, body, exigeModelo, json })) return true;
    if (p === "/api/bancadas") {
      only("GET");
      json(res, 200, projects.library());
      return true;
    }
    if (p === "/api/global" || p.startsWith("/api/global/")) {
      // chat global (fora dos projetos): consulta os chefes; nunca escreve em pasta de projeto (docs/API.md)
      const g = projects.global;
      if (p === "/api/global") {
        only("GET");
        json(res, 200, g.view());
      } else if (p === "/api/global/messages" || p === "/api/global/chat") {
        only("GET", "POST");
        if (method === "GET") json(res, 200, { messages: g.messages(), busy: g.isBusy });
        else { exigeModelo(); json(res, 202, g.send((await body()).text)); }
      } else if (p === "/api/global/decision") {
        only("POST");
        json(res, 200, g.decide(await body()));
      } else if (p === "/api/global/stop") {
        only("POST");
        json(res, 200, g.stop());
      } else if (p === "/api/global/pendencias") {
        // CHEF-20: consulta determinística de tudo que espera pelo usuário em todos os projetos (0 LLM)
        only("GET");
        json(res, 200, { ok: true, pendencias: g.pendencias() });
      } else if (p === "/api/global/events") {
        only("GET");
        sse(req, res, (after) => g.history(after), (fn) => g.subscribe(fn));
      } else throw new HttpError(404, "rota não encontrada");
      return true;
    }
    if (p === "/api/saldo") {
      // quanto ainda dá para gastar no OpenRouter (src/providers/saldo-openrouter.ts); cache de 1 min, ?fresco=1 força
      only("GET");
      const chave = apiKey ?? (llmMode !== "demo" ? baseEnv.OPENROUTER_API_KEY : undefined);
      if (!chave) { json(res, 200, { ok: false, motivo: llmMode === "demo" ? "modo demonstração" : "sem chave do OpenRouter" }); return true; }
      const fresco = url.searchParams.get("fresco") === "1";
      if (!fresco && saldoCache && saldoCache.chave === chave && Date.now() - saldoCache.em < 60_000) { json(res, 200, { ok: true, saldo: saldoCache.saldo }); return true; }
      try {
        const saldo = await consultarSaldoOpenRouter(chave, opts.saldoFetch);
        saldoCache = { chave, em: Date.now(), saldo };
        { json(res, 200, { ok: true, saldo }); return true; }
      } catch (e) {
        { json(res, 200, { ok: false, motivo: e instanceof Error ? e.message : "não consegui consultar o OpenRouter" }); return true; }
      }
    }
    if (p === "/api/usage") {
      only("GET");
      json(res, 200, projects.usage());
      return true;
    }
    if (p === "/api/projects") {
      only("GET", "POST");
      if (method === "GET") json(res, 200, projects.list(url.searchParams.get("archived") === "1"));
      else json(res, 201, projects.create(await body()));
      return true;
    }
    if (p === "/api/projects/open-folder") {
      // CHEF-22 + DESC-15: abre pasta existente em modo somente leitura sem criar README nem tocar em .git
      only("POST");
      json(res, 201, await projects.openFolder(await body()));
      return true;
    }
    const decMatch = p.match(/^\/api\/projects\/([^/]+)\/decisoes\/([^/]+)$/);
    if (decMatch) {
      only("PATCH");
      let pidDec: string;
      let did: string;
      try {
        pidDec = decodeURIComponent(decMatch[1]);
        did = decodeURIComponent(decMatch[2]);
      } catch {
        throw new HttpError(400, "id inválido");
      }
      json(res, 200, projects.atualizarDecisao(pidDec, did, await body()));
      return true;
    }
    const m = p.match(/^\/api\/projects\/([^/]+)(?:\/(tree|file|asset|board|messages|decision|stop|events|resumo|excluir|plataformas|verificacao|autonomia|custos|retrabalho|decisoes|handoffs|ciclo|contratos|integracao|revisao-final|entrega|confiar|reconhecimento|observacoes|mapa|benches|benches\/([^/]+)(?:\/(start|restore|reativar))?))?$/);
    if (!m) throw new HttpError(404, "rota não encontrada");
    let id: string;
    let bid: string | undefined;
    try {
      id = decodeURIComponent(m[1]);
      bid = m[3] !== undefined ? decodeURIComponent(m[3]) : undefined;
    } catch {
      throw new HttpError(400, "id inválido");
    }
    switch (m[2]) {
      case undefined:
        only("GET", "PATCH", "DELETE");
        if (method === "GET") json(res, 200, projects.view(id));
        else if (method === "PATCH") json(res, 200, projects.update(id, await body()));
        else json(res, 200, { ok: true, archived: true, project: projects.archive(id) });
        return true;
      case "tree":
        only("GET");
        json(res, 200, projects.tree(id));
        return true;
      case "file":
        only("GET");
        json(res, 200, projects.file(id, url.searchParams.get("path") ?? ""));
        return true;
      case "excluir":
        // excluir de vez (pasta e tudo do banco): { confirmar: <nome exato do projeto> }. DELETE no projeto só arquiva.
        only("POST");
        json(res, 200, await projects.excluir(id, ((await body()) as { confirmar?: unknown }).confirmar));
        return true;
      case "asset": {
        // imagem da pasta do projeto (o quadro usa <img src>: o token vai em ?token=, como no SSE)
        only("GET", "POST");
        if (method === "POST") {
          // imagem anexada a um cartão da descoberta em fases: { nome, dados (base64) } → referencias/<nome>
          if (!isJsonType(req.headers["content-type"])) throw new HttpError(415, "use application/json");
          json(res, 201, projects.salvarReferencia(id, await readJson(req, REFERENCIA_BODY_LIMIT)));
          return true;
        }
        const a = projects.asset(id, url.searchParams.get("path") ?? "");
        res.writeHead(200, { "content-type": a.mime, "content-length": String(a.size), "x-content-type-options": "nosniff", "cache-control": "private, max-age=300" });
        res.end(readFileSync(a.abs));
        return true;
      }
      case "board":
        only("GET", "PUT");
        if (method === "GET") json(res, 200, projects.board(id));
        else {
          if (!isJsonType(req.headers["content-type"])) throw new HttpError(415, "use application/json");
          json(res, 200, projects.saveBoard(id, await readJson(req, BOARD_BODY_LIMIT)));
        }
        return true;
      case "messages":
        only("POST");
        {
          exigeModelo();
          const b = await body();
          json(res, 202, projects.send(id, b.text, b.bench, b.tier, b.anexos, b.modelo, b.esforco, { nivel: b.nivel, soNesta: b.soNesta, ultracode: b.ultracode }));
        }
        return true;
      case "decision":
        only("POST");
        json(res, 200, projects.decide(id, await body(), exigeModelo));
        return true;
      case "stop":
        only("POST");
        json(res, 200, projects.stop(id));
        return true;
      case "resumo":
        // resumo de estado do chefe do projeto (derivado, sem custo de modelo)
        only("GET");
        json(res, 200, projects.resumo(id));
        return true;
      case "plataformas":
        only("PATCH");
        json(res, 200, projects.atualizarPlataformas(id, await body()));
        return true;
      case "verificacao": {
        only("PATCH");
        const b = await body();
        json(res, 200, projects.setVerificacao(id, b.nivel, typeof b.bench === "string" ? b.bench : undefined));
        return true;
      }
      case "autonomia": {
        only("POST");
        const b = await body();
        json(res, 200, projects.pausarAutonomia(id, typeof b.pausado === "boolean" ? b.pausado : true));
        return true;
      }
      case "custos":
        only("GET");
        json(res, 200, projects.custos(id));
        return true;
      case "retrabalho":
        only("GET");
        json(res, 200, projects.retrabalho(id));
        return true;
      case "decisoes":
        only("GET", "POST");
        if (method === "GET") {
          json(res, 200, {
            decisoes: projects.listarDecisoes(id, {
              ...(url.searchParams.get("status") ? { status: url.searchParams.get("status")! } : {}),
              ...(url.searchParams.get("tipo") ? { tipo: url.searchParams.get("tipo")! } : {}),
              ...(url.searchParams.get("bancada") ? { bancada: url.searchParams.get("bancada")! } : {}),
              ...(url.searchParams.get("tema") ? { tema: url.searchParams.get("tema")! } : {}),
              ...(url.searchParams.get("naoRevisadas") === "1" ? { apenasNaoRevisadas: true } : {}),
            }),
          });
        } else {
          json(res, 201, projects.registrarDecisaoManual(id, await body()));
        }
        return true;
      case "handoffs":
        only("GET");
        json(res, 200, {
          handoffs: projects.listarHandoffs(id, {
            ...(url.searchParams.get("bancada") ? { bancada: url.searchParams.get("bancada")! } : {}),
            ...(url.searchParams.get("ativos") === "1" ? { apenasAtivos: true } : {}),
          }),
        });
        return true;
      case "ciclo":
        only("GET");
        json(res, 200, { ok: true, ciclo: projects.ciclo(id) });
        return true;
      case "contratos":
        only("GET");
        json(res, 200, { ok: true, ...projects.contratosDoProjeto(id) });
        return true;
      case "integracao": {
        only("POST");
        const b = String(req.headers["content-length"] ?? "0") === "0" && !req.headers["content-type"] ? {} : await body();
        json(res, 200, await projects.rodarIntegracao(id, { rodarComandos: b.rodarComandos !== false }));
        return true;
      }
      case "revisao-final": {
        only("POST");
        const b = String(req.headers["content-length"] ?? "0") === "0" && !req.headers["content-type"] ? {} : await body();
        json(
          res,
          200,
          await projects.rodarRevisaoFinal(id, {
            ...(typeof b.diffCompleto === "string" ? { diffCompleto: b.diffCompleto } : {}),
            rodarComandos: b.rodarComandos !== false,
          }),
        );
        return true;
      }
      case "entrega": {
        only("POST");
        const b = String(req.headers["content-length"] ?? "0") === "0" && !req.headers["content-type"] ? {} : await body();
        json(
          res,
          200,
          await projects.avaliarEntrega(id, {
            abrirCartao: b.abrirCartao !== false,
            rodarComandos: b.rodarComandos !== false,
          }),
        );
        return true;
      }
      case "confiar":
        only("POST");
        json(res, 200, projects.confiarPasta(id));
        return true;
      case "reconhecimento":
        only("GET");
        json(res, 200, projects.reconhecimento(id));
        return true;
      case "observacoes": {
        only("GET");
        const tipo = url.searchParams.get("tipo") ?? undefined;
        const bancada = url.searchParams.get("bancada") ?? undefined;
        const incluirSensiveis = url.searchParams.get("incluirSensiveis") === "1";
        const limite = url.searchParams.get("limite") ? Number(url.searchParams.get("limite")) : undefined;
        json(res, 200, {
          ok: true,
          observacoes: projects.listarObservacoes(id, {
            ...(tipo ? { tipo: tipo as any } : {}),
            ...(bancada ? { bancada } : {}),
            ...(incluirSensiveis ? { incluirSensiveis: true } : {}),
            ...(limite && Number.isFinite(limite) ? { limite } : {}),
          }),
        });
        return true;
      }
      case "mapa": {
        only("GET");
        const acao = url.searchParams.get("acao") ?? "esboco";
        const alvo = url.searchParams.get("alvo") ?? undefined;
        const arquivo = url.searchParams.get("arquivo") ?? undefined;
        const profRaw = url.searchParams.get("profundidade");
        const profundidade = profRaw ? Number(profRaw) : undefined;
        json(res, 200, projects.consultarMapa(id, { acao, alvo, arquivo, profundidade }));
        return true;
      }
      case "benches":
        // anexa uma bancada da biblioteca ao projeto ({ id }), com a validação do tipo
        only("POST");
        json(res, 201, projects.addBench(id, await body()));
        return true;
      case "events":
        only("GET");
        projects.view(id); // 404 se não existe
        sse(req, res, (after) => projects.history(id, after), (fn) => projects.subscribe(id, fn));
        return true;
      default: {
        only("POST", "DELETE");
        if (method === "DELETE") {
          if (m[4]) throw new HttpError(405, "método não permitido");
          json(res, 200, projects.removeBench(id, bid!));
          return true;
        }
        if (!m[4]) throw new HttpError(404, "rota não encontrada");
        if (m[4] === "restore") {
          json(res, 200, await projects.restoreBench(id, bid!, (await body()).snapshotId));
          return true;
        }
        if (m[4] === "reativar") {
          json(res, 200, projects.reativarBancada(id, bid!));
          return true;
        }
        const b = String(req.headers["content-length"] ?? "0") === "0" && !req.headers["content-type"] ? {} : await body();
        exigeModelo();
        json(res, 202, await projects.startBench(id, bid!, b.task));
        return true;
      }
    }
  }

  /** Configurações e técnicas (docs/API.md, seção "Configurações"). Tudo sob o token, como o resto de /api. */
  async function settingsApi(res: ServerResponse, method: string, p: string, body: () => Promise<any>, only: (...m: string[]) => void) {
    const dec = (x: string) => {
      try {
        return decodeURIComponent(x);
      } catch {
        throw new HttpError(400, "id inválido");
      }
    };
    let m: RegExpMatchArray | null;
    if (p === "/api/settings") {
      only("GET");
      return json(res, 200, ajustes.view());
    }
    if (p === "/api/settings/models") {
      only("PUT");
      const v = ajustes.setModelos(await body());
      mes.limiteMudou(); // religa na tela os botões que esperavam saldo
      return json(res, 200, v);
    }
    if ((m = p.match(/^\/api\/settings\/tools\/([^/]+)$/))) {
      only("PATCH");
      return json(res, 200, ajustes.patchTool(dec(m[1]), await body()));
    }
    if (p === "/api/settings/skills") {
      only("POST");
      return json(res, 201, ajustes.criarSkill(await body()));
    }
    if ((m = p.match(/^\/api\/settings\/skills\/([^/]+)$/))) {
      only("PATCH", "DELETE");
      if (method === "DELETE") return json(res, 200, ajustes.removerSkill(dec(m[1])));
      return json(res, 200, ajustes.patchSkill(dec(m[1]), await body()));
    }
    if (p === "/api/tecnicas") {
      only("GET");
      return json(res, 200, ajustes.tecnicasView());
    }
    if (p === "/api/tecnicas/reload") {
      only("POST");
      return json(res, 200, ajustes.reload());
    }
    if (p === "/api/tecnicas/stocktake") {
      // ECON-21: inventário periódico determinístico somente leitura (0 LLM)
      only("GET");
      return json(res, 200, { ok: true, relatorio: projects.stocktakeTecnicas() });
    }
    if (p === "/api/tecnicas/licoes") {
      // ECON-16: lista propostas de lições aprendidas (tela de Técnicas)
      only("GET");
      return json(res, 200, { ok: true, licoes: projects.listarLicoes() });
    }
    if (p === "/api/tecnicas/licoes/sincronizar") {
      only("POST");
      return json(res, 200, { ok: true, ...projects.sincronizarLicoes() });
    }
    if ((m = p.match(/^\/api\/tecnicas\/licoes\/([^/]+)\/decidir$/))) {
      only("POST");
      const b = await body();
      const decLicao = b.decisao === "aprovar" || b.decisao === "rejeitar" ? b.decisao : null;
      if (!decLicao) throw new HttpError(400, "decisao precisa ser 'aprovar' ou 'rejeitar'");
      return json(res, 200, {
        ok: true,
        licao: projects.decidirLicao(dec(m[1]), decLicao, typeof b.motivo === "string" ? b.motivo : undefined),
      });
    }
    if ((m = p.match(/^\/api\/tecnicas\/([^/]+)\/metricas$/))) {
      only("GET");
      return json(res, 200, ajustes.metricasDe(dec(m[1])));
    }
    if ((m = p.match(/^\/api\/tecnicas\/([^/]+)$/))) {
      only("PATCH");
      return json(res, 200, ajustes.patchTecnica(dec(m[1]), await body()));
    }
    throw new HttpError(404, "rota não encontrada");
  }

  const json = (res: ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const readBody = (req: IncomingMessage) =>
    new Promise<any>((ok, fail) => {
      let buf = "";
      req.on("data", (c) => {
        buf += c;
        if (buf.length > 1_000_000) fail(new Error("corpo grande demais"));
      });
      req.on("end", () => {
        try {
          ok(buf ? JSON.parse(buf) : {});
        } catch (e) {
          fail(e);
        }
      });
    });

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const origin = req.headers.origin;
    // Host válido = 127.0.0.1:<porta> ou localhost:<porta>. Sem token, outro Host (DNS rebinding: evil.com resolvendo
    // para 127.0.0.1) é recusado; com ou sem token, "mesma origem" só vale com Host válido.
    const myPort = (server.address() as { port?: number } | null)?.port;
    const host = String(req.headers.host ?? "").toLowerCase();
    const hostOk = host === `127.0.0.1:${myPort}` || host === `localhost:${myPort}`;
    if (!coreToken && !hostOk) return json(res, 403, { error: "cabeçalho Host não permitido (use 127.0.0.1 ou localhost com a porta do núcleo)" });
    // Só aceita a própria página (mesma origem), o app Electron (sem Origin) ou o Vite em dev.
    if (origin) {
      const same = hostOk && origin === `http://${host}`;
      if (!same && !DEV_ORIGIN.test(origin) && origin !== DESKTOP_ORIGIN) return json(res, 403, { error: "origem não permitida" });
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-headers", "content-type, last-event-id, x-armes-token");
      res.setHeader("access-control-allow-methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }

    // token local: a página recebe pelo preload, a ponte passa ao processo do núcleo (docs/API.md, "Token local")
    if (coreToken && (url.pathname.startsWith("/api/") || url.pathname === "/events") && !(url.pathname === "/api/health" && req.method === "GET")) {
      const h = req.headers["x-armes-token"];
      const given = (Array.isArray(h) ? h[0] : h) ?? url.searchParams.get("token") ?? "";
      if (!given || !sameToken(given, coreToken)) {
        res.setHeader("www-authenticate", "X-Armes-Token");
        return json(res, 401, { error: "token do núcleo ausente ou inválido (cabeçalho x-armes-token ou ?token=)" });
      }
    }

    try {
      if (await projectApi(req, res, url)) return;
    } catch (e) {
      if (e instanceof HttpError || e instanceof ProjectError || e instanceof ProjectFileError || e instanceof AjustesError) return json(res, e.status, { error: e.message, ...(e instanceof ProjectError && e.codigo ? { codigo: e.codigo } : {}) });
      console.error("[armes] erro na rota", url.pathname, e instanceof Error ? e.message : e);
      return json(res, 500, { error: "erro interno" });
    }

    try {
      if (url.pathname === "/api/info") return json(res, 200, session.info());

      // rotas antigas: sem o caminho absoluto da pasta (só o nome dela)
      if (req.method === "GET" && url.pathname === "/api/sessions") return json(res, 200, session.sessions().map(hidePath));

      if (url.pathname === "/events") {
        // ?session=<id>: só os eventos dessa sessão, com `seq` (e `id:`) numerado dentro dela; sem ele, o log global
        const sid = url.searchParams.get("session");
        if (sid && !session.sessions().some((x) => x.id === sid)) return json(res, 404, { error: "sessão não encontrada" });
        res.writeHead(200, {
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        });
        const write = (e: any) => res.write(`${e.seq ? `id: ${e.seq}\n` : ""}data: ${JSON.stringify(e)}\n\n`);
        const after = Number(url.searchParams.get("after") ?? req.headers["last-event-id"] ?? 0) || 0;
        if (sid) for (const e of session.sessionHistory(sid, after)) write(e);
        else for (const e of session.history(after)) write(e);
        const off = session.subscribe(
          sid
            ? (e: any) => {
                if (e.session !== sid) return;
                write(e.sseq !== undefined ? { ...e, seq: e.sseq } : e);
              }
            : write,
        );
        const ping = setInterval(() => res.write(": ping\n\n"), 15000);
        req.on("close", () => {
          off();
          clearInterval(ping);
        });
        return;
      }

      if (req.method === "POST") {
        if (!isJsonType(req.headers["content-type"]))
          return json(res, 415, { error: "use application/json" });
        const body = await readBody(req);
        if (url.pathname === "/api/message") {
          if (semChave()) return json(res, 409, { error: "Adicione a chave do OpenRouter nas Configurações para o Armes responder." });
          const r = session.send(String(body.text ?? ""));
          return json(res, 202, { ok: true, ...(r.queued ? { queued: true, position: r.position } : {}) });
        }
        if (url.pathname === "/api/new") {
          const ok = session.newConversation();
          return json(res, ok ? 200 : 409, { ok });
        }
        if (url.pathname === "/api/decision") {
          const ok = session.decide(
            body.kind === "revise"
              ? { kind: "revise", feedback: String(body.feedback ?? "").trim() || "refine o plano" }
              : body.kind === "approve"
                ? { kind: "approve" }
                : { kind: "reject" },
          );
          return json(res, ok ? 200 : 409, { ok });
        }
        if (url.pathname === "/api/stop") {
          const r = session.stop();
          return json(res, 200, { ok: true, discarded: r.discarded });
        }
        if (url.pathname === "/api/permission") {
          if (typeof body.id !== "string" || typeof body.allow !== "boolean") return json(res, 400, { error: "use { id: string, allow: boolean, remember?: \"session\" }" });
          if (body.remember !== undefined && body.remember !== "session") return json(res, 400, { error: 'remember aceita só "session"' });
          const ok = session.answerPermission(body.id, body.allow, body.remember);
          return json(res, ok ? 200 : 404, ok ? { ok } : { ok, error: "pedido de permissão inexistente ou já decidido" });
        }
        if (url.pathname === "/api/mode") {
          const ok = session.setPermissionMode(String(body.mode ?? ""));
          return json(res, ok ? 200 : 400, ok ? { ok, mode: session.permissionMode } : { ok, error: "modo inválido (default, acceptEdits, plan, autonomous)" });
        }
        const resume = url.pathname.match(/^\/api\/sessions\/([^/]+)\/resume$/);
        if (resume) {
          const r = session.resumeSession(decodeURIComponent(resume[1]));
          if (r.ok) return json(res, 200, { ...r, session: hidePath(r.session) });
          return json(res, r.reason === "busy" ? 409 : 404, { ok: false, error: r.reason === "busy" ? "há uma execução em andamento" : "sessão não encontrada" });
        }
        return json(res, 404, { error: "não encontrado" });
      }

      // /api/* que não existe: 404 em JSON (nunca o HTML do app com 200)
      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return json(res, 404, { error: "rota não encontrada" });
      // arquivos estáticos da UI
      const rel = normalize(url.pathname).replace(/^(\.\.[/\\])+/, "");
      let file = join(uiDir, rel);
      if (!file.startsWith(uiDir) || !existsSync(file) || statSync(file).isDirectory()) file = join(uiDir, "index.html");
      if (!existsSync(file)) {
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
        return res.end("UI ainda não compilada. Rode: npm run build:ui");
      }
      res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(readFileSync(file));
    } catch (e) {
      json(res, 400, { error: e instanceof Error ? e.message : String(e) });
    }
  });

  const port = await new Promise<number>((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port ?? 4317, "127.0.0.1", () => ok((server.address() as any).port));
  });

  return {
    server,
    session,
    projects,
    ajustes,
    mes,
    port,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections?.();
        server.close(async () => {
          await projects.close(session);
          projectStore.close();
          ajustes.close();
          store.close();
          audit.close();
          ok();
        });
      }),
  };
}
