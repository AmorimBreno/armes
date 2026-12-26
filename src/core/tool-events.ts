import { AGENT_PROFILE_V17, profileTools } from "../agent/profile.js";
import { READ_TOOLS, TOOL_NAMES, type ToolName } from "./types.js";

export type ToolStatus = "running" | "ok" | "error" | "denied";

/** Limites do que vai para os eventos `tool`/`permission` (o modelo recebe a saída inteira, até o corte do loop). */
export const ARG_MAX = 300;
export const OUTPUT_MAX = 4000;

/** Ferramentas de um nó a partir do campo `tools` do YAML: `true` (todas), `"read"` (só leitura) ou lista. */
export function toolsOf(spec: unknown): ToolName[] {
  if (spec === true || spec === "all") return [...TOOL_NAMES];
  if (spec === "read") return [...READ_TOOLS];
  if (Array.isArray(spec)) return TOOL_NAMES.filter((t) => spec.includes(t));
  return [];
}

/** O campo `tools` do YAML é válido? */
export function validToolsSpec(spec: unknown): boolean {
  if (spec === undefined || spec === false) return true;
  if (spec === true || spec === "all" || spec === "read") return true;
  return Array.isArray(spec) && spec.length > 0 && spec.every((t) => TOOL_NAMES.includes(t));
}

/** Esquemas pi-ai das ferramentas oferecidas ao modelo (perfil v17: descrições ricas e parâmetros de paridade; mesma ordem do bench, para o prefixo de cache). */
export const toolSchemas = (names: ToolName[]) => profileTools(names, AGENT_PROFILE_V17);

/** Corta textos longos dos argumentos (ex.: `content` do write_file). */
export function summarizeArgs(args: Record<string, unknown>, max = ARG_MAX): { args: Record<string, unknown>; truncated: boolean } {
  let truncated = false;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args ?? {})) {
    if (typeof v === "string" && v.length > max) {
      out[k] = `${v.slice(0, max)}…[+${v.length - max} caracteres]`;
      truncated = true;
    } else if (v !== null && typeof v === "object") {
      const j = JSON.stringify(v);
      if (j.length > max) {
        out[k] = `${j.slice(0, max)}…[+${j.length - max} caracteres]`;
        truncated = true;
      } else out[k] = v;
    } else out[k] = v;
  }
  return { args: out, truncated };
}

/** Saída para o evento: início e fim quando passa do limite. */
export function clipOutput(out: string, max = OUTPUT_MAX): { output: string; truncated: boolean } {
  if (out.length <= max) return { output: out, truncated: false };
  const k = Math.floor(max / 2);
  return { output: `${out.slice(0, k)}\n…[${out.length - 2 * k} caracteres omitidos]…\n${out.slice(-k)}`, truncated: true };
}

/** Situação final da chamada a partir do texto que o Workspace devolveu. */
export function toolOutcome(name: string, out: string): { status: Exclude<ToolStatus, "running">; interrupted?: boolean } {
  if (/^erro: (requer aprovação|bloqueado pela política|ferramenta .* não está disponível)/.test(out)) return { status: "denied" };
  if (/^erro: interrompido/.test(out)) return { status: "error", interrupted: true };
  if (/^erro:/.test(out)) return { status: "error" };
  if (name === "bash") {
    if (/\n\[interrompido\]\n\[exit [^\]]*\]$/.test(out)) return { status: "error", interrupted: true };
    const m = out.match(/\[exit ([^\]]*)\]$/);
    if (m && m[1] !== "0") return { status: "error" };
  }
  return { status: "ok" };
}

/** Arquivo tocado pela chamada (ferramentas de arquivo). */
export function toolPath(name: string, args: Record<string, unknown>): string | undefined {
  if (name === "bash") return undefined;
  const p = args?.path;
  return typeof p === "string" ? p : name === "list_dir" ? "." : undefined;
}

/** Chave da regra "lembrar nesta sessão": comando do bash (primeira palavra) ou a própria ferramenta. */
export function rememberKey(tool: string, args: Record<string, unknown>): string {
  if (tool === "bash") return `bash:${String(args?.command ?? "").trim().split(/\s+/)[0] ?? ""}`;
  return tool;
}

/** Linha curta da chamada para o texto do agente (o painel da UI atual mostra `output`). */
export function toolLine(name: string, args: Record<string, unknown>): string {
  const target = name === "bash" ? String(args?.command ?? "") : String(args?.path ?? ".");
  return `${name} ${target.length > 80 ? `${target.slice(0, 80)}…` : target}`;
}
