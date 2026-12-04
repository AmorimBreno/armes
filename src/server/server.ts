import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import { AuditLog } from "../agent/permissions.js";
import { loadConfig, loadWorkflow, ROOT } from "../core/config.js";
import { Llm } from "../core/llm.js";
import { Session } from "../core/session.js";
import { Store } from "../core/store.js";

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
}

export interface RunningServer {
  server: Server;
  session: Session;
  port: number;
  close(): Promise<void>;
}

const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1):5173$/;

export async function startServer(opts: ServerOptions = {}): Promise<RunningServer> {
  const cfg = loadConfig();
  if (opts.workflow) cfg.workflow = opts.workflow;
  const wf = loadWorkflow(cfg);
  const llm = new Llm(cfg, opts.mode ?? (process.env.ARMES_MODE as "demo" | "live" | undefined));
  const dbPath = opts.dbPath ?? process.env.ARMES_DB ?? resolve(ROOT, ".armes/armes.db");
  const store = new Store(dbPath);
  // auditoria das ferramentas no mesmo arquivo SQLite (tabela tool_calls)
  const audit = new AuditLog(dbPath);
  const session = new Session(cfg, wf, llm, store, { audit, project: opts.project, askTimeoutMs: opts.askTimeoutMs });
  session.recover(); // reconcilia execuções que ficaram abertas quando o app foi fechado
  const uiDir = opts.uiDir ?? resolve(ROOT, "ui-dist");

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
    // Só aceita a própria página (mesma origem), o app Electron (sem Origin) ou o Vite em dev.
    if (origin) {
      const same = origin === `http://${req.headers.host}`;
      if (!same && !DEV_ORIGIN.test(origin)) return json(res, 403, { error: "origem não permitida" });
      res.setHeader("access-control-allow-origin", origin);
      res.setHeader("access-control-allow-headers", "content-type");
    }
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }

    try {
      if (url.pathname === "/api/info") return json(res, 200, session.info());

      if (req.method === "GET" && url.pathname === "/api/sessions") return json(res, 200, session.sessions());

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
        if (!String(req.headers["content-type"] ?? "").startsWith("application/json"))
          return json(res, 415, { error: "use application/json" });
        const body = await readBody(req);
        if (url.pathname === "/api/message") {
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
          if (r.ok) return json(res, 200, r);
          return json(res, r.reason === "busy" ? 409 : 404, { ok: false, error: r.reason === "busy" ? "há uma execução em andamento" : "sessão não encontrada" });
        }
        return json(res, 404, { error: "não encontrado" });
      }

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
    port,
    close: () =>
      new Promise((ok) => {
        server.closeAllConnections?.();
        server.close(() => {
          store.close();
          audit.close();
          ok();
        });
      }),
  };
}
