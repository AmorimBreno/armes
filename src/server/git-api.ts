import type { ServerResponse } from "node:http";
import { ensureGitignore, ProjectError, type ProjectManager } from "../projects/manager.js";
import {
  gitBranch,
  gitCommit,
  gitDiff,
  gitInit,
  gitPull,
  gitPush,
  gitStatus,
} from "../workbench/git-projeto.js";

/**
 * Rotas explícitas do painel Git do projeto do usuário (`dir/.git`).
 * Camada exclusiva da UI: NUNCA exposta como ferramenta aos agentes de IA e
 * totalmente isolada de `.armes/snapshots.git`.
 *
 *   GET  /api/projects/:id/git/status
 *   GET  /api/projects/:id/git/diff?path=...&staged=1
 *   POST /api/projects/:id/git/init    { initialBranch? }
 *   POST /api/projects/:id/git/branch  { name, create? }
 *   POST /api/projects/:id/git/commit  { message, files?, stageAll? }
 *   POST /api/projects/:id/git/pull
 *   POST /api/projects/:id/git/push    { setUpstream? }
 *
 * Pasta aberta pelo usuário só passa daqui depois da confirmação de confiança: o próprio `git status` roda
 * programas escolhidos pelo `.git/config` da pasta. Trocar de branch e receber commits mudam a pasta
 * inteira, então pedem que nenhum agente esteja trabalhando.
 */
export async function gitApi(o: {
  method: string;
  p: string;
  url: URL;
  res: ServerResponse;
  projects: ProjectManager;
  body: () => Promise<Record<string, unknown>>;
  json: (res: ServerResponse, code: number, body: unknown) => void;
}): Promise<boolean> {
  const m = o.p.match(/^\/api\/projects\/([^/]+)\/git\/(status|diff|init|branch|commit|pull|push)$/);
  if (!m) return false;

  const { method, url, res, projects, json } = o;
  let id: string;
  try {
    id = decodeURIComponent(m[1]);
  } catch {
    throw new ProjectError("id inválido", 400);
  }
  const acao = m[2];

  const only = (...ms: string[]) => {
    if (!ms.includes(method)) throw new ProjectError(`método não permitido (use ${ms.join(" ou ")})`, 405);
  };

  const confiar = projects.faltaConfiar(id);
  if (acao === "status") {
    only("GET");
    if (confiar) {
      json(res, 200, { ok: false, gitDisponivel: true, isRepo: false, precisaConfiar: true, error: confiar, branch: null, branches: [], ahead: 0, behind: 0, staged: [], modified: [], untracked: [], conflicted: [], log: [] });
      return true;
    }
    const dir = projects.dirOfId(id, false);
    const st = await gitStatus(dir);
    json(res, 200, st);
    return true;
  }

  if (confiar) throw new ProjectError(confiar, 409);
  if (acao === "diff") {
    only("GET");
    const dir = projects.dirOfId(id, false);
    const path = url.searchParams.get("path") ?? undefined;
    const staged = url.searchParams.get("staged") === "1" || url.searchParams.get("staged") === "true";
    const diff = await gitDiff(dir, { ...(path ? { path } : {}), staged });
    if (!diff.ok && /caminho inv[aá]lido/i.test(diff.error ?? "")) {
      json(res, 400, { ok: false, error: diff.error });
      return true;
    }
    json(res, diff.ok ? 200 : 409, diff);
    return true;
  }

  only("POST");
  const dir = projects.dirOfId(id, true);
  const b = await o.body();

  if (acao === "init") {
    const initialBranch = typeof b.initialBranch === "string" && b.initialBranch.trim() ? b.initialBranch.trim() : undefined;
    const r = await gitInit(dir, initialBranch ? { initialBranch } : {});
    if (!r.ok && /inv[aá]lid/i.test(r.error ?? "")) {
      json(res, 400, r);
      return true;
    }
    // as senhas do projeto também ficam fora do repositório novo
    if (r.ok) ensureGitignore(dir);
    json(res, r.ok ? 200 : 409, r);
    return true;
  }

  if (acao === "branch") {
    const name = typeof b.name === "string" ? b.name.trim() : "";
    const create = b.create === true;
    projects.exigirParado(id, create ? "criar uma branch" : "trocar de branch");
    const r = await gitBranch(dir, { name, create });
    if (!r.ok && /inv[aá]lid/i.test(r.error ?? "")) {
      json(res, 400, r);
      return true;
    }
    json(res, r.ok ? 200 : 409, r);
    return true;
  }

  if (acao === "commit") {
    const message = typeof b.message === "string" ? b.message : "";
    const files = Array.isArray(b.files) ? b.files.filter((x): x is string => typeof x === "string") : undefined;
    const stageAll = b.stageAll === true;
    const r = await gitCommit(dir, { message, ...(files?.length ? { files } : {}), stageAll });
    if (!r.ok && /(obrigat[oó]ri|inv[aá]lid|excede o limite)/i.test(r.error ?? "")) {
      json(res, 400, r);
      return true;
    }
    json(res, r.ok ? 200 : 409, r);
    return true;
  }

  if (acao === "pull") {
    projects.exigirParado(id, "receber commits");
    const r = await gitPull(dir);
    json(res, r.ok ? 200 : 409, r);
    return true;
  }

  // push
  const setUpstream = b.setUpstream === true;
  const r = await gitPush(dir, { setUpstream });
  json(res, r.ok ? 200 : 409, r);
  return true;
}
