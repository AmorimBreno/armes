import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { parse, stringify } from "yaml";
import { ROOT } from "../core/config.js";
import { loadGraphFile } from "../core/graph/load.js";
import { TOOL_NAMES, type ToolName } from "../core/types.js";
import {
  assertNoSymlinkInside,
  isBlockedExecutableArtifact,
  MAX_SKILL_LINES,
  sanitizeEccMarkdown,
  verifyEccManifest,
  type EccManifest,
} from "../workbench/ecc-sanitizer.js";
import { createSkillLoader } from "../workbench/loader.js";

/**
 * Registro de técnicas (docs/TECNICAS.md). Uma técnica é uma pasta com `tecnica.yaml` (+ arquivos), solta numa das
 * fontes: `tecnicas/` do repositório (embutidas), `<dados>/tecnicas/` (do usuário) e os itens do manifesto ECC
 * (`bancadas/ecc`, skills curadas). O registro só LÊ e valida texto: nunca executa nada (pasta com script é recusada).
 *
 * Ponto de extensão: `registrarTipo(tipo, handler)`. Cada tipo valida os próprios campos e devolve `dados`
 * normalizados; o núcleo decide onde aplicar cada tipo: `skill` entra no prompt dos agentes; `perfil-agente`,
 * `tool-perfil`, `verificador`, `comando` e `mcp` valem por bancada (campo `tecnicas` da definição; ConfigBancadas em
 * src/projects/bancada-config.ts). Comando e MCP só rodam pelo núcleo (src/tecnicas/comandos.ts e mcp.ts), nunca aqui.
 */

export type OrigemTecnica = "embutida" | "usuario" | "ecc";
export const ESCOPOS = ["bancada", "chat"] as const;
export type Escopo = (typeof ESCOPOS)[number];

export interface Tecnica {
  id: string;
  tipo: string;
  /** versão em texto ("1", "1.2.0", ou o começo do sha256 nas skills ECC) */
  versao: string;
  nome: string;
  descricao: string;
  autor: string;
  /** valor do manifesto; a configuração do usuário pode sobrescrever (ver src/ajustes) */
  ativa: boolean;
  origem: OrigemTecnica;
  /** onde a técnica vale: execuções de bancada, o chat do projeto ou os dois (padrão) */
  escopo: Escopo[];
  /** campos próprios do tipo, já validados */
  dados: Record<string, unknown>;
  /** pasta absoluta (interno; nunca vai para a API) */
  pasta: string;
}

export interface TecnicaIssue {
  tecnica: string;
  origem: OrigemTecnica;
  message: string;
}

export interface TipoHandler {
  /** uma linha em português (aparece na API) */
  descricao: string;
  /** valida os campos do tipo e devolve `dados`. Problemas vão por `bad` (a técnica é recusada se houver algum). */
  validar(raw: Record<string, unknown>, ctx: { pasta: string; origem: OrigemTecnica; bad: (m: string) => void }): Record<string, unknown>;
}

export const ID_TECNICA = /^[a-z0-9][a-z0-9-]{0,60}$/;
/** Tamanho máximo do markdown de uma skill (antes da sanitização). */
export const MAX_SKILL_CHARS = 16_000;
/** Linhas máximas depois de sanitizar (fonte única em `src/workbench/ecc-sanitizer.ts`; excesso é recusado). */
export { MAX_SKILL_LINES };
const MAX_TEXT = 300;

const asStr = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const safeRel = (p: string) => p.trim() !== "" && !p.includes("..") && !/^([a-zA-Z]:|[\\/])/.test(p) && !p.includes("\0");

/** Lê um arquivo de texto de dentro da pasta da técnica (caminho relativo seguro, sem symlinks nem executáveis). */
function readInside(pasta: string, rel: string, bad: (m: string) => void, max = MAX_SKILL_CHARS): string | undefined {
  if (!safeRel(rel)) return bad(`caminho inválido: ${rel}`), undefined;
  const blocked = isBlockedExecutableArtifact(rel);
  if (blocked.blocked) return bad(`arquivo proibido (${rel}): ${blocked.reason}`), undefined;
  let abs: string;
  try {
    abs = assertNoSymlinkInside(pasta, rel);
  } catch (e) {
    return bad((e as Error).message), undefined;
  }
  if (!existsSync(abs) || !statSync(abs).isFile()) return bad(`arquivo não encontrado: ${rel}`), undefined;
  if (statSync(abs).size > max * 4) return bad(`arquivo grande demais: ${rel} (máximo ${max} caracteres)`), undefined;
  const txt = readFileSync(abs, "utf8");
  if (txt.length > max) return bad(`arquivo grande demais: ${rel} (${txt.length} caracteres; máximo ${max})`), undefined;
  return txt;
}

/**
 * Sanitiza o markdown de uma skill (sem front-matter executável, sem comentários HTML, limite único sem corte silencioso
 * e varredura de segurança). A blocklist específica do ECC (ex.: `architect.md`) só se aplica quando `origem === "ecc"`.
 * No texto do próprio usuário a varredura só avisa; `jaGravada` também dispensa o limite de linhas, para uma skill que
 * já estava em uso não sumir (o limite de caracteres continua valendo).
 */
export function sanitizarSkill(nomeArquivo: string, raw: string, opts?: { origem?: OrigemTecnica; jaGravada?: boolean }) {
  const doUsuario = opts?.origem === "usuario";
  if (raw.length > MAX_SKILL_CHARS) throw new Error(`conteúdo grande demais (${raw.length} caracteres; máximo ${MAX_SKILL_CHARS})`);
  const s = sanitizeEccMarkdown(nomeArquivo, raw, {
    maxLines: doUsuario && opts?.jaGravada ? MAX_SKILL_CHARS : MAX_SKILL_LINES,
    enforceEccBlocklist: opts?.origem === "ecc",
    soAvisar: doUsuario,
  });
  if (!s.clean.trim()) throw new Error("o conteúdo da skill ficou vazio depois da sanitização");
  return s;
}

// ---------------------------------------------------------------- tipos embutidos

const HANDLERS = new Map<string, TipoHandler>();

/** Registra (ou troca) um tipo de técnica. É o ponto de extensão: um tipo novo não muda o carregador. */
export function registrarTipo(tipo: string, h: TipoHandler) {
  if (!ID_TECNICA.test(tipo)) throw new Error(`nome de tipo inválido: ${tipo}`);
  HANDLERS.set(tipo, h);
}

export const tiposTecnica = () => [...HANDLERS.entries()].map(([tipo, h]) => ({ tipo, descricao: h.descricao }));

registrarTipo("skill", {
  descricao: "Texto de apoio (markdown) que entra no prompt dos agentes das bancadas onde estiver ligada.",
  validar(raw, { pasta, origem, bad }) {
    const arquivo = asStr(raw.arquivo) || "SKILL.md";
    if (!/\.md$/i.test(arquivo)) bad("skill: arquivo precisa ser .md");
    const txt = readInside(pasta, arquivo, bad);
    if (txt === undefined) return {};
    try {
      const s = sanitizarSkill(arquivo, txt, { origem, jaGravada: true });
      return { arquivo, conteudo: s.clean, linhas: s.lines, estTokens: s.estTokens, ...(s.stripped.length ? { removidos: s.stripped } : {}), ...(s.avisos ? { avisos: s.avisos } : {}) };
    } catch (e) {
      bad(`skill: ${(e as Error).message}`);
      return {};
    }
  },
});

registrarTipo("tool-perfil", {
  descricao: "Conjunto e descrições das ferramentas oferecidas aos agentes.",
  validar(raw, { bad }) {
    const out: Record<string, unknown> = {};
    if (raw.ferramentas !== undefined) {
      const l = raw.ferramentas;
      if (!Array.isArray(l) || !l.every((t) => TOOL_NAMES.includes(t as ToolName))) bad(`ferramentas precisa ser uma lista de: ${TOOL_NAMES.join(", ")}`);
      else out.ferramentas = l;
    }
    if (raw.descricoes !== undefined) {
      const d = raw.descricoes as Record<string, unknown>;
      if (!d || typeof d !== "object" || Array.isArray(d)) bad("descricoes precisa ser um mapa ferramenta → texto");
      else {
        for (const [k, v] of Object.entries(d)) {
          if (!TOOL_NAMES.includes(k as ToolName)) bad(`ferramenta desconhecida em descricoes: ${k}`);
          if (typeof v !== "string" || v.length > 1000) bad(`descrição de ${k} precisa ser texto de até 1000 caracteres`);
        }
        out.descricoes = d;
      }
    }
    const fonte = asStr(raw.fonte);
    if (fonte) out.fonte = fonte.slice(0, MAX_TEXT);
    return out;
  },
});

const PARAMS_PERFIL: Record<string, "number" | "boolean" | "reasoning"> = {
  truncateChars: "number",
  verifyBeforeStop: "number",
  defaultMaxTurns: "number",
  defaultReasoning: "reasoning",
  richTools: "boolean",
  parity: "boolean",
  stablePrefix: "boolean",
  verifyResult: "boolean",
};

registrarTipo("perfil-agente", {
  descricao: "Parâmetros do laço do agente com ferramentas (turnos, corte de saída, verificação antes de parar).",
  validar(raw, { bad }) {
    const p = raw.parametros as Record<string, unknown> | undefined;
    if (!p || typeof p !== "object" || Array.isArray(p)) {
      bad(`parametros ausente (mapa com: ${Object.keys(PARAMS_PERFIL).join(", ")})`);
      return {};
    }
    for (const [k, v] of Object.entries(p)) {
      const t = PARAMS_PERFIL[k];
      if (!t) bad(`parâmetro desconhecido: ${k}`);
      else if (t === "number" && !(typeof v === "number" && Number.isFinite(v) && v >= 0)) bad(`${k} precisa ser um número >= 0`);
      else if (t === "boolean" && typeof v !== "boolean") bad(`${k} precisa ser true ou false`);
      else if (t === "reasoning" && !["minimal", "low", "medium", "high"].includes(v as string)) bad(`${k} precisa ser minimal, low, medium ou high`);
    }
    return { parametros: p };
  },
});

registrarTipo("verificador", {
  descricao: "Como conferir o trabalho antes de dar por feito (regra em texto e, se houver, o comando de checagem).",
  validar(raw, { bad }) {
    const regra = asStr(raw.regra);
    if (!regra) bad("verificador: regra ausente (texto curto do que é conferido)");
    const out: Record<string, unknown> = { regra: regra.slice(0, 1000) };
    if (raw.comando !== undefined) {
      const c = asStr(raw.comando);
      // declarativo: o registro nunca roda isto; quando ligado a um nó (`check`), passa pela política do bash
      if (!c || c.length > MAX_TEXT || /[\r\n]/.test(c)) bad("verificador: comando precisa ser uma linha de até 300 caracteres");
      else out.comando = c;
    }
    if (raw.maxTentativas !== undefined) {
      if (!Number.isInteger(raw.maxTentativas) || (raw.maxTentativas as number) < 1 || (raw.maxTentativas as number) > 10) bad("maxTentativas precisa ser um inteiro de 1 a 10");
      else out.maxTentativas = raw.maxTentativas;
    }
    return out;
  },
});

registrarTipo("fluxo", {
  descricao: "Workflow (grafo de agentes e aprovações) validado pelo mesmo carregador dos workflows do núcleo.",
  validar(raw, { pasta, bad }) {
    const arquivo = asStr(raw.arquivo);
    const workflow = asStr(raw.workflow);
    if (!arquivo && !workflow) {
      bad("fluxo: informe arquivo (dentro da pasta) ou workflow (nome em workflows/)");
      return {};
    }
    let abs: string;
    if (arquivo) {
      if (!safeRel(arquivo) || !/\.ya?ml$/i.test(arquivo)) return bad("fluxo: arquivo precisa ser um .yaml dentro da pasta"), {};
      abs = resolve(pasta, arquivo);
    } else {
      if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(workflow)) return bad("fluxo: workflow precisa ser um nome (minúsculas, números e hífen)"), {};
      abs = resolve(ROOT, "workflows", `${workflow}.yaml`);
      if (!existsSync(abs)) return bad(`fluxo: workflows/${workflow}.yaml não existe`), {};
    }
    try {
      const g = loadGraphFile(abs);
      return { ...(arquivo ? { arquivo } : { workflow }), grafo: g.name, nos: g.nodes.length };
    } catch (e) {
      bad(`fluxo inválido: ${(e as Error).message.split(resolve(pasta)).join(".")}`);
      return {};
    }
  },
});

/** Shells e interpretadores de comando: um comando/MCP nunca passa por eles (lista de argumentos, sem shell). */
const SHELLS = /^(bash|sh|zsh|dash|ksh|fish|cmd|powershell|pwsh|wsl|bash\.exe|sh\.exe|cmd\.exe|powershell\.exe|pwsh\.exe|wsl\.exe)$/i;

/** Padrões de VALOR de segredo (em qualquer posição do texto). */
const PADROES_SEGREDO: [RegExp, string][] = [
  [/[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i, "usuário e senha na URL"],
  [/\bBearer\s+\S{6,}/i, "cabeçalho Bearer"],
  [/(^|[^A-Za-z0-9])(ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{10,}/, "token do GitHub"],
  [/(^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]{10,}/, "chave sk-"],
  [/(^|[^A-Za-z0-9])xox[abpr]-[A-Za-z0-9-]{10,}/, "token do Slack"],
  [/(^|[^A-Za-z0-9])AKIA[0-9A-Z]{16}/, "chave da AWS"],
  [/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, "JWT"],
];
/** Opção que carrega segredo (`--token=x`, `--api-key x`, `--password=x`). */
const OPCAO_SEGREDO = /^--?(api[-_]?key|access[-_]?token|auth[-_]?token|token|password|passwd|secret|client[-_]?secret)(=(.+))?$/i;

/** Motivo se o texto (argumento ou valor de env) parece um segredo; `antes` é o argumento anterior. */
export function pareceSegredo(s: string, antes?: string): string | undefined {
  for (const [re, nome] of PADROES_SEGREDO) if (re.test(s)) return nome;
  const o = OPCAO_SEGREDO.exec(s);
  if (o?.[3]) return `opção ${o[1]}`;
  if (antes && OPCAO_SEGREDO.exec(antes) && !OPCAO_SEGREDO.exec(antes)?.[3] && s && !s.startsWith("-")) return `valor de ${antes}`;
  return undefined;
}

/** `[executável, ...argumentos]` sem shell: executável por nome (PATH) ou caminho relativo ao projeto. */
function validarArgv(v: unknown, campo: string, bad: (m: string) => void): string[] | undefined {
  if (!Array.isArray(v) || !v.length || v.length > 40 || !v.every((x) => typeof x === "string" && x.length <= 300 && !x.includes("\0") && !/[\r\n]/.test(x))) {
    bad(`${campo} precisa ser uma lista [executável, ...argumentos] (até 40 itens de até 300 caracteres, sem quebra de linha)`);
    return undefined;
  }
  // segredo em argumento (`--token=ghp_...`, `https://user:senha@host`, `Bearer ...`): vai para o registro e o prompt
  for (let i = 0; i < v.length; i++) {
    const s = pareceSegredo(v[i] as string, i > 0 ? (v[i - 1] as string) : undefined);
    if (s) bad(`${campo}[${i}] parece conter um segredo (${s}): segredos não vão para comandos nem MCP (o cofre do app ainda não guarda essas chaves); tire o valor e use uma variável de ambiente fora do Armes`);
  }
  const exe = (v[0] as string).trim();
  const base = exe.split(/[\\/]/).pop() ?? "";
  if (!exe) bad(`${campo}: o executável está vazio`);
  else if (SHELLS.test(base)) bad(`${campo}: shell não é aceito (${base}); informe o programa e os argumentos direto, em lista`);
  else if (/^([a-zA-Z]:|[\\/~])/.test(exe) || exe.includes("..")) bad(`${campo}: use o nome do programa (procurado no PATH) ou um caminho relativo ao projeto, sem ..`);
  return v as string[];
}

export const PERMISSOES_COMANDO = ["livre", "perguntar"] as const;

registrarTipo("comando", {
  descricao: "Comando que o Armes roda (não o modelo) na pasta do projeto: programa e argumentos em lista, sem shell, com tempo limite e saída cortada.",
  validar(raw, { bad }) {
    const comando = validarArgv(raw.comando, "comando", bad);
    const cwd = asStr(raw.cwd) || ".";
    if (cwd !== "." && !safeRel(cwd)) bad("cwd precisa ser um caminho relativo à pasta do projeto, sem ..");
    let timeoutMs = 60_000;
    if (raw.timeoutMs !== undefined) {
      if (!Number.isInteger(raw.timeoutMs) || (raw.timeoutMs as number) < 100 || (raw.timeoutMs as number) > 600_000) bad("timeoutMs precisa ser um inteiro de 100 a 600000");
      else timeoutMs = raw.timeoutMs as number;
    }
    const permissao = asStr(raw.permissao) || "perguntar";
    if (!(PERMISSOES_COMANDO as readonly string[]).includes(permissao)) bad(`permissao precisa ser ${PERMISSOES_COMANDO.join(" ou ")}`);
    return { comando, cwd, timeoutMs, permissao };
  },
});

/** Nome de variável que parece segredo: não vai para o registro (nem para o prompt). */
const ENV_SEGREDO = /(KEY|TOKEN|SECRET|SENHA|PASS|AUTH|CRED|COOKIE|SESSION|PRIVATE)/i;
const VALOR_SEGREDO = /^(sk-|ghp_|gho_|xox[abp]-|AKIA|eyJ)|^[A-Za-z0-9_\-+/=]{32,}$/;

registrarTipo("mcp", {
  descricao: "Servidor MCP local (stdio) aprovado pelo usuário: roda na pasta do projeto e o agente recebe só as ferramentas liberadas.",
  validar(raw, { bad }) {
    const comando = validarArgv(raw.comando, "comando", bad);
    const env: Record<string, string> = {};
    if (raw.env !== undefined && raw.env !== null) {
      if (!raw.env || typeof raw.env !== "object" || Array.isArray(raw.env)) bad("env precisa ser um mapa NOME → valor");
      else
        for (const [k, v] of Object.entries(raw.env as Record<string, unknown>)) {
          if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(k)) bad(`env: nome inválido: ${k}`);
          else if (typeof v !== "string" || v.length > 500) bad(`env.${k} precisa ser texto de até 500 caracteres`);
          else if (ENV_SEGREDO.test(k) || VALOR_SEGREDO.test(v) || pareceSegredo(v)) bad(`env.${k} parece um segredo: chaves de MCP não vão para o registro nem para o prompt (o cofre do app ainda não guarda segredos de MCP)`);
          else env[k] = v;
        }
    }
    if (raw.segredos !== undefined && !(Array.isArray(raw.segredos) && !raw.segredos.length))
      bad("MCP com segredo ainda não é aceito: o cofre do app não guarda segredos arbitrários (docs/TECNICAS.md, MCP)");
    const ferramentas = raw.ferramentas;
    if (!Array.isArray(ferramentas) || !ferramentas.length || ferramentas.length > 50 || !ferramentas.every((x) => typeof x === "string" && /^[A-Za-z0-9_.-]{1,64}$/.test(x)))
      bad("ferramentas precisa ser a lista das ferramentas do servidor liberadas para o agente (nomes de até 64 caracteres)");
    let timeoutMs = 30_000;
    if (raw.timeoutMs !== undefined) {
      if (!Number.isInteger(raw.timeoutMs) || (raw.timeoutMs as number) < 100 || (raw.timeoutMs as number) > 300_000) bad("timeoutMs precisa ser um inteiro de 100 a 300000");
      else timeoutMs = raw.timeoutMs as number;
    }
    return { comando, env, ferramentas, timeoutMs };
  },
});

/** Valida só os campos de um tipo (sem pasta: serve para comando, mcp, verificador, perfis). Devolve os problemas. */
export function validarCampos(tipo: string, raw: Record<string, unknown>): { dados: Record<string, unknown>; problemas: string[] } {
  const h = HANDLERS.get(tipo);
  if (!h) return { dados: {}, problemas: [`tipo desconhecido: ${tipo}`] };
  const problemas: string[] = [];
  const dados = h.validar(raw, { pasta: "", origem: "usuario", bad: (m) => problemas.push(m) });
  return { dados, problemas };
}

// ---------------------------------------------------------------- carregador

export interface FonteTecnicas {
  dir: string;
  origem: Exclude<OrigemTecnica, "ecc">;
}

export interface RegistryOptions {
  /** pastas com uma subpasta por técnica (`<dir>/<id>/tecnica.yaml`), em ordem: a primeira vence em id repetido */
  fontes: FonteTecnicas[];
  /** `bancadas/ecc` (manifesto + skills): cada item vira uma técnica do tipo skill, origem ecc */
  eccDir?: string;
}

/** Arquivos proibidos na pasta da técnica (zero-execução: scripts, binários e links simbólicos; nomes ECC como `architect.md` são permitidos ao usuário). */
function blockedFiles(pasta: string, base = pasta, out: string[] = []): string[] {
  for (const e of readdirSync(pasta, { withFileTypes: true })) {
    const abs = join(pasta, e.name);
    const rel = relative(base, abs).replace(/\\/g, "/");
    if (e.isSymbolicLink()) out.push(`${rel} (link simbólico)`);
    else if (e.isDirectory()) blockedFiles(abs, base, out);
    else if (isBlockedExecutableArtifact(rel).blocked) out.push(rel);
  }
  return out;
}

/** Lê e valida uma pasta de técnica. */
export function loadTecnica(pasta: string, origem: Exclude<OrigemTecnica, "ecc">): { tecnica?: Tecnica; issues: TecnicaIssue[] } {
  const id0 = pasta.split(/[\\/]/).pop() ?? "";
  const issues: TecnicaIssue[] = [];
  const bad = (message: string) => issues.push({ tecnica: id0, origem, message });
  const file = join(pasta, "tecnica.yaml");
  if (!existsSync(file)) return { issues: [{ tecnica: id0, origem, message: "tecnica.yaml não encontrado" }] };
  let raw: Record<string, unknown>;
  try {
    const p = parse(readFileSync(file, "utf8"));
    if (!p || typeof p !== "object" || Array.isArray(p)) throw new Error("o arquivo não é um mapa");
    raw = p as Record<string, unknown>;
  } catch (e) {
    return { issues: [{ tecnica: id0, origem, message: `YAML inválido: ${(e as Error).message}` }] };
  }
  const proibidos = blockedFiles(pasta);
  if (proibidos.length) bad(`arquivos proibidos na pasta (zero-execução): ${proibidos.join(", ")}`);

  const id = asStr(raw.id);
  if (!ID_TECNICA.test(id)) bad(`id inválido: "${id}" (minúsculas, números e hífen)`);
  else if (id !== id0) bad(`id "${id}" diferente do nome da pasta "${id0}"`);
  const tipo = asStr(raw.tipo);
  const handler = HANDLERS.get(tipo);
  if (!handler) bad(`tipo desconhecido: "${tipo}" (use ${[...HANDLERS.keys()].join(", ")})`);
  const versao = typeof raw.versao === "number" && Number.isInteger(raw.versao) && raw.versao >= 1 ? String(raw.versao) : asStr(raw.versao);
  if (!/^\d+(\.\d+){0,2}$/.test(versao)) bad("versao precisa ser um inteiro a partir de 1 ou x.y.z");
  const nome = asStr(raw.nome);
  if (!nome || nome.length > 120) bad("nome ausente (até 120 caracteres)");
  const descricao = asStr(raw.descricao);
  if (!descricao || descricao.length > 500) bad("descricao ausente (até 500 caracteres)");
  const autor = asStr(raw.autor) || (origem === "usuario" ? "você" : "Armes");
  if (raw.ativa !== undefined && typeof raw.ativa !== "boolean") bad("ativa precisa ser true ou false");
  let escopo: Escopo[] = [...ESCOPOS];
  if (raw.escopo !== undefined) {
    const e = raw.escopo;
    if (!Array.isArray(e) || !e.length || !e.every((x) => (ESCOPOS as readonly string[]).includes(x as string))) bad(`escopo precisa ser uma lista com: ${ESCOPOS.join(", ")}`);
    else escopo = e as Escopo[];
  }
  if (raw.metricas !== undefined) bad("metricas não vai no manifesto: é preenchido pelas medições do núcleo");
  const dados = handler ? handler.validar(raw, { pasta, origem, bad }) : {};
  if (issues.length) return { issues };
  return { issues, tecnica: { id, tipo, versao, nome, descricao, autor, ativa: raw.ativa !== false, origem, escopo, dados, pasta } };
}

/** Skills curadas do ECC (manifesto verificado): uma técnica do tipo skill por item. */
function loadEcc(eccDir: string): { tecnicas: Tecnica[]; issues: TecnicaIssue[] } {
  const res = verifyEccManifest(eccDir);
  if (!res.ok) return { tecnicas: [], issues: [{ tecnica: "ecc", origem: "ecc", message: `manifesto ECC recusado: ${res.errors.join("; ")}` }] };
  const man = JSON.parse(readFileSync(join(eccDir, "manifest.json"), "utf8")) as EccManifest;
  const loader = createSkillLoader({ dir: join(eccDir, "skills"), manifestRoot: eccDir, maxChars: 1 });
  const desc = new Map(loader.index().map((e) => [e.name, e.description]));
  const tecnicas = man.items.map(
    (it): Tecnica => ({
      id: it.id,
      tipo: "skill",
      versao: it.sha256.slice(0, 8),
      nome: it.title ?? it.id,
      descricao: desc.get(it.id) ?? it.title ?? it.id,
      autor: man.source,
      ativa: true,
      origem: "ecc",
      escopo: ["bancada"],
      dados: { arquivo: it.path, linhas: it.lines, estTokens: it.estTokens },
      pasta: eccDir,
    }),
  );
  return { tecnicas, issues: [] };
}

export class TecnicaRegistry {
  private items = new Map<string, Tecnica>();
  private probs: TecnicaIssue[] = [];

  constructor(private o: RegistryOptions) {
    this.reload();
  }

  /** Relê todas as fontes. Técnica inválida não entra (o motivo vai para `issues`); as outras seguem. */
  reload() {
    const items = new Map<string, Tecnica>();
    const issues: TecnicaIssue[] = [];
    const add = (t: Tecnica) => {
      const prev = items.get(t.id);
      if (prev) issues.push({ tecnica: t.id, origem: t.origem, message: `id repetido: já existe a técnica ${t.id} (${prev.origem}); esta foi ignorada` });
      else items.set(t.id, t);
    };
    if (this.o.eccDir && existsSync(this.o.eccDir)) {
      try {
        const r = loadEcc(this.o.eccDir);
        issues.push(...r.issues);
        r.tecnicas.forEach(add);
      } catch (e) {
        issues.push({ tecnica: "ecc", origem: "ecc", message: `skills ECC ilegíveis: ${(e as Error).message}` });
      }
    }
    for (const f of this.o.fontes) {
      if (!existsSync(f.dir)) continue;
      for (const e of readdirSync(f.dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        if (!e.isDirectory() || e.name.startsWith(".")) continue;
        const r = loadTecnica(join(f.dir, e.name), f.origem);
        issues.push(...r.issues);
        if (r.tecnica) add(r.tecnica);
      }
    }
    this.items = items;
    this.probs = issues;
    return { tecnicas: this.list(), issues: this.issues() };
  }

  list(tipo?: string): Tecnica[] {
    return [...this.items.values()].filter((t) => !tipo || t.tipo === tipo);
  }

  get(id: string): Tecnica | undefined {
    return this.items.get(id);
  }

  issues(): TecnicaIssue[] {
    return [...this.probs];
  }

  /** Pasta das técnicas do usuário (a primeira fonte `usuario`). */
  private userDir(): string {
    const f = this.o.fontes.find((x) => x.origem === "usuario");
    if (!f) throw new Error("não há pasta de técnicas do usuário configurada");
    return f.dir;
  }

  /**
   * Cria uma skill do usuário: `<dados>/tecnicas/<id>/tecnica.yaml` + `SKILL.md` (já sanitizado). Grava numa pasta
   * temporária e renomeia (nada pela metade se falhar). Devolve a técnica carregada.
   */
  criarSkill(input: { id: string; nome: string; descricao: string; conteudo: string; autor?: string }): Tecnica {
    const { id, nome, descricao, conteudo } = input;
    const s = sanitizarSkill("SKILL.md", conteudo, { origem: "usuario" });
    const manifest = { id, tipo: "skill", versao: 1, nome, descricao, autor: input.autor || "você", ativa: true, escopo: ["bancada"], arquivo: "SKILL.md" };
    return this.criarTecnica(manifest, { "SKILL.md": `${s.clean}\n` }, "Skill criada pela página de Configurações do Armes (docs/TECNICAS.md).");
  }

  /**
   * Cria uma técnica do usuário de qualquer tipo: `<dados>/tecnicas/<id>/tecnica.yaml` (+ arquivos de texto). Grava
   * numa pasta temporária e renomeia; depois valida com o carregador (inválida = pasta apagada e erro).
   */
  criarTecnica(manifest: Record<string, unknown>, arquivos: Record<string, string> = {}, comentario = "Técnica criada pelo Armes (docs/TECNICAS.md)."): Tecnica {
    const id = String(manifest.id ?? "");
    if (!ID_TECNICA.test(id)) throw new Error(`id inválido: "${id}" (minúsculas, números e hífen, até 61)`);
    if (this.items.has(id)) throw new Error(`já existe uma técnica com o id ${id}`);
    for (const rel of Object.keys(arquivos)) if (!safeRel(rel) || rel.includes("/") || rel.includes("\\") || isBlockedExecutableArtifact(rel).blocked) throw new Error(`arquivo não aceito: ${rel}`);
    const root = this.userDir();
    mkdirSync(root, { recursive: true });
    const dest = join(root, id);
    if (existsSync(dest)) throw new Error(`a pasta ${id} já existe nas técnicas do usuário (recarregue as técnicas)`);
    const tmp = join(root, `.novo-${id}-${process.pid}-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
    try {
      writeFileSync(join(tmp, "tecnica.yaml"), `# ${comentario}\n${stringify(manifest)}`);
      for (const [rel, txt] of Object.entries(arquivos)) writeFileSync(join(tmp, rel), txt);
      // a validação completa vem depois do rename (o id precisa bater com o nome da pasta)
      renameSync(tmp, dest);
    } catch (e) {
      rmSync(tmp, { recursive: true, force: true });
      throw e;
    }
    const r = loadTecnica(dest, "usuario");
    if (!r.tecnica) {
      rmSync(dest, { recursive: true, force: true });
      throw new Error(r.issues.map((i) => i.message).join("; "));
    }
    this.items.set(id, r.tecnica);
    return r.tecnica;
  }

  /** Remove uma técnica do usuário (apaga a pasta dela em `<dados>/tecnicas`). Embutidas e ECC não saem por aqui. */
  remover(id: string): void {
    const t = this.items.get(id);
    if (!t) throw new Error(`técnica não encontrada: ${id}`);
    if (t.origem !== "usuario") throw new Error("só técnicas do usuário podem ser removidas");
    const root = resolve(this.userDir());
    const pasta = resolve(t.pasta);
    if (relative(root, pasta).startsWith("..") || relative(root, pasta) === "") throw new Error("pasta da técnica fora da pasta do usuário");
    rmSync(pasta, { recursive: true, force: true });
    this.items.delete(id);
  }
}
