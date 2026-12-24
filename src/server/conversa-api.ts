import type { ServerResponse } from "node:http";
import { ProjectError, type ProjectManager } from "../projects/manager.js";

/**
 * Rotas do chat simples (projetos em modo `conversa`, src/projects/conversa-projeto.ts).
 *
 *   GET  /api/projects/:id/delegacoes?limite=...      árvore das delegações por mensagem (quem chamou quem, entregas, gasto e disparos)
 *   POST /api/projects/:id/agentes/:aid/parar         para um especialista (o principal e os outros seguem)
 *
 * Mandar mensagem, responder cartão e parar tudo usam as rotas comuns do projeto (server.ts).
 */
export async function conversaApi(o: {
  method: string;
  p: string;
  url: URL;
  res: ServerResponse;
  projects: ProjectManager;
  json: (res: ServerResponse, code: number, body: unknown) => void;
}): Promise<boolean> {
  const { method, p, url, res, projects, json } = o;
  const only = (...ms: string[]) => {
    if (!ms.includes(method)) throw new ProjectError(`método não permitido (use ${ms.join(" ou ")})`, 405);
  };
  const dec = (x: string) => {
    try {
      return decodeURIComponent(x);
    } catch {
      throw new ProjectError("id inválido", 400);
    }
  };

  const agMatch = p.match(/^\/api\/projects\/([^/]+)\/agentes\/([^/]+)\/parar$/);
  if (agMatch) {
    only("POST");
    json(res, 200, projects.pararAgente(dec(agMatch[1]), dec(agMatch[2])));
    return true;
  }

  const delMatch = p.match(/^\/api\/projects\/([^/]+)\/delegacoes$/);
  if (delMatch) {
    const id = dec(delMatch[1]);
    only("GET");
    json(res, 200, projects.delegacoes(id, url.searchParams.get("limite") ?? undefined));
    return true;
  }
  return false;
}
