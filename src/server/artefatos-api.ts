import type { ServerResponse } from "node:http";
import { ArtefatoErro, CSP_ARTEFATO, GLOBAL_ESCOPO } from "../projects/artefatos.js";
import { ProjectError, type ProjectManager } from "../projects/manager.js";

/**
 * Rotas dos artefatos HTML (docs/ARTEFATOS.md, docs/API.md "Artefatos"). Todas sob o token do núcleo, como o resto de /api.
 *
 *   GET  /api/projects/:id/artefatos                    lista (resumos)
 *   POST /api/projects/:id/artefatos                    { caminho } → abre como artefato uma página de artefatos/ (só em projeto)
 *   GET  /api/projects/:id/artefatos/:aid               metadados + versões
 *   GET  /api/projects/:id/artefatos/:aid/conteudo?v=   HTML empacotado (text/html, com a CSP do artefato)
 *   POST /api/projects/:id/artefatos/:aid/restaurar     { versao } → versão nova igual à escolhida
 *   GET  /api/projects/:id/artefatos/:aid/exportar?v=   o mesmo HTML como anexo (download)
 *   /api/global/artefatos/...                           os do antigo chat global
 *
 * Devolve false quando a rota não é daqui.
 */
export async function artefatosApi(o: {
  method: string;
  p: string;
  url: URL;
  res: ServerResponse;
  projects: ProjectManager;
  body: () => Promise<any>;
  json: (res: ServerResponse, code: number, body: unknown) => void;
}): Promise<boolean> {
  const m = o.p.match(/^\/api\/(?:projects\/([^/]+)|global)\/artefatos(?:\/([^/]+)(?:\/(conteudo|restaurar|exportar))?)?$/);
  if (!m) return false;
  const { method, res, json } = o;
  const art = o.projects.artefatos;
  let escopo: string;
  let aid: string | undefined;
  try {
    escopo = m[1] !== undefined ? decodeURIComponent(m[1]) : GLOBAL_ESCOPO;
    aid = m[2] !== undefined ? decodeURIComponent(m[2]) : undefined;
  } catch {
    throw new ProjectError("id inválido");
  }
  // "$global" só pela rota /api/global (o id de projeto nunca começa com $)
  if (m[1] !== undefined && escopo === GLOBAL_ESCOPO) throw new ProjectError("projeto não encontrado", 404);
  const only = (...ms: string[]) => {
    if (!ms.includes(method)) throw new ProjectError(`método não permitido (use ${ms.join(" ou ")})`, 405);
  };
  const html = (code: number, body: string, extra: Record<string, string> = {}) => {
    res.writeHead(code, {
      "content-type": "text/html; charset=utf-8",
      "content-length": String(Buffer.byteLength(body, "utf8")),
      "content-security-policy": `${CSP_ARTEFATO}; sandbox allow-scripts`,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
      ...extra,
    });
    res.end(body);
  };
  try {
    art.checarEscopo(escopo);
    if (aid === undefined) {
      only("GET", ...(escopo === GLOBAL_ESCOPO ? [] : ["POST"])); // o antigo chat global não tem pasta de projeto
      if (method === "POST") json(res, 200, art.registrarPagina(escopo, (await o.body()).caminho));
      else json(res, 200, { artefatos: art.lista(escopo) });
      return true;
    }
    switch (m[3]) {
      case undefined:
        only("GET");
        json(res, 200, art.detalhe(escopo, aid));
        return true;
      case "conteudo": {
        only("GET");
        const c = art.conteudo(escopo, aid, o.url.searchParams.get("v") ?? undefined);
        html(200, c.html, { "x-armes-artefato-versao": String(c.versao) });
        return true;
      }
      case "exportar": {
        only("GET");
        const c = art.conteudo(escopo, aid, o.url.searchParams.get("v") ?? undefined);
        html(200, c.html, { "content-disposition": `attachment; filename="${c.artefato.id}-v${c.versao}.html"` });
        return true;
      }
      default: {
        only("POST");
        const b = await o.body();
        json(res, 200, { ok: true, artefato: art.restaurar(escopo, aid, b.versao) });
        return true;
      }
    }
  } catch (e) {
    if (e instanceof ArtefatoErro) {
      json(res, e.status, { error: e.message });
      return true;
    }
    throw e;
  }
}
