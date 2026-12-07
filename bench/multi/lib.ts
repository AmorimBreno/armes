// Auxiliares do bench single x multi (T10): agentes Claude reais via CLI, cópia limpa por execução, testes visíveis/ocultos.
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import { spawn, spawnSync } from "node:child_process";

export const ALIAS: Record<string, string> = { haiku: "claude-haiku-5-5", sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5" };
export interface CliResult { text: string; costUsd: number; inTok: number; outTok: number; cacheRead: number; cacheWrite: number; turns: number; ms: number; apiError: boolean; subagents: number }

export function runClaude(model: string, cwd: string, prompt: string, o: { system: string; tools?: string; budgetUsd?: number; timeoutMs?: number }): Promise<CliResult> {
  const tools = o.tools ?? "Bash,Read,Edit,Write";
  const args = ["-p", "--model", ALIAS[model], "--output-format", "json", "--tools", tools, ...(tools ? ["--allowedTools", tools.split(",").join(" ")] : []), "--system-prompt", o.system,
    "--no-session-persistence", "--disable-slash-commands", "--strict-mcp-config", "--setting-sources", "", "--max-budget-usd", String(o.budgetUsd ?? 1.5)];
  return new Promise((res) => {
    const t0 = Date.now(); const p = spawn("claude", args, { cwd, stdio: ["pipe", "pipe", "pipe"] });
    let so = ""; p.stdout.on("data", (d) => (so += d)); p.stderr.on("data", () => {});
    const k = setTimeout(() => p.kill("SIGKILL"), o.timeoutMs ?? 1_200_000);
    p.on("close", () => {
      clearTimeout(k); let j: any = null; try { j = JSON.parse(so); } catch {}
      const u = j?.usage ?? {};
      res({ text: j?.result ?? "", costUsd: j?.total_cost_usd ?? 0, inTok: u.input_tokens ?? 0, outTok: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0,
        turns: j?.num_turns ?? 0, ms: Date.now() - t0, // teto de custo/turnos é resultado da execução, não erro de API
        apiError: !j || (!!j.is_error && !/max_budget|max_turns/.test(`${j.subtype} ${j.terminal_reason}`)), subagents: j?.subagent_stats?.spawned ?? 0 });
    });
    p.stdin.end(prompt);
  });
}

/** tenta de novo em erro de API (limite, sobrecarga): não conta como resultado do modelo */
export async function runClaudeRetry(...a: Parameters<typeof runClaude>): Promise<CliResult> {
  let last!: CliResult; let spent = 0;
  for (let i = 0; i < 4; i++) { last = await runClaude(...a); spent += last.costUsd; if (!last.apiError) break; await new Promise((r) => setTimeout(r, 20_000 * (i + 1))); }
  return { ...last, costUsd: spent };
}

const tap = (o: string) => ({ pass: +(/# pass (\d+)/.exec(o) || [])[1] || 0, fail: +(/# fail (\d+)/.exec(o) || [])[1] || 0 });
export function nodeTest(cwd: string, file: string, timeout = 240_000) {
  const r = spawnSync("node", ["--test", "--test-reporter=tap", file], { cwd, encoding: "utf8", timeout });
  const out = (r.stdout || "") + (r.stderr || "");
  return { ok: r.status === 0, ...tap(r.stdout || ""), tail: out.slice(-1500) };
}

export function listFiles(dir: string, sub = "src"): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => { for (const e of fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }) : []) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out[path.relative(dir, p)] = fs.readFileSync(p, "utf8"); } };
  walk(path.join(dir, sub)); return out;
}
export const tmp = (n: string) => fs.mkdtempSync(path.join(os.tmpdir(), `armes-${n}-`));
export function freshWorkspace(taskDir: string, n: string): string {
  const cwd = tmp(n); fs.cpSync(path.join(taskDir, "workspace"), cwd, { recursive: true }); return cwd;
}
export function hiddenResult(taskDir: string, cwd: string, forbid?: string) {
  fs.copyFileSync(path.join(taskDir, "workspace/test/visible.test.js"), path.join(cwd, "test/visible.test.js"));
  const vis = nodeTest(cwd, "test/visible.test.js");
  fs.copyFileSync(path.join(taskDir, "hidden/hidden.test.js"), path.join(cwd, "test/hidden.test.js"));
  const hid = nodeTest(cwd, "test/hidden.test.js");
  let forbidden = false;
  if (forbid) { const re = new RegExp(forbid); for (const c of Object.values(listFiles(cwd))) if (re.test(c)) forbidden = true; }
  const loc = Object.values(listFiles(cwd)).reduce((s, c) => s + c.split("\n").length, 0);
  return { visiblePass: vis.ok, hiddenPass: hid.ok && !forbidden, hiddenTestsPass: hid.pass, hiddenTestsFail: hid.fail, forbidden, loc, tail: hid.ok ? "" : hid.tail };
}
