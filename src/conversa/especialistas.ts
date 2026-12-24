import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse as parseYaml } from "yaml";
import type { Tier } from "../core/types.js";
import type { PapelBancada, TipoProjeto } from "../workbench/bancada.js";
import { ESFORCOS, GRUPOS, NIVEIS, type Esforco, type GrupoEspecialista, type Nivel } from "./tipos.js";

/**
 * Especialistas do chat simples (docs/PLANO-IMPLEMENTACAO-NIVEIS.md, seção 2.3). Cada um é um arquivo `agentes/<id>.md`:
 * cabeçalho YAML com nome, quando usar, grupo, nível, modelo, ferramentas, áreas de gravação, guias e MCP; o corpo é a
 * instrução. Os do Armes ficam em `agentes/` na raiz; os do usuário, em `<dados>/agentes/` (o do usuário vence).
 */

export const FERRAMENTAS_ESPECIALISTA = [
  "read_file", "write_file", "edit_file", "list_dir", "grep", "glob", "bash", "processo",
  "capturar_tela", "analisar_imagem", "analisar_site", "web_buscar", "web_ler", "usar_skill",
] as const;
export type FerramentaEspecialista = (typeof FERRAMENTAS_ESPECIALISTA)[number];

export interface Especialista {
  id: string;
  nome: string;
  quandoUsar: string;
  /** leve | medio | pesado, ou um modelo explícito (`fornecedor/modelo`) */
  modelo: string;
  /** usado quando o modelo principal falha depois das repetições normais */
  modeloReserva?: string;
  /** ausente = o do nível de modelo na config */
  esforco?: Esforco;
  /** o que ele faz; cada nível libera alguns grupos para o Chefe chamar sozinho. Para ler, use `grupoPadrao` */
  grupo: GrupoEspecialista;
  /** o nível mais baixo em que o Chefe pode chamá-lo sozinho */
  aPartirDe: Nivel;
  /** pode assumir a conversa com o usuário (seção 3.9) */
  conversaDireta: boolean;
  ferramentas: FerramentaEspecialista[];
  /** caminhos onde pode gravar (padrões como `src/**`); vazio = só lê */
  escrita: string[];
  /** guias que vão sempre no prompt */
  skills: string[];
  /** guias carregados quando precisa (`usar_skill`) */
  guias: string[];
  /** ferramentas sem as quais ele não é oferecido (ex.: revisor de tela sem captura) */
  exige: FerramentaEspecialista[];
  /** ids dos servidores MCP que ele pode usar: os do catálogo e os das técnicas aprovadas em Configurações */
  mcp: string[];
  maxTurnos: number;
  /** só é oferecido nestes tipos de projeto (web, mobile, hardware); ausente = em todos */
  tipos?: TipoProjeto[];
  /** papel na tela (o blob do agente) */
  papel: PapelBancada;
  instrucao: string;
  origem: "armes" | "usuario";
  arquivo: string;
}

export interface CargaEspecialistas {
  lista: Especialista[];
  erros: string[];
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
const TIERS: Record<string, Tier> = { leve: "light", medio: "medium", médio: "medium", pesado: "heavy", light: "light", medium: "medium", heavy: "heavy" };
const TIPOS: readonly string[] = ["web", "mobile", "hardware"];
const PAPEIS: PapelBancada[] = ["planejador", "implementador", "verificador", "pesquisador", "revisor"];
/** campos que só aceitam estes valores; outro recusa o arquivo */
const FECHADOS: [campo: string, valores: readonly string[]][] = [["grupo", GRUPOS], ["a_partir_de", NIVEIS], ["esforco", ESFORCOS]];
/** quem planeja pode gravar aqui e continua sendo do grupo `planejar` */
const PASTAS_DE_PLANO = ["plano/**", "artefatos/**", "referencias/**"];
const NIVEL_DO_GRUPO: Record<GrupoEspecialista, Nivel> = { ler: "medio", construir: "alto", revisar: "alto", planejar: "extra" };

/** Nível do modelo pedido; modelo explícito usa o nível médio como base de preço e de cadeia. */
export function nivelDoModelo(modelo: string): Tier {
  return TIERS[modelo.trim().toLowerCase()] ?? "medium";
}

/** true quando `modelo` é um id explícito (`fornecedor/modelo`), não um nível. */
export function modeloExplicito(modelo: string): string | undefined {
  const m = modelo.trim();
  return TIERS[m.toLowerCase()] ? undefined : m.includes("/") ? m : undefined;
}

/** Área que sai da pasta do projeto (`..` ou caminho absoluto): não vale nem quando um padrão a aceitaria. */
export const saiDaPasta = (area: string) => area.includes("..") || /^[\\/]|^[a-z]:/i.test(area);

/**
 * Todo arquivo que `padrao` alcança está dentro de uma das `areas`? Mesmos curingas de `matchWritePath`. Os do padrão
 * viram símbolos que só um curinga igual ou mais largo da área aceita: `src/*` cabe em `src/**`, o contrário não.
 */
export function dentroDasAreas(padrao: string, areas: readonly string[]): boolean {
  const normal = (s: string) => s.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "/**");
  const esc = (s: string) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  const alvo = normal(padrao).replace(/\*\*/g, "\u0002").replace(/\*/g, "\u0001");
  return areas.some((a) => {
    const re = normal(a).split("**").map((p) => p.split("*").map(esc).join("[^/\\u0002]*")).join("[^]*");
    return new RegExp(`^${re}$`).test(alvo);
  });
}

/**
 * O grupo do especialista: o que o arquivo diz ou, sem o campo (arquivo do usuário de antes dos níveis), o que as
 * ferramentas e o papel mostram. Quem precisa do grupo chama esta função, porque o campo pode não existir.
 */
export function grupoPadrao(e: Pick<Especialista, "ferramentas" | "escrita" | "papel"> & { grupo?: GrupoEspecialista }): GrupoEspecialista {
  if (e.grupo) return e.grupo;
  if (e.papel === "planejador" && e.escrita.every((a) => dentroDasAreas(a, PASTAS_DE_PLANO))) return "planejar";
  if (e.ferramentas.includes("write_file") || e.ferramentas.includes("edit_file")) return "construir";
  return e.papel === "revisor" || e.papel === "verificador" ? "revisar" : "ler";
}

/** A partir de que nível o Chefe chama alguém do grupo, quando o arquivo não diz. */
export const aPartirDePadrao = (grupo: GrupoEspecialista): Nivel => NIVEL_DO_GRUPO[grupo];

function separarCabecalho(raw: string): { cab: Record<string, unknown>; corpo: string } | null {
  const txt = raw.replace(/^\uFEFF/, "");
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(txt);
  if (!m) return null;
  const cab = parseYaml(m[1]);
  if (!cab || typeof cab !== "object" || Array.isArray(cab)) return null;
  return { cab: cab as Record<string, unknown>, corpo: m[2].trim() };
}

const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x.trim()).map((x) => x.trim()) : []);
const num = (v: unknown, padrao: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : padrao);

/** Lê um arquivo de especialista. Devolve o especialista ou o motivo da recusa. */
export function lerEspecialista(arquivo: string, origem: Especialista["origem"]): Especialista | string {
  let raw: string;
  try {
    raw = readFileSync(arquivo, "utf8");
  } catch (e) {
    return `não consegui ler: ${(e as Error).message}`;
  }
  let partes: ReturnType<typeof separarCabecalho>;
  try {
    partes = separarCabecalho(raw);
  } catch (e) {
    return `cabeçalho YAML inválido: ${(e as Error).message}`;
  }
  if (!partes) return "falta o cabeçalho entre linhas ---";
  const { cab, corpo } = partes;
  const id = String(cab.id ?? arquivo.replace(/\\/g, "/").split("/").pop()!.replace(/\.md$/i, "")).trim();
  if (!ID.test(id)) return `id inválido: ${id}`;
  const nome = typeof cab.nome === "string" ? cab.nome.trim() : "";
  const quando = typeof cab.quando_usar === "string" ? cab.quando_usar.trim() : "";
  if (!nome) return "falta nome";
  if (!quando) return "falta quando_usar";
  if (!corpo) return "falta a instrução (corpo do arquivo)";
  const modelo = typeof cab.modelo === "string" && cab.modelo.trim() ? cab.modelo.trim() : "medio";
  const ferramentas = lista(cab.ferramentas);
  const exige = lista(cab.exige);
  const desconhecidas = (l: string[]) => l.filter((f) => !(FERRAMENTAS_ESPECIALISTA as readonly string[]).includes(f)).join(", ");
  if (desconhecidas(ferramentas)) return `ferramentas desconhecidas: ${desconhecidas(ferramentas)}`;
  if (desconhecidas(exige)) return `exige ferramentas desconhecidas: ${desconhecidas(exige)}`;
  for (const [campo, valores] of FECHADOS) {
    const v = cab[campo];
    if (v !== undefined && v !== null && !(typeof v === "string" && valores.includes(v))) return `${campo} desconhecido: ${String(v)} (use ${valores.join(", ")})`;
  }
  const escrita = lista(cab.escrita);
  const grava = ferramentas.includes("write_file") || ferramentas.includes("edit_file");
  if (escrita.length && !grava) return "escrita declarada sem write_file ou edit_file";
  if (grava && !escrita.length) return "write_file/edit_file sem áreas de escrita (campo escrita)";
  if (escrita.some(saiDaPasta)) return "área de escrita precisa ser relativa à pasta do projeto";
  const tipos = lista(cab.tipos);
  if (tipos.some((t) => !TIPOS.includes(t))) return `tipos desconhecidos: ${tipos.filter((t) => !TIPOS.includes(t)).join(", ")}`;
  const papel = (PAPEIS as string[]).includes(String(cab.papel)) ? (cab.papel as PapelBancada) : grava ? "implementador" : "pesquisador";
  const grupo = grupoPadrao({ ferramentas: ferramentas as FerramentaEspecialista[], escrita, papel, ...(cab.grupo ? { grupo: cab.grupo as GrupoEspecialista } : {}) });
  return {
    id,
    nome,
    quandoUsar: quando,
    modelo,
    ...(typeof cab.modelo_reserva === "string" && cab.modelo_reserva.trim() ? { modeloReserva: cab.modelo_reserva.trim() } : {}),
    ...(cab.esforco ? { esforco: cab.esforco as Esforco } : {}),
    grupo,
    aPartirDe: cab.a_partir_de ? (cab.a_partir_de as Nivel) : aPartirDePadrao(grupo),
    conversaDireta: cab.conversa_direta === true,
    ferramentas: ferramentas as FerramentaEspecialista[],
    escrita,
    skills: lista(cab.skills),
    guias: lista(cab.guias),
    exige: exige as FerramentaEspecialista[],
    mcp: lista(cab.mcp),
    maxTurnos: Math.round(num(cab.max_turnos, 25, 2, 200)),
    papel,
    ...(tipos.length ? { tipos: tipos as TipoProjeto[] } : {}),
    instrucao: corpo,
    origem,
    arquivo,
  };
}

/** Carrega os especialistas das pastas, em ordem: um id repetido numa pasta posterior substitui o anterior. */
export function carregarEspecialistas(pastas: { dir: string; origem: Especialista["origem"] }[]): CargaEspecialistas {
  const porId = new Map<string, Especialista>();
  const erros: string[] = [];
  for (const { dir, origem } of pastas) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const nome of readdirSync(dir).sort()) {
      if (!/\.md$/i.test(nome) || /^readme\.md$/i.test(nome)) continue;
      const arq = join(dir, nome);
      const r = lerEspecialista(arq, origem);
      if (typeof r === "string") erros.push(`${nome}: ${r}`);
      else porId.set(r.id, r);
    }
  }
  return { lista: [...porId.values()].sort((a, b) => a.id.localeCompare(b.id)), erros };
}
