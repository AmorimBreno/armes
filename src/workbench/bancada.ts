import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parse } from "yaml";
import type { Tier, ToolName } from "../core/types.js";
import { validToolsSpec } from "../core/tool-events.js";
import { createSkillLoader, type SkillLoader } from "./loader.js";

/**
 * Definição de uma bancada (docs/BANCADAS.md). A bancada vive FORA dos projetos, numa biblioteca (`bancadas/<id>/bancada.yaml`),
 * e é reutilizável: o projeto só faz referência a ela. O que é de um projeto (plano, arquivos, decisões, custo) é a instância
 * projeto × bancada e não mora aqui.
 *
 * O modelo segue o front: papéis, formas, cores, níveis e modelos do elenco de `agents-kit.js` (sem o `chefe`, que é o
 * orquestrador do projeto e não pertence a uma bancada), e os tipos de projeto (web, mobile, hardware).
 */

export const PAPEIS_BANCADA = ["planejador", "implementador", "verificador", "pesquisador", "revisor"] as const;
export type PapelBancada = (typeof PAPEIS_BANCADA)[number];
export const TIPOS_PROJETO = ["web", "mobile", "hardware"] as const;
export type TipoProjeto = (typeof TIPOS_PROJETO)[number];

/** Nível e ferramentas padrão de cada papel (nível e modelo vêm de `ROLES` do front). */
export const PAPEL_PADRAO: Record<PapelBancada, { tier: Tier; modelo: string; ferramentas: true | "read" | ToolName[] }> = {
  planejador: { tier: "heavy", modelo: "claude-opus-5-5", ferramentas: "read" },
  implementador: { tier: "medium", modelo: "claude-sonnet-5-5", ferramentas: true },
  verificador: { tier: "medium", modelo: "claude-sonnet-5-5", ferramentas: true },
  pesquisador: { tier: "light", modelo: "claude-haiku-5-5", ferramentas: "read" },
  revisor: { tier: "medium", modelo: "claude-sonnet-5-5", ferramentas: "read" },
};

/** Um agente da bancada: especialista nas tarefas dela, só com as ferramentas e skills que precisa. */
export interface AgenteDef {
  id: string;
  papel: PapelBancada;
  /** o agente que recebe o trabalho da bancada; os outros são chamados por ele ou pelo workflow */
  principal: boolean;
  tier: Tier;
  /** modelo fixo; ausente = o que o nível resolve na configuração */
  modelo?: string;
  prompt: string;
  /** nomes das skills da bancada que este agente carrega (índice curto, corpo sob demanda); ausente = todas as da bancada */
  skills?: string[];
  ferramentas: true | "read" | ToolName[];
  /** onde write_file e edit_file podem gravar (ver PermissionPolicy.writePaths) */
  gravarEm?: string[];
  /** técnicas (ids do registro: comando, verificador, perfil-agente, tool-perfil, mcp) só deste agente; somam-se às da bancada */
  tecnicas?: string[];
}

export interface BancadaDef {
  id: string;
  nome: string;
  nomeCurto: string;
  icone: string;
  descricao: string;
  /** muda quando a definição muda de jeito que afeta projetos: o projeto anota com qual versão começou */
  versao: number;
  /** tipos de projeto cuja lista de bancadas sugeridas inclui esta */
  tipos: TipoProjeto[];
  /** etapas da bancada (o front mostra o andamento como feitas/total) */
  etapas: string[];
  /** pasta absoluta das skills e a lista das usadas (ausente = todas) */
  skills?: { dir: string; usar?: string[] };
  agentes: AgenteDef[];
  workflow?: string;
  /** técnicas do registro ativas nesta bancada (comandos, verificador, perfil de agente, perfil de ferramentas, MCP) */
  tecnicas?: string[];
  /** pasta da definição, absoluta */
  pasta: string;
  /** embutida (biblioteca do repositório, só leitura) ou do usuário (`<dados>/bancadas`); ver src/workbench/biblioteca.ts */
  origem?: "embutida" | "usuario";
  /** cópia do usuário que sobrepõe uma embutida de mesmo id */
  sobrepoe?: boolean;
}

/** Opções do carregador. */
export interface LoadBancadaOpts {
  /**
   * Outras bibliotecas onde `skills.dir` relativo também é procurado, como se a bancada morasse nelas (a cópia do
   * usuário de uma embutida aponta `../ecc/skills`, que só existe na biblioteca do repositório).
   */
  raizes?: string[];
  /** id esperado no lugar do nome da pasta (versões arquivadas: `<id>/versoes/<n>/bancada.yaml`) */
  idEsperado?: string;
}

export interface BancadaIssue {
  bancada: string;
  message: string;
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
/** mesmo padrão dos ids de técnica (src/tecnicas/registry.ts) */
const ID_TEC = /^[a-z0-9][a-z0-9-]{0,60}$/;
export const MAX_PROMPT = 8000;
export const ID_BANCADA = ID;
const TIERS: Tier[] = ["heavy", "medium", "light"];

const asStr = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
const asList = (v: unknown): string[] | undefined => (Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : undefined);

/** Caminho relativo seguro: sem `..`, sem absoluto, sem unidade do Windows. */
const safeRel = (p: string) => p.trim() !== "" && !p.includes("..") && !/^([a-zA-Z]:|[\\/])/.test(p);

/**
 * Lê e valida `bancada.yaml`. Devolve a definição e os problemas (lista vazia = válida).
 * As skills são conferidas contra o índice real da pasta (nomes que não existem são erro).
 */
export function loadBancada(dir: string, libraryRoot = dirname(dir), opts: LoadBancadaOpts = {}): { bancada?: BancadaDef; issues: BancadaIssue[] } {
  const file = join(dir, "bancada.yaml");
  const id0 = opts.idEsperado ?? basename(dir);
  const issues: BancadaIssue[] = [];
  const bad = (message: string) => issues.push({ bancada: id0, message });
  if (!existsSync(file)) return { issues: [{ bancada: id0, message: "bancada.yaml não encontrado" }] };
  let raw: Record<string, unknown>;
  try {
    const parsed = parse(readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("o arquivo não é um mapa");
    raw = parsed as Record<string, unknown>;
  } catch (e) {
    return { issues: [{ bancada: id0, message: `YAML inválido: ${(e as Error).message}` }] };
  }

  const id = asStr(raw.id);
  if (!ID.test(id)) bad(`id inválido: "${id}" (minúsculas, números e hífen)`);
  else if (id !== id0) bad(`id "${id}" diferente do nome da pasta "${id0}"`);
  const nome = asStr(raw.nome);
  if (!nome) bad("nome ausente");
  const icone = asStr(raw.icone);
  if (!icone) bad("icone ausente");
  const versao = raw.versao;
  if (!Number.isInteger(versao) || (versao as number) < 1) bad("versao precisa ser um inteiro a partir de 1");
  const tipos = asList(raw.tipos) ?? [];
  for (const t of tipos) if (!(TIPOS_PROJETO as readonly string[]).includes(t)) bad(`tipo de projeto desconhecido: ${t}`);
  const etapas = asList(raw.etapas) ?? [];
  if (!etapas.length) bad("etapas ausentes (lista de textos)");

  // skills: a pasta precisa ficar dentro da biblioteca de bancadas
  let skills: BancadaDef["skills"];
  let loader: SkillLoader | undefined;
  let skillNames = new Set<string>();
  if (raw.skills !== undefined) {
    const s = raw.skills as Record<string, unknown>;
    const sdir = asStr(s?.dir);
    if (!sdir) bad("skills.dir ausente");
    else {
      try {
        // a pasta precisa existir dentro da própria biblioteca ou (cópia do usuário) dentro de uma das `raizes`
        const cands: [string, string][] = [[resolve(dir, sdir), libraryRoot], ...(opts.raizes ?? []).map((r): [string, string] => [resolve(r, "_", sdir), r])];
        const hit = cands.find(([p, r]) => existsSync(p) && existsSync(r)) ?? cands[0];
        const abs = realpathSync(hit[0]);
        const lib = realpathSync(hit[1]);
        const rel = relative(lib, abs);
        if (rel.startsWith("..") || rel === "" || isAbsolute(rel)) throw new Error("skills.dir sai da biblioteca de bancadas");
        const manifestRoot = existsSync(join(abs, "..", "manifest.json")) ? resolve(abs, "..") : undefined;
        loader = createSkillLoader({ dir: abs, ...(manifestRoot ? { manifestRoot } : {}) });
        skillNames = new Set(loader.index().map((e) => e.name));
        const usar = asList(s.usar);
        if (s.usar !== undefined && !usar) bad("skills.usar precisa ser uma lista de nomes");
        for (const n of usar ?? []) if (!skillNames.has(n)) bad(`skill inexistente em skills.usar: ${n}`);
        skills = { dir: abs, ...(usar ? { usar } : {}) };
        if (usar) skillNames = new Set(usar);
      } catch (e) {
        bad(`skills: ${(e as Error).message}`);
      }
    }
  }

  // agentes
  const agentes: AgenteDef[] = [];
  if (!Array.isArray(raw.agentes) || !raw.agentes.length) bad("a bancada precisa de ao menos um agente");
  else {
    const seen = new Set<string>();
    for (const [i, a0] of (raw.agentes as unknown[]).entries()) {
      const a = (a0 ?? {}) as Record<string, unknown>;
      const aid = asStr(a.id) || `#${i + 1}`;
      const ab = (m: string) => bad(`agente ${aid}: ${m}`);
      if (!ID.test(asStr(a.id))) ab("id inválido");
      if (seen.has(aid)) ab("id repetido");
      seen.add(aid);
      const papel = asStr(a.papel);
      if (!(PAPEIS_BANCADA as readonly string[]).includes(papel)) {
        ab(papel === "chefe" ? "o orquestrador (chefe) é do projeto, não de uma bancada" : `papel desconhecido: ${papel}`);
        continue;
      }
      const def = PAPEL_PADRAO[papel as PapelBancada];
      const tier = (asStr(a.tier) || def.tier) as Tier;
      if (!TIERS.includes(tier)) ab(`tier inválido: ${a.tier}`);
      const prompt = asStr(a.prompt);
      if (!prompt) ab("prompt ausente");
      const ferramentas = (a.ferramentas ?? def.ferramentas) as AgenteDef["ferramentas"];
      if (!validToolsSpec(ferramentas) || ferramentas === (false as unknown)) ab("ferramentas inválidas (true, read ou lista de nomes)");
      const gravarEm = a.gravarEm === undefined ? undefined : asList(a.gravarEm);
      if (a.gravarEm !== undefined && (!gravarEm || !gravarEm.length || !gravarEm.every(safeRel))) ab("gravarEm inválido (lista de caminhos relativos sem ..)");
      if (gravarEm && ferramentas === "read") ab("gravarEm não faz sentido com ferramentas somente de leitura");
      const askills = a.skills === undefined ? undefined : asList(a.skills);
      if (a.skills !== undefined && !askills) ab("skills precisa ser uma lista de nomes");
      for (const n of askills ?? []) if (!skillNames.has(n)) ab(`skill fora da bancada: ${n}`);
      if (askills?.length && !loader) ab("skills do agente exigem skills na bancada");
      const atec = a.tecnicas === undefined || a.tecnicas === null ? undefined : asList(a.tecnicas);
      if (a.tecnicas !== undefined && a.tecnicas !== null && (!atec || !atec.every((x) => ID_TEC.test(x)))) ab("tecnicas precisa ser uma lista de ids de técnicas");
      if (a.principal !== undefined && typeof a.principal !== "boolean") ab("principal precisa ser true ou false");
      if (prompt.length > MAX_PROMPT) ab(`prompt longo demais (máximo ${MAX_PROMPT} caracteres)`);
      agentes.push({
        id: asStr(a.id), papel: papel as PapelBancada, principal: a.principal === true, tier,
        ...(asStr(a.modelo) ? { modelo: asStr(a.modelo) } : {}), prompt, ferramentas,
        ...(askills ? { skills: askills } : {}), ...(gravarEm ? { gravarEm } : {}), ...(atec?.length ? { tecnicas: atec } : {}),
      });
    }
    const principais = agentes.filter((x) => x.principal).length;
    if (agentes.length && principais !== 1) bad(`precisa de exatamente um agente principal (há ${principais})`);
  }

  const workflow = asStr(raw.workflow) || undefined;
  if (workflow && !safeRel(workflow)) bad("workflow inválido");
  const tecnicas = raw.tecnicas === undefined || raw.tecnicas === null ? undefined : asList(raw.tecnicas);
  if (raw.tecnicas !== undefined && raw.tecnicas !== null && (!tecnicas || !tecnicas.every((x) => ID_TEC.test(x)))) bad("tecnicas precisa ser uma lista de ids de técnicas");
  if (nome.length > 80) bad("nome longo demais (máximo 80 caracteres)");
  if (etapas.some((e) => !e.trim() || e.length > 200)) bad("cada etapa precisa ser um texto de 1 a 200 caracteres");

  if (issues.length) return { issues };
  return {
    issues,
    bancada: {
      id, nome, nomeCurto: asStr(raw.nomeCurto) || nome, icone, descricao: asStr(raw.descricao), versao: versao as number,
      tipos: tipos as TipoProjeto[], etapas, ...(skills ? { skills } : {}), agentes, ...(workflow ? { workflow } : {}), ...(tecnicas?.length ? { tecnicas } : {}), pasta: dir,
    },
  };
}

/** Todas as bancadas da biblioteca (`bancadas/*`/bancada.yaml). Pastas sem `bancada.yaml` (ex.: `ecc`, só skills) são ignoradas. */
export function loadBancadas(root: string, opts: Pick<LoadBancadaOpts, "raizes"> = {}): { bancadas: BancadaDef[]; issues: BancadaIssue[] } {
  const bancadas: BancadaDef[] = [];
  const issues: BancadaIssue[] = [];
  if (!existsSync(root)) return { bancadas, issues };
  for (const e of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const dir = join(root, e.name);
    if (!e.isDirectory() || !statSync(dir).isDirectory() || !existsSync(join(dir, "bancada.yaml"))) continue;
    const r = loadBancada(dir, root, opts);
    issues.push(...r.issues);
    if (r.bancada) bancadas.push(r.bancada);
  }
  const ids = new Set<string>();
  for (const b of bancadas) {
    if (ids.has(b.id)) issues.push({ bancada: b.id, message: "id repetido na biblioteca" });
    ids.add(b.id);
  }
  return { bancadas, issues };
}

/** Bancadas sugeridas para um tipo de projeto, na ordem da biblioteca. */
export const bancadasDoTipo = (todas: BancadaDef[], tipo: TipoProjeto) => todas.filter((b) => b.tipos.includes(tipo));

/**
 * Prompt do agente: o texto dele mais o índice curto das skills que ele usa (corpo sob demanda pelo carregador).
 * É o que faz o agente "saber usar as skills" sem carregar as da bancada inteira.
 */
export function promptDoAgente(b: BancadaDef, agenteId: string, opts: PromptOpts = {}): string {
  const a = b.agentes.find((x) => x.id === agenteId);
  if (!a) throw new Error(`agente desconhecido na bancada ${b.id}: ${agenteId}`);
  let out = a.prompt.trimEnd();
  const lines: string[] = [];
  const seen = new Set<string>();
  if (b.skills) {
    const loader = createSkillLoader({ dir: b.skills.dir });
    const pool = a.skills ?? b.skills.usar;
    for (const e of loader.index()) {
      if ((pool && !pool.includes(e.name)) || (opts.filtro && !opts.filtro(e.name))) continue;
      lines.push(`- ${e.name}: ${e.description}`);
      seen.add(e.name);
    }
  }
  const extras = (opts.extras ?? []).filter((x) => !seen.has(x.nome));
  for (const x of extras) if (x.conteudo === undefined) lines.push(`- ${x.nome}: ${x.descricao}`);
  if (lines.length) out += `\n\nSkills desta bancada (peça o conteúdo pelo nome quando precisar):\n${lines.join("\n")}`;
  // skills do usuário vão inteiras (já sanitizadas no registro), até um orçamento fixo
  let budget = MAX_USER_SKILLS_CHARS;
  const user: string[] = [];
  for (const x of extras) {
    if (x.conteudo === undefined) continue;
    const block = `### ${x.nome}\n${x.descricao}\n\n${x.conteudo.trim()}`;
    if (block.length > budget) {
      if (budget > 200) user.push(`${block.slice(0, budget - 15)}\n...[truncado]`);
      budget = 0;
      break;
    }
    user.push(block);
    budget -= block.length;
  }
  if (user.length) out += `\n\nSkills do usuário (siga quando o pedido tocar no assunto):\n\n${user.join("\n\n")}`;
  return out;
}

/** Ajustes do prompt vindos da configuração do usuário (src/ajustes): skills desligadas e skills acrescentadas. */
export interface PromptOpts {
  /** false = a skill da definição fica fora do índice deste agente */
  filtro?: (nome: string) => boolean;
  /** skills ligadas nesta bancada além das da definição: sem `conteudo` entram no índice; com `conteudo` (do usuário) entram inteiras */
  extras?: { nome: string; descricao: string; conteudo?: string }[];
}

/** Orçamento das skills do usuário no prompt de um agente (caracteres). */
export const MAX_USER_SKILLS_CHARS = 12_000;

/** Caminho relativo de uma bancada dentro da biblioteca, para mensagens. */
export const relBancada = (root: string, b: BancadaDef) => relative(root, b.pasta).split(sep).join("/");
