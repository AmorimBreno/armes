import { spawn, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import type { AuditLog, DecidedBy } from "../agent/permissions.js";
import type { PermissionMode } from "../core/types.js";
import type { Tecnica } from "./registry.js";

/**
 * Técnicas do tipo `comando` (docs/TECNICAS.md, "Comandos"): quem roda é o Armes, não o modelo. Programa + argumentos em
 * lista (sem shell: `spawn` com `shell: false`), na pasta do projeto (`cwd` relativo), com tempo limite, saída cortada e
 * uma linha na auditoria das ferramentas (`tool_calls`, ferramenta `rodar_comando`).
 */

export interface ComandoDados {
  comando: string[];
  cwd: string;
  timeoutMs: number;
  permissao: "livre" | "perguntar";
}

export interface ResultadoComando {
  id: string;
  comando: string[];
  exit: number | null;
  ok: boolean;
  /** stdout + stderr (cortados no meio quando passam do limite) */
  saida: string;
  truncada: boolean;
  tempoEsgotado: boolean;
  interrompido: boolean;
  ms: number;
}

/** Saída máxima devolvida (caracteres): começo e fim, com um aviso no meio. */
export const MAX_SAIDA_COMANDO = 16_000;
/** Variáveis tiradas do ambiente do comando (as mesmas famílias que o bash do agente não recebe). */
const ENV_FORA = /(KEY|TOKEN|SECRET|PASSWORD|SENHA|CRED|AUTH)/i;

/**
 * O que a política diz para um comando neste modo: plano nunca roda; `livre` roda; `perguntar` pede aprovação (no
 * autônomo, roda). O botão do usuário na tela já é a aprovação.
 */
export function decisaoComando(d: ComandoDados, modo: PermissionMode): { action: "allow" | "ask" | "deny"; reason: string } {
  if (modo === "plan") return { action: "deny", reason: "modo planejar: nenhum comando roda" };
  if (d.permissao === "livre") return { action: "allow", reason: "comando marcado como livre" };
  if (modo === "autonomous") return { action: "allow", reason: "modo autônomo" };
  return { action: "ask", reason: "comando da bancada pede aprovação" };
}

/** Corta no meio: começo e fim ficam (é onde costumam estar o comando e o erro). */
export function cortarSaida(s: string, max = MAX_SAIDA_COMANDO): { texto: string; truncada: boolean } {
  if (s.length <= max) return { texto: s, truncada: false };
  const metade = Math.floor((max - 60) / 2);
  return { texto: `${s.slice(0, metade)}\n[… ${s.length - 2 * metade} caracteres cortados …]\n${s.slice(-metade)}`, truncada: true };
}

/** Pasta onde o comando roda: `cwd` dentro da pasta do projeto (nunca fora). */
export function pastaDoComando(projeto: string, cwd: string): string {
  const abs = resolve(projeto, cwd || ".");
  const rel = relative(resolve(projeto), abs);
  if (rel.startsWith("..") || resolve(rel) === rel) throw new Error("cwd do comando sai da pasta do projeto");
  if (!existsSync(abs) || !statSync(abs).isDirectory()) throw new Error(`a pasta ${cwd} não existe no projeto`);
  return abs;
}

/**
 * Roda o comando (sem shell) e devolve o resultado. Não decide permissão: quem chama já decidiu (ver `decisaoComando`).
 * `node` vira o próprio Node do núcleo quando ele não é o Electron (funciona sem PATH). No Windows, `.cmd`/`.bat`
 * (npm, npx) não rodam sem shell: use `node <script>` (limitação documentada).
 */
export function rodarComando(
  t: Pick<Tecnica, "id" | "dados">,
  projeto: string,
  opts: { signal?: AbortSignal; audit?: AuditLog; decidedBy?: DecidedBy; quem?: string; maxSaida?: number } = {},
): Promise<ResultadoComando> {
  const d = t.dados as unknown as ComandoDados;
  const t0 = Date.now();
  const argv = [...d.comando];
  if (argv[0] === "node" && !process.versions.electron) argv[0] = process.execPath;
  const env: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(process.env)) if (!ENV_FORA.test(k)) env[k] = v;
  const win = process.platform === "win32";
  const audit = (r: ResultadoComando) =>
    opts.audit?.add({
      ts: t0,
      tool: "rodar_comando",
      args: JSON.stringify({ id: t.id, comando: d.comando, cwd: d.cwd, ...(opts.quem ? { quem: opts.quem } : {}) }),
      action: "allow",
      reason: `exit ${r.exit}${r.tempoEsgotado ? " (tempo esgotado)" : ""}${r.truncada ? " (saída cortada)" : ""}`,
      ms: r.ms,
      decidedBy: opts.decidedBy ?? "policy",
    });
  return new Promise((done) => {
    let out = "";
    let cut = false;
    let timedOut = false;
    let interrupted = false;
    let finished = false;
    const limit = (opts.maxSaida ?? MAX_SAIDA_COMANDO) * 4;
    let cwd: string;
    try {
      cwd = pastaDoComando(projeto, d.cwd);
    } catch (e) {
      const r = { id: t.id, comando: d.comando, exit: null, ok: false, saida: `erro: ${(e as Error).message}`, truncada: false, tempoEsgotado: false, interrompido: false, ms: 0 };
      audit(r);
      return done(r);
    }
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(argv[0], argv.slice(1), { cwd, env, shell: false, detached: !win, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    } catch (e) {
      const r = { id: t.id, comando: d.comando, exit: null, ok: false, saida: `erro: ${(e as Error).message}`, truncada: false, tempoEsgotado: false, interrompido: false, ms: Date.now() - t0 };
      audit(r);
      return done(r);
    }
    const kill = () => {
      if (finished || child.pid === undefined) return;
      try {
        if (win) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true });
        else process.kill(-child.pid, "SIGKILL");
      } catch {
        try {
          child.kill("SIGKILL");
        } catch {
          /* já saiu */
        }
      }
      setTimeout(() => {
        child.stdout?.destroy();
        child.stderr?.destroy();
        finish(null);
      }, 500).unref();
    };
    const take = (chunk: Buffer) => {
      if (cut) return;
      out += chunk.toString("utf8");
      if (out.length > limit) {
        cut = true;
        kill();
      }
    };
    child.stdout?.on("data", take);
    child.stderr?.on("data", take);
    const timer = setTimeout(() => {
      timedOut = true;
      kill();
    }, d.timeoutMs);
    const onAbort = () => {
      interrupted = true;
      kill();
    };
    if (opts.signal?.aborted) onAbort();
    else opts.signal?.addEventListener("abort", onAbort, { once: true });
    const finish = (code: number | null, err?: Error) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      const c = cortarSaida(err && !out ? `erro: ${err.message}` : out, opts.maxSaida ?? MAX_SAIDA_COMANDO);
      const exit = timedOut || interrupted || cut ? null : code;
      const r: ResultadoComando = { id: t.id, comando: d.comando, exit, ok: exit === 0, saida: c.texto, truncada: c.truncada || cut, tempoEsgotado: timedOut, interrompido: interrupted, ms: Date.now() - t0 };
      audit(r);
      done(r);
    };
    child.on("error", (e) => finish(null, e));
    child.on("close", (code) => finish(code));
  });
}

/** Texto para o agente (ferramenta `rodar_comando`). */
export function textoDoResultado(r: ResultadoComando): string {
  const fim = r.tempoEsgotado ? "\n[tempo esgotado]" : r.interrompido ? "\n[interrompido]" : "";
  return `${r.saida}${r.truncada ? "\n[saída cortada]" : ""}${fim}\n[exit ${r.exit}]`;
}
