/**
 * Provedor claude-cli: chama o Claude Code em modo não interativo (`claude -p`), sem ferramentas,
 * sem sessão salva, sem configurações do usuário, e lê o JSON final.
 *
 * Campos confirmados com a CLI 2.1.335 real (amostras em test/fixtures/claude-cli/):
 *   result, is_error, subtype ("success" | "error_max_budget_usd" ...), total_cost_usd,
 *   usage.{input_tokens, output_tokens, cache_read_input_tokens, cache_creation_input_tokens,
 *          cache_creation.ephemeral_1h_input_tokens}, modelUsage[<modelo>].{inputTokens, outputTokens,
 *   cacheReadInputTokens, cacheCreationInputTokens, cacheCreationEphemeral1hInputTokens, costUSD},
 *   api_error_status, api_error_type, terminal_reason, errors[], num_turns, duration_ms.
 * Atenção: erro de API chega com `is_error: true` e `subtype: "success"`, com a mensagem de erro em
 * `result`. Por isso `is_error` manda, nunca `subtype` sozinho.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProviderProfile, ProviderType } from "../core/types.js";
import { costFromPrice, lookupPrice, type PriceTable } from "./pricing.js";
import {
  classifyErrorMessage,
  kindFromStatus,
  ProviderAbortError,
  ProviderError,
  type GenerateRequest,
  type GenerateResult,
  type Provider,
  type ProviderErrorKind,
  type ProviderUsage,
} from "./types.js";

export interface CliRun {
  stdout: string;
  stderr: string;
  code: number | null;
  aborted?: boolean;
  timedOut?: boolean;
  spawnError?: NodeJS.ErrnoException;
}

export type CliRunner = (
  command: string,
  args: string[],
  input: string,
  opts: { signal?: AbortSignal; timeoutMs: number; cwd: string; env: NodeJS.ProcessEnv },
) => Promise<CliRun>;

/** Acima disto o system prompt vai por arquivo (limite de argumento do SO; no Windows sempre por arquivo). */
export const SYSTEM_ARG_LIMIT = 32_000;
export const DEFAULT_MAX_BUDGET_USD = 1;

export function buildClaudeArgs(model: string, system: string, maxBudgetUsd: number, systemFile?: string): string[] {
  return [
    "-p",
    "--model", model,
    "--output-format", "json",
    "--tools", "",
    ...(systemFile ? ["--system-prompt-file", systemFile] : ["--system-prompt", system]),
    "--no-session-persistence",
    "--disable-slash-commands",
    "--strict-mcp-config",
    "--setting-sources", "",
    "--max-budget-usd", String(maxBudgetUsd),
  ];
}

/** JSON do `--output-format json`. Só os campos que o Armes usa. */
export interface ClaudeCliJson {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: unknown;
  errors?: string[];
  total_cost_usd?: number;
  api_error_status?: number | null;
  api_error_type?: string;
  terminal_reason?: string;
  num_turns?: number;
  duration_ms?: number;
  session_id?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_creation?: { ephemeral_1h_input_tokens?: number; ephemeral_5m_input_tokens?: number };
  };
  modelUsage?: Record<
    string,
    {
      inputTokens?: number;
      outputTokens?: number;
      cacheReadInputTokens?: number;
      cacheCreationInputTokens?: number;
      cacheCreationEphemeral1hInputTokens?: number;
      costUSD?: number;
    }
  >;
}

/** Lê o JSON da saída padrão (o objeto inteiro ou, se houver ruído, a última linha que for JSON). */
export function parseClaudeJson(stdout: string): ClaudeCliJson | undefined {
  const s = stdout.trim();
  if (!s) return undefined;
  try {
    return JSON.parse(s) as ClaudeCliJson;
  } catch {
    const lines = s.split(/\r?\n/).reverse();
    for (const l of lines) {
      const t = l.trim();
      if (!t.startsWith("{")) continue;
      try {
        return JSON.parse(t) as ClaudeCliJson;
      } catch {
        /* próxima linha */
      }
    }
    return undefined;
  }
}

const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);

/**
 * Tokens da chamada. `usage` vem zerado quando a CLI para por orçamento depois de gastar, mas
 * `modelUsage` mantém os números: soma-se `modelUsage` quando ele tem tokens.
 */
export function usageFromClaudeJson(j: ClaudeCliJson, prices?: PriceTable, model?: string): { usage: ProviderUsage; model?: string } {
  const per = Object.entries(j.modelUsage ?? {});
  const fromModels = per.reduce(
    (a, [, m]) => ({
      input: a.input + n(m.inputTokens),
      output: a.output + n(m.outputTokens),
      cacheRead: a.cacheRead + n(m.cacheReadInputTokens),
      cacheWrite: a.cacheWrite + n(m.cacheCreationInputTokens),
      cacheWrite1h: a.cacheWrite1h + n(m.cacheCreationEphemeral1hInputTokens),
    }),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0 },
  );
  const u = j.usage ?? {};
  const fromUsage = {
    input: n(u.input_tokens),
    output: n(u.output_tokens),
    cacheRead: n(u.cache_read_input_tokens),
    cacheWrite: n(u.cache_creation_input_tokens),
    cacheWrite1h: n(u.cache_creation?.ephemeral_1h_input_tokens),
  };
  const sum = (t: typeof fromUsage) => t.input + t.output + t.cacheRead + t.cacheWrite;
  const tokens = sum(fromModels) > 0 ? fromModels : fromUsage;
  const main = per.sort((a, b) => n(b[1].outputTokens) + n(b[1].inputTokens) - (n(a[1].outputTokens) + n(a[1].inputTokens)))[0]?.[0];

  let costUsd = n(j.total_cost_usd);
  let costSource: ProviderUsage["costSource"] = "provider";
  if (typeof j.total_cost_usd !== "number") {
    const hit = prices && lookupPrice(prices, [`claude-cli/${main ?? model}`, `anthropic/${main ?? model}`]);
    costUsd = hit ? costFromPrice(tokens, hit.price) : 0;
    costSource = hit ? "table" : "estimated";
  }
  return { usage: { ...tokens, costUsd, costSource }, model: main };
}

/** Converte o JSON em resultado ou em `ProviderError` (nunca devolve erro de API como texto do modelo). */
export function interpretClaudeJson(j: ClaudeCliJson, provider: string, requestedModel: string, prices?: PriceTable): GenerateResult {
  const { usage, model } = usageFromClaudeJson(j, prices, requestedModel);
  const failed = j.is_error === true || (j.subtype !== undefined && j.subtype !== "success");
  if (failed) {
    const detail = typeof j.result === "string" && j.result ? j.result : (j.errors ?? []).join("; ") || "erro sem mensagem";
    let kind: ProviderErrorKind;
    if (j.subtype === "error_max_budget_usd") kind = "budget";
    else if (j.api_error_status != null) kind = kindFromStatus(j.api_error_status);
    else if (j.terminal_reason === "api_error") kind = "transient";
    else kind = classifyErrorMessage(detail).kind;
    const status = j.api_error_status ?? undefined;
    throw new ProviderError(kind, `claude-cli: ${detail}${status ? ` (HTTP ${status}${j.api_error_type ? `, ${j.api_error_type}` : ""})` : ""}`, {
      provider,
      status,
      usage: usage.costUsd > 0 || usage.input + usage.output > 0 ? usage : undefined,
    });
  }
  if (typeof j.result !== "string") throw new ProviderError("bad_response", "claude-cli: JSON sem o campo result", { provider, usage });
  return {
    text: j.result,
    model: model ?? requestedModel,
    usage,
    meta: { durationMs: j.duration_ms, numTurns: j.num_turns, sessionId: j.session_id },
  };
}

export const spawnRunner: CliRunner = (command, args, input, opts) =>
  new Promise<CliRun>((resolveRun) => {
    let stdout = "";
    let stderr = "";
    let aborted = false;
    let timedOut = false;
    let settled = false;
    const finish = (r: CliRun) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolveRun(r);
    };
    const child = spawn(command, args, { cwd: opts.cwd, env: opts.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    const onAbort = () => {
      aborted = true;
      child.kill("SIGTERM");
    };
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, opts.timeoutMs);
    if (opts.signal?.aborted) onAbort();
    else opts.signal?.addEventListener("abort", onAbort, { once: true });
    child.stdout.setEncoding("utf8").on("data", (d: string) => (stdout += d));
    child.stderr.setEncoding("utf8").on("data", (d: string) => (stderr += d));
    child.on("error", (err: NodeJS.ErrnoException) => finish({ stdout, stderr, code: null, aborted, timedOut, spawnError: err }));
    child.on("close", (code) => finish({ stdout, stderr, code, aborted, timedOut }));
    child.stdin.on("error", () => {
      /* o processo pode fechar antes de ler tudo; o erro real vem em close/error */
    });
    child.stdin.end(input);
  });

export interface ClaudeCliOptions {
  runner?: CliRunner;
  env?: NodeJS.ProcessEnv;
  prices?: PriceTable;
  platform?: NodeJS.Platform;
}

export class ClaudeCliProvider implements Provider {
  readonly type: ProviderType = "claude-cli";
  private runner: CliRunner;
  private cwd?: string;

  constructor(readonly name: string, private profile: ProviderProfile, private opts: ClaudeCliOptions = {}) {
    this.runner = opts.runner ?? spawnRunner;
  }

  /** Pasta vazia e descartável: a CLI não acha CLAUDE.md nem configuração de projeto. */
  private workdir(): string {
    return (this.cwd ??= mkdtempSync(join(tmpdir(), "armes-claude-cli-")));
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    if (req.signal?.aborted) throw new ProviderAbortError("");
    const cwd = this.workdir();
    const platform = this.opts.platform ?? process.platform;
    let systemFile: string | undefined;
    if (platform === "win32" || req.system.length > SYSTEM_ARG_LIMIT) {
      systemFile = join(cwd, `system-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
      writeFileSync(systemFile, req.system, "utf8");
    }
    const args = buildClaudeArgs(req.model, req.system, this.profile.maxBudgetUsd ?? DEFAULT_MAX_BUDGET_USD, systemFile);
    const env = { ...(this.opts.env ?? process.env) };
    delete env.CLAUDECODE; // a CLI recusa rodar aninhada quando acha esta variável
    let run: CliRun;
    try {
      run = await this.runner(this.profile.command ?? "claude", args, req.prompt, {
        signal: req.signal,
        timeoutMs: this.profile.timeoutMs ?? 600_000,
        cwd,
        env,
      });
    } finally {
      if (systemFile) rmSync(systemFile, { force: true });
    }
    if (run.aborted || req.signal?.aborted) throw new ProviderAbortError("");
    if (run.spawnError) {
      const missing = run.spawnError.code === "ENOENT";
      throw new ProviderError(
        missing ? "unavailable" : "unknown",
        missing ? `executável "${this.profile.command ?? "claude"}" não encontrado (instale o Claude Code ou ajuste "command" no perfil)` : `claude-cli: ${run.spawnError.message}`,
        { provider: this.name, cause: run.spawnError },
      );
    }
    const json = parseClaudeJson(run.stdout);
    if (!json) {
      if (run.timedOut) throw new ProviderError("transient", `claude-cli: tempo esgotado (${this.profile.timeoutMs ?? 600_000} ms)`, { provider: this.name });
      const msg = (run.stderr || run.stdout || `saída vazia, código ${run.code}`).trim().slice(0, 500);
      const c = classifyErrorMessage(msg);
      throw new ProviderError(c.kind, `claude-cli: ${msg}`, { provider: this.name, status: c.status });
    }
    const res = interpretClaudeJson(json, this.name, req.model, this.opts.prices);
    if (res.text) req.onDelta?.(res.text);
    return res;
  }
}
