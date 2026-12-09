import type { ServerResponse } from "node:http";
import { ProjectError, type ProjectManager } from "../projects/manager.js";

/**
 * Rotas do editor de bancadas, da aba Configurar, dos comandos, do teste e das propostas (docs/API.md). Ficam num
 * arquivo próprio para o server.ts só delegar. Devolve false quando a rota não é daqui.
 */
export async function bancadasApi(o: {
  method: string;
  p: string;
  res: ServerResponse;
  projects: ProjectManager;
  body: () => Promise<any>;
  json: (res: ServerResponse, code: number, body: unknown) => void;
}): Promise<boolean> {
  const { method, p, res, projects, json } = o;
  const cfg = projects.config;
  const dec = (x: string) => {
    try {
      return decodeURIComponent(x);
    } catch {
      throw new ProjectError("id inválido");
    }
  };
  const only = (...m: string[]) => {
    if (!m.includes(method)) throw new ProjectError(`método não permitido (use ${m.join(" ou ")})`, 405);
  };
  const bodyOrEmpty = async () => {
    try {
      return await o.body();
    } catch (e) {
      if ((e as { status?: number }).status === 415) return {};
      throw e;
    }
  };
  let m: RegExpMatchArray | null;
  try {
    if (p === "/api/bancadas" && method === "POST") {
      json(res, 201, cfg.criarBancada(await o.body()));
      return true;
    }
    if ((m = p.match(/^\/api\/bancadas\/([^/]+)$/))) {
      only("GET", "PUT");
      const id = dec(m[1]);
      json(res, 200, method === "GET" ? cfg.getBancada(id) : cfg.salvarBancada(id, await o.body()));
      return true;
    }
    if ((m = p.match(/^\/api\/projects\/([^/]+)\/benches\/([^/]+)\/(config|testar|comandos\/([^/]+))$/))) {
      const [pid, bid] = [dec(m[1]), dec(m[2])];
      if (m[3] === "config") {
        only("GET");
        json(res, 200, cfg.view(pid, bid));
      } else if (m[3] === "testar") {
        only("POST");
        json(res, 200, await cfg.testar(pid, bid, (await bodyOrEmpty()).task));
      } else {
        only("POST");
        json(res, 200, await cfg.rodarComando(pid, bid, dec(m[4])));
      }
      return true;
    }
    if ((m = p.match(/^\/api\/projects\/([^/]+)\/propostas(?:\/([^/]+)(?:\/(aprovar|recusar))?)?$/))) {
      const pid = dec(m[1]);
      if (!m[2]) {
        only("GET");
        json(res, 200, { propostas: cfg.listarPropostas(pid) });
      } else if (!m[3]) {
        only("PATCH");
        json(res, 200, cfg.editarProposta(pid, dec(m[2]), await o.body()));
      } else {
        only("POST");
        const b = await bodyOrEmpty();
        json(res, 200, m[3] === "aprovar" ? cfg.aprovarProposta(pid, dec(m[2]), b) : cfg.recusarProposta(pid, dec(m[2]), b));
      }
      return true;
    }
  } catch (e) {
    // 409 de projetos afetados e 400 de bancada inválida levam detalhes (projetosAfetados, issues)
    const extra = (e as { extra?: Record<string, unknown> }).extra;
    if (e instanceof ProjectError && extra) {
      json(res, e.status, { error: e.message, ...extra });
      return true;
    }
    throw e;
  }
  return false;
}
