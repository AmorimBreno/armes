import { est } from "./tokens.js";

/**
 * Conteúdo SINTÉTICO do prefixo (prompt de sistema, ferramentas, skills). Os tamanhos são premissas
 * declaradas (ver RESULTADOS.md): a medição real de subagentes Claude Code mostrou prefixos de ~45-60k tokens,
 * então os tamanhos abaixo (~11k) são conservadores e há um multiplicador `scale` para sensibilidade.
 */
const WORDS = "arquivo caminho conteúdo retorna linha limite padrão opcional texto busca padrão diretório relativo executa comando saída erro código sucesso falha usa leitura escrita edição trecho substitui único exato contexto projeto teste verifica resultado".split(" ");
function filler(seed: number, nWords: number): string {
  let s = seed * 2654435761 % 2 ** 32, out: string[] = [];
  for (let i = 0; i < nWords; i++) { s = (s * 1664525 + 1013904223) % 2 ** 32; out.push(WORDS[s % WORDS.length]); }
  return out.join(" ");
}

export const CORE_TOOLS = ["read_file", "write_file", "edit_file", "list_dir", "bash", "grep"];
const EXTRA_TOOLS = ["web_search", "web_fetch", "git_status", "git_diff", "git_commit", "run_tests", "lint", "format", "install_pkg", "open_url", "screenshot", "db_query", "http_request", "todo_write", "ask_user", "notebook_edit", "image_read", "pdf_read"];

export function toolSchemas(names: string[], scale: number): string[] {
  return names.map((n, i) => JSON.stringify({
    name: n,
    description: `${n}: ${filler(i + 1, Math.round(70 * scale))}.`,
    input_schema: { type: "object", properties: { path: { type: "string", description: filler(i + 50, Math.round(25 * scale)) }, options: { type: "object", description: filler(i + 90, Math.round(35 * scale)) } }, required: ["path"] },
  }));
}
export const ALL_TOOL_NAMES = [...CORE_TOOLS, ...EXTRA_TOOLS];

export const BASE_PROMPT = (scale: number) =>
  `Você é o agente de programação do Armes. Trabalhe com ferramentas, verifique o que fizer, seja conciso. ${filler(7, Math.round(900 * scale))}`;

export const SKILLS: { name: string; blurb: string; body: string }[] = ["node-testing", "http-api", "git-workflow", "refactoring", "security-review", "docs-writing", "typescript-tips", "performance"]
  .map((name, i) => ({ name, blurb: `${name}: ${filler(i + 120, 14)}`, body: `# skill ${name}\n${filler(i + 200, 450)}` }));

export const skillsFull = (scale: number) => SKILLS.map((s) => `${s.body}\n${filler(0, Math.round(0 * scale))}`).join("\n\n");
export const skillsIndex = () => SKILLS.map((s) => `- ${s.blurb}`).join("\n");

/** Bloco dinâmico por turno: relógio, estado do repositório, lista de tarefas. Muda a cada turno. */
export const dynamicBlock = (turn: number) =>
  `<estado>\nhora=2026-12-03T03:${String(Math.floor(turn / 2)).padStart(2, "0")}:${String((turn * 7) % 60).padStart(2, "0")}Z turno=${turn}\ngit: branch lab/overnight, ${turn} arquivos modificados\nprocessos: node ${1000 + turn}\ntodo: [${"x".repeat(turn % 5)}]\n</estado>`;

export const prefixTokens = (scale: number) => ({
  tools: toolSchemas(ALL_TOOL_NAMES, scale).reduce((s, x) => s + est(x), 0),
  coreTools: toolSchemas(CORE_TOOLS, scale).reduce((s, x) => s + est(x), 0),
  base: est(BASE_PROMPT(scale)),
  skills: est(skillsFull(scale)),
  skillsIndex: est(skillsIndex()),
});
