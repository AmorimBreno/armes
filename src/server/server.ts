import { createHash, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { AuditLog } from "../agent/permissions.js";
import { desktopDoAmbiente } from "../conversa/ferramentas/desktop.js";
import { encerrarOrfaos } from "../conversa/ferramentas/processos.js";
import { Ajustes, AjustesError } from "../ajustes/index.js";
import { loadConfig, ROOT } from "../core/config.js";
import { estimarTurno } from "../core/conta-mes.js";
import { Llm } from "../core/llm.js";
import type { ArmesConfig } from "../core/types.js";
import { LimiteMensal } from "../tecnicas/limite-mensal.js";
import type { MetricStore } from "../tecnicas/metricas.js";
import { Store } from "../core/store.js";
import { abrirOuRecuperarBanco } from "../core/banco.js";
import { PROTOCOL_VERSION } from "../core/types.js";
import { ProjectFileError } from "../projects/files.js";
import { REFERENCIA_BODY_LIMIT } from "../projects/imagens.js";
import { BOARD_MAX_CHARS, ProjectError, ProjectManager } from "../projects/manager.js";
import { ProjectStore } from "../projects/store.js";
import { artefatosApi } from "./artefatos-api.js";
import { ambienteDoApp } from "../agent/segredos.js";
import { gitApi } from "./git-api.js";
import { conversaApi } from "./conversa-api.js";
import { consultarSaldoOpenRouter, type SaldoOpenRouter } from "../providers/saldo-openrouter.js";

export interface ServerOptions {
  port?: number;
  dbPath?: string;
  mode?: "demo" | "live";
  /** espera pela resposta a um pedido de permissão antes de negar (ms) */
  askTimeoutMs?: number;
  /** pasta das pastas dos projetos (padrão: ARMES_PROJECTS_DIR ou .armes/projetos) */
  projectsDir?: string;
  /** skills do ECC (padrão: ARMES_ECC_DIR ou skills-ecc/ do repositório) */
  eccDir?: string;
  /** chave do OpenRouter (padrão: ARMES_OPENROUTER_KEY). Fica só na memória do processo e nunca é registrada. */
  openrouterKey?: string;
  /** fetch da consulta de saldo do OpenRouter (testes) */
  saldoFetch?: typeof fetch;
  /** fetch da busca na web do chat (testes) */
  buscaFetch?: typeof fetch;
  /**
   * Token local (padrão: ARMES_CORE_TOKEN). Definido: toda rota `/api/*` (menos `GET /api/health`) exige
   * o cabeçalho `x-armes-token` ou `?token=`; sem ele, 401. Indefinido: sem exigência (comportamento antigo).
   */
  coreToken?: string;
  /**
   * Pasta de dados do usuário (padrão: ARMES_DATA_DIR ou a pasta do banco): `config.json` (Configurações) e
   * `agentes/` (especialistas e skills do usuário). No app de desktop é o userData (a pasta do armes.db).
   */
  dataDir?: string;
  /** especialistas do chat simples (padrão: ARMES_AGENTES_DIR ou agentes/ do repositório) */
  agentesDir?: string;
}

export interface RunningServer {
  server: Server;
  /** "demo" = respostas simuladas; muda quando a chave chega ou sai */
  readonly mode: "demo" | "live";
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

  // configurações do usuário (modelos, limites, skills) e medições das execuções
  const dataDir = resolve(opts.dataDir ?? process.env.ARMES_DATA_DIR ?? (dbPath === ":memory:" ? resolve(ROOT, ".armes") : dirname(dbPath)));
  const agentesDir = resolve(opts.agentesDir ?? process.env.ARMES_AGENTES_DIR ?? resolve(ROOT, "agentes"));
  const eccDir = resolve(opts.eccDir ?? process.env.ARMES_ECC_DIR ?? resolve(ROOT, "skills-ecc"));
  const ajustes = new Ajustes({ cfg, dataDir, dbPath, skillsDoApp: [{ dir: resolve(agentesDir, "skills"), origem: "armes" }, { dir: resolve(eccDir, "skills"), origem: "ecc" }] });

  // projetos: tabelas próprias no mesmo arquivo SQLite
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
    agentesDir,
    eccDir,
    userAgentesDir: resolve(dataDir, "agentes"),
    artefatosGlobaisDir: resolve(dataDir, "artefatos-globais"),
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

  /** Todas as rotas de `/api`. Devolve false se a rota não é daqui. */
  async function projectApi(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const p = url.pathname;
    if (!/^\/api\/(projects|usage|saldo|health|versao|config|settings|global)(\/|$)/.test(p)) return false;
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
      // contrato de versão e protocolo para a UI conferir compatibilidade
      only("GET");
      json(res, 200, {
        ok: true,
        protocol: PROTOCOL_VERSION,
        versao: "0.1.0",
        recursos: ["multiplataforma", "custos", "git", "pendencias", "abrir-pasta", "reconhecimento", "niveis", "artefato-arquivo", "conversas"],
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
      projects.setLlmFactory((c) => novoLlm(c));
      mes.limiteMudou();
      json(res, 200, { ok: true, mode: llmMode, hasKey: true });
      return true;
    }
    if (/^\/api\/settings(\/|$)/.test(p)) {
      await settingsApi(res, method, p, body, only);
      return true;
    }
    if (await artefatosApi({ method, p, url, res, projects, body, json })) return true;
    if (await gitApi({ method, p, url, res, projects, body, json })) return true;
    if (await conversaApi({ method, p, url, res, projects, body, exigeModelo, json })) return true;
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
        // tudo que espera pelo usuário em todos os projetos, sem modelo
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
      // abre pasta existente em modo somente leitura sem criar README nem tocar em .git
      only("POST");
      json(res, 201, await projects.openFolder(await body()));
      return true;
    }
    if (p === "/api/projects/conversas") {
      // conversa que não é projeto: { tipo: "conversa", pai } | { tipo: "pasta", dir, confiar? } | { tipo: "chat" }, com name? e nivel?
      only("POST");
      json(res, 201, projects.criarConversa(await body()));
      return true;
    }
    const m = p.match(/^\/api\/projects\/([^/]+)(?:\/(tree|file|asset|board|messages|decision|stop|events|resumo|excluir|plataformas|custos|confiar|reconhecimento))?$/);
    if (!m) throw new HttpError(404, "rota não encontrada");
    let id: string;
    try {
      id = decodeURIComponent(m[1]);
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
          // imagem colada no chat: { nome, dados (base64) } → referencias/<nome>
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
          json(res, 202, projects.send(id, b.text, { anexos: b.anexos, modelo: b.modelo, esforco: b.esforco, nivel: b.nivel, soNesta: b.soNesta, ultracode: b.ultracode }));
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
      case "custos":
        only("GET");
        json(res, 200, projects.custos(id));
        return true;
      case "confiar":
        only("POST");
        json(res, 200, projects.confiarPasta(id));
        return true;
      case "reconhecimento":
        only("GET");
        json(res, 200, projects.reconhecimento(id));
        return true;
      case "events":
        only("GET");
        projects.view(id); // 404 se não existe
        sse(req, res, (after) => projects.history(id, after), (fn) => projects.subscribe(id, fn));
        return true;
    }
    throw new HttpError(404, "rota não encontrada");
  }

  /** Configurações (docs/API.md, seção "Configurações"). Tudo sob o token, como o resto de /api. */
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
    if (p === "/api/settings/skills") {
      only("POST");
      return json(res, 201, ajustes.criarSkill(await body()));
    }
    if ((m = p.match(/^\/api\/settings\/skills\/([^/]+)$/))) {
      only("DELETE");
      return json(res, 200, ajustes.removerSkill(dec(m[1])));
    }
    throw new HttpError(404, "rota não encontrada");
  }

  const json = (res: ServerResponse, code: number, body: unknown) => {
    res.writeHead(code, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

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
    if (coreToken && url.pathname.startsWith("/api/") && !(url.pathname === "/api/health" && req.method === "GET")) {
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

    json(res, 404, { error: "rota não encontrada" });
  });

  const port = await new Promise<number>((ok, fail) => {
    server.once("error", fail);
    server.listen(opts.port ?? 4317, "127.0.0.1", () => ok((server.address() as any).port));
  });

  return {
    server,
    get mode() {
      return llmMode;
    },
    projects,
    ajustes,
    mes,
    port,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections?.();
        server.close(async () => {
          await projects.close();
          projectStore.close();
          ajustes.close();
          store.close();
          audit.close();
          ok();
        });
      }),
  };
}
