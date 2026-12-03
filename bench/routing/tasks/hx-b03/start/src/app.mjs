import { createRouter } from "./router.mjs";
import { createDb } from "./db.mjs";
import { createAudit } from "./audit.mjs";
import { authenticate } from "./auth.mjs";
import { registerProjectRoutes } from "./routes/projects.mjs";
import { registerDocumentRoutes } from "./routes/documents.mjs";

export function createApp({ users, seed }) {
  const router = createRouter();
  const db = createDb(seed);
  const audit = createAudit();
  registerProjectRoutes(router);
  registerDocumentRoutes(router);
  function request(req) {
    const m = router.match(req.method, req.path);
    if (!m) return { status: 404, body: { error: "rota desconhecida" } };
    const user = authenticate(req, users);
    if (!user) return { status: 401, body: { error: "não autenticado" } };
    return m.handler({ req, user, db, audit, params: m.params });
  }
  return { request, audit, db };
}
