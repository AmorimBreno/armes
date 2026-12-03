import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * No Windows, "bash" no PATH costuma ser o do WSL (System32), que não vê o espaço de trabalho
 * e falha sem uma distribuição. Preferimos o bash do Git for Windows. ARMES_BASH sobrepõe.
 */
export function bashPath(): string {
  if (process.env.ARMES_BASH) return process.env.ARMES_BASH;
  if (process.platform !== "win32") return "bash";
  const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, "Programs")];
  for (const r of roots) {
    if (!r) continue;
    const p = join(r, "Git", "bin", "bash.exe");
    if (existsSync(p)) return p;
  }
  return "bash";
}
