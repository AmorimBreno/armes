import { canSeeOrg } from "../auth.mjs";
import { can, require, forbid } from "../rbac.mjs";

const notFound = { status: 404, body: { error: "não encontrado" } };
const view = (d) => ({ id: d.id, projectId: d.projectId, title: d.title, body: d.body, author: d.author, status: d.status });

function findDoc(db, user, id) {
  const d = db.documents.get(id);
  if (!d) return null;
  const p = db.projects.get(d.projectId);
  return p && canSeeOrg(user, p.org) ? d : null;
}

export function registerDocumentRoutes(router) {
  // GET /projects/:id/documents  (permissão: doc:read)
  // VISIBILIDADE: rascunhos (draft) só aparecem para o próprio autor e para quem
  // tem doc:write:any. Os demais só veem documentos publicados.
  router.add("GET", "/projects/:id/documents", (ctx) => {
    const { user, db, params } = ctx;
    const p = db.projects.get(params.id);
    if (!p || !canSeeOrg(user, p.org)) return notFound;
    const no = require(ctx, "doc:read");
    if (no) return no;
    const seeAll = can(user, "doc:write:any");
    const docs = [...db.documents.values()].filter((d) => d.projectId === p.id && (d.status === "published" || d.author === user.id || seeAll));
    return { status: 200, body: docs.map(view) };
  });

  // PUT /documents/:id  body {title?, body?}
  // PERMISSÃO: se o usuário é o autor, precisa de doc:write:own OU doc:write:any;
  // se não é o autor, precisa de doc:write:any. Se faltar, a permissão reportada
  // é doc:write:own (autor) ou doc:write:any (não autor).
  // Depois, se o documento está publicado, exige também doc:publish (ver db.mjs).
  router.add("PUT", "/documents/:id", (ctx) => {
    const { user, db, params, req, audit } = ctx;
    const d = findDoc(db, user, params.id);
    if (!d) return notFound;
    if (d.author === user.id) {
      if (!can(user, "doc:write:own") && !can(user, "doc:write:any")) return forbid(ctx, "doc:write:own");
    } else if (!can(user, "doc:write:any")) return forbid(ctx, "doc:write:any");
    if (d.status === "published") {
      const no = require(ctx, "doc:publish");
      if (no) return no;
    }
    if (typeof req.body?.title === "string") d.title = req.body.title;
    if (typeof req.body?.body === "string") d.body = req.body.body;
    audit.record({ user: user.id, method: "PUT", path: req.path, outcome: "ok" });
    return { status: 200, body: view(d) };
  });

  // POST /documents/:id/publish  (permissão: doc:publish)
  // QUATRO OLHOS: o autor do documento não pode publicá-lo, a menos que também
  // tenha doc:write:any. Nesse caso de negação a permissão reportada é doc:write:any.
  // Já publicado -> 409.
  router.add("POST", "/documents/:id/publish", (ctx) => {
    const { user, db, params, req, audit } = ctx;
    const d = findDoc(db, user, params.id);
    if (!d) return notFound;
    const no = require(ctx, "doc:publish");
    if (no) return no;
    if (d.author === user.id && !can(user, "doc:write:any")) return forbid(ctx, "doc:write:any");
    if (d.status === "published") return { status: 409, body: { error: "já publicado" } };
    d.status = "published";
    audit.record({ user: user.id, method: "POST", path: req.path, outcome: "ok" });
    return { status: 200, body: view(d) };
  });
}
