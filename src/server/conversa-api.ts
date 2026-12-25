import type { ServerResponse } from "node:http";
import { ACOES_SEM_MODELO } from "../projects/conversa-projeto.js";
import { ProjectError, type ProjectManager } from "../projects/manager.js";

/**
 * Rotas do chat simples (projetos em modo `conversa`, src/projects/conversa-projeto.ts).
 *
 *   GET  /api/projects/:id/delegacoes?limite=...      árvore das delegações por mensagem (quem chamou quem, entregas, gasto e disparos)
 *   POST /api/projects/:id/agentes/:aid/parar         para um especialista (o principal e os outros seguem)
 *   PATCH /api/projects/:id/nivel                     { nivel }: nível do projeto, a partir da próxima mensagem
 *   GET  /api/projects/:id/trabalhos/:tid             o trabalho salvo, sem o contexto do laço (com `plano` e `ultracode`)
 *   POST /api/projects/:id/trabalhos/:tid/acao        { acao, texto? }: botão de um trabalho (continuar, entregar, parar…)
 *   GET  /api/usage/mes                               gasto, limite e o que resta do mês
 *   GET  /api/projects/:id/mcp                        servidores MCP do catálogo e a situação de cada um
 *   POST /api/projects/:id/mcp/:servidor              { acao: "pedir" | "desligar" }: pedir só abre o cartão no chat
 *
 * Mandar mensagem, responder cartão e parar tudo usam as rotas comuns do projeto (server.ts).
 */
export async function conversaApi(o: {
  method: string;
  p: string;
  url: URL;
  res: ServerResponse;
  projects: ProjectManager;
  body: () => Promise<any>;
  /** recusa (409) quando não há chave: sem ela a resposta seria simulada */
  exigeModelo: () => void;
  json: (res: ServerResponse, code: number, body: unknown) => void;
}): Promise<boolean> {
  const { method, p, url, res, projects, body, exigeModelo, json } = o;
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

  if (p === "/api/usage/mes") {
    only("GET");
    json(res, 200, projects.usoDoMes());
    return true;
  }

  const nivelMatch = p.match(/^\/api\/projects\/([^/]+)\/nivel$/);
  if (nivelMatch) {
    only("PATCH");
    json(res, 200, projects.setNivel(dec(nivelMatch[1]), (await body()).nivel));
    return true;
  }

  const trabMatch = p.match(/^\/api\/projects\/([^/]+)\/trabalhos\/([^/]+)(\/acao)?$/);
  if (trabMatch) {
    const [pid, tid] = [dec(trabMatch[1]), dec(trabMatch[2])];
    only(trabMatch[3] ? "POST" : "GET");
    if (!trabMatch[3]) json(res, 200, projects.trabalho(pid, tid));
    else {
      const b = await body();
      if (!ACOES_SEM_MODELO.includes(b.acao)) exigeModelo();
      json(res, 200, projects.acaoTrabalho(pid, tid, b));
    }
    return true;
  }

  const mcpMatch = p.match(/^\/api\/projects\/([^/]+)\/mcp(?:\/([^/]+))?$/);
  if (mcpMatch) {
    const pid = dec(mcpMatch[1]);
    only(mcpMatch[2] ? "POST" : "GET");
    json(res, 200, mcpMatch[2] ? projects.acaoMcp(pid, dec(mcpMatch[2]), (await body()).acao) : projects.servidoresMcp(pid));
    return true;
  }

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
