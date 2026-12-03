import { canSeeOrg } from "../auth.mjs";

const notFound = { status: 404, body: { error: "não encontrado" } };

export function registerProjectRoutes(router) {
  // GET /projects: só projetos visíveis para a organização do usuário.
  router.add("GET", "/projects", ({ user, db }) => {
    const list = [...db.projects.values()].filter((p) => canSeeOrg(user, p.org)).map(({ id, name, org }) => ({ id, name, org }));
    return { status: 200, body: list };
  });

  // POST /projects: cria na organização do usuário (usuário org "*" informa body.org).
  router.add("POST", "/projects", ({ user, db, req, audit }) => {
    const name = req.body?.name;
    if (typeof name !== "string" || !name.trim()) return { status: 400, body: { error: "nome obrigatório" } };
    const org = user.org === "*" ? req.body.org : user.org;
    if (!org) return { status: 400, body: { error: "org obrigatória" } };
    const p = { id: db.nextId("p"), name: name.trim(), org };
    db.projects.set(p.id, p);
    audit.record({ user: user.id, method: "POST", path: "/projects", outcome: "ok" });
    return { status: 201, body: { ...p } };
  });

  // DELETE /projects/:id: não pode apagar projeto que tenha documento publicado (409).
  // Documentos em rascunho são apagados junto com o projeto.
  router.add("DELETE", "/projects/:id", ({ user, db, params, req, audit }) => {
    const p = db.projects.get(params.id);
    if (!p || !canSeeOrg(user, p.org)) return notFound;
    const docs = [...db.documents.values()].filter((d) => d.projectId === p.id);
    if (docs.some((d) => d.status === "published")) return { status: 409, body: { error: "projeto tem documentos publicados" } };
    for (const d of docs) db.documents.delete(d.id);
    db.projects.delete(p.id);
    audit.record({ user: user.id, method: "DELETE", path: req.path, outcome: "ok" });
    return { status: 204, body: null };
  });
}
