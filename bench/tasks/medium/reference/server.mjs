import http from "node:http";
import { Store } from "./src/store.mjs";
import { HttpError } from "./src/errors.mjs";
import * as svc from "./src/service.mjs";

export function createServer({ dataFile, tokens = { "secret-a": "alice", "secret-b": "bob" } } = {}) {
  const store = new Store(dataFile);
  const send = (res, status, body) => {
    if (status === 204) { res.writeHead(204); return res.end(); }
    res.writeHead(status, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((ok, no) => {
    let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => {
      if (!s.trim()) return ok({});
      try { const j = JSON.parse(s); ok(j && typeof j === "object" && !Array.isArray(j) ? j : (() => { throw 0; })()); } catch { no(new HttpError(400, "bad_json", "JSON inválido")); }
    });
  });
  const routes = [
    ["POST", /^\/tasks$/, async (o, _m, req) => [201, svc.createTask(store, o, await readBody(req))]],
    ["GET", /^\/tasks$/, (o, _m, _r, url) => [200, svc.listTasks(store, o, url.searchParams)]],
    ["GET", /^\/tasks\/([^/]+)$/, (o, m) => [200, svc.getTask(store, o, m[1])]],
    ["PATCH", /^\/tasks\/([^/]+)$/, async (o, m, req) => [200, svc.patchTask(store, o, m[1], await readBody(req))]],
    ["DELETE", /^\/tasks\/([^/]+)$/, (o, m) => { svc.getTask(store, o, m[1]); store.delete(m[1]); return [204]; }],
    ["POST", /^\/tasks\/([^/]+)\/transition$/, async (o, m, req) => [200, svc.transition(store, o, m[1], await readBody(req))]],
    ["GET", /^\/stats$/, (o, _m, req) => { const h = req.headers["x-today"]; return [200, svc.stats(store, o, /^\d{4}-\d{2}-\d{2}$/.test(h ?? "") ? h : new Date().toISOString().slice(0, 10))]; }],
  ];
  return http.createServer(async (req, res) => {
    try {
      const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
      const owner = m && Object.hasOwn(tokens, m[1]) ? tokens[m[1]] : null;
      if (!owner) throw new HttpError(401, "unauthorized", "token ausente ou inválido");
      const url = new URL(req.url, "http://x");
      let pathHit = false;
      for (const [method, re, fn] of routes) {
        const mm = re.exec(url.pathname);
        if (!mm) continue;
        pathHit = true;
        if (method !== req.method) continue;
        const [status, body] = await fn(owner, mm, req, url);
        return send(res, status, body);
      }
      throw pathHit ? new HttpError(405, "method_not_allowed", "método não permitido") : new HttpError(404, "not_found", "rota não encontrada");
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: { code: e.code, message: e.message, ...(e.fields && { fields: e.fields }) } });
      send(res, 500, { error: { code: "internal", message: String(e.message) } });
    }
  });
}
