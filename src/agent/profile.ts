import type { Tool } from "@earendil-works/pi-ai";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * Perfil unificado de execução do agente com ferramentas (fonte única da verdade da variante `v17`).
 * Centraliza os esquemas de ferramentas, o bloco `<ambiente>` e o spill de saídas grandes em `.scratch/`
 * para que o bench (`live.ts`) e a bancada do app (`tool-events.ts` / `session.ts`) compartilhem o mesmo prefixo.
 */
export interface AgentProfile {
  name: string;
  richTools: boolean;
  parity: boolean;
  truncateChars: number;
  verifyBeforeStop: number;
  verifyResult?: boolean;
  stablePrefix: boolean;
  defaultReasoning: "minimal" | "low" | "medium" | "high";
  defaultMaxTurns: number;
}

export const AGENT_PROFILE_V17: AgentProfile = {
  name: "v17",
  richTools: true,
  parity: true,
  truncateChars: 30_000,
  verifyBeforeStop: 4,
  stablePrefix: true,
  defaultReasoning: "medium",
  defaultMaxTurns: 30,
};

export const TOOLS: Tool[] = [
  { name: "read_file", description: "Lê um arquivo de texto.", parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { name: "write_file", description: "Grava (cria ou sobrescreve) um arquivo.", parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
  { name: "edit_file", description: "Substitui um trecho único de um arquivo.", parameters: { type: "object", properties: { path: { type: "string" }, old: { type: "string" }, new: { type: "string" } }, required: ["path", "old", "new"] } },
  { name: "list_dir", description: "Lista um diretório.", parameters: { type: "object", properties: { path: { type: "string" } } } },
  { name: "bash", description: "Executa um comando no espaço de trabalho.", parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] } },
];

const RICH: Record<string, string> = {
  read_file: "Lê um arquivo de texto. Leia um arquivo antes de editá-lo. Prefira ler vários arquivos de uma vez com `bash` (cat) no reconhecimento inicial.",
  write_file: "Grava (cria ou sobrescreve) um arquivo inteiro. Use para arquivos novos ou reescritas completas; para mudanças pequenas prefira edit_file. Não grave nos arquivos de teste visíveis.",
  edit_file: "Substitui um trecho de um arquivo. O trecho `old` precisa existir exatamente uma vez no arquivo (inclua contexto para torná-lo único); se falhar, leia o arquivo de novo antes de tentar outra vez.",
  list_dir: "Lista um diretório. Para ver a árvore inteira de uma vez, prefira `bash` com `find`.",
  bash: "Executa um comando no espaço de trabalho (bash). Use para rodar testes, scripts de verificação próprios (por exemplo em /tmp), conferir versões e inspecionar vários arquivos de uma vez. Encadeie comandos relacionados numa única chamada e leia a saída com atenção: uma falha pode estar escondida no meio dela.",
};

export const RICH_TOOLS: Tool[] = TOOLS.map((t) => ({ ...t, description: RICH[t.name] ?? t.description }));

const EXTRA_PARAMS: Record<string, Record<string, unknown>> = {
  bash: { timeout_ms: { type: "number", description: "Tempo limite em ms (padrão 120000, máximo 600000)." } },
  edit_file: { replace_all: { type: "boolean", description: "Troca todas as ocorrências." } },
};

/** As mesmas ferramentas com os parâmetros novos (`timeout_ms`, `replace_all`) e `.scratch/` no lugar de `/tmp`. */
export function parityTools(tools: Tool[]): Tool[] {
  return tools.map((t) => {
    const p = t.parameters as unknown as { properties: Record<string, unknown> };
    return {
      ...t,
      description: t.description.replace("em /tmp", "em .scratch/"),
      parameters: { ...p, properties: { ...p.properties, ...EXTRA_PARAMS[t.name] } } as unknown as Tool["parameters"],
    };
  });
}

export const PARITY_RICH_TOOLS: Tool[] = parityTools(RICH_TOOLS);

/**
 * Devolve os esquemas das ferramentas pedidas preservando a ordem canônica de `TOOLS`
 * (`read_file`, `write_file`, `edit_file`, `list_dir`, `bash`), crítico para reaproveitar o prefixo de cache.
 */
export function profileTools(
  names?: readonly string[],
  opts: { richTools?: boolean; parity?: boolean } = AGENT_PROFILE_V17,
): Tool[] {
  const full = opts.richTools && opts.parity
    ? PARITY_RICH_TOOLS
    : opts.parity
      ? parityTools(TOOLS)
      : opts.richTools
        ? RICH_TOOLS
        : TOOLS;
  if (!names) return [...full];
  const allowed = new Set(names);
  return full.filter((t) => allowed.has(t.name));
}

/** Bloco `<ambiente>` estático por execução no formato exato da variante `v17`. */
export function buildAmbienteBlock(
  root: string,
  platform: string = process.platform,
  date: string = new Date().toISOString().slice(0, 10),
): string {
  return `\n<ambiente>\ndiretório atual: ${root.split("\\").join("/")}\nsistema: ${platform} (bash)\ndata: ${date}\n</ambiente>`;
}

/** Cria o callback `spill` que grava saídas truncadas do bash em `.scratch/saida-N.txt` e devolve o caminho relativo. */
export function createScratchSpill(root: string): (output: string) => string {
  mkdirSync(`${root}/.scratch`, { recursive: true });
  let saved = 0;
  return (output: string): string => {
    const f = `.scratch/saida-${++saved}.txt`;
    mkdirSync(`${root}/.scratch`, { recursive: true });
    writeFileSync(`${root}/${f}`, output);
    return f;
  };
}
