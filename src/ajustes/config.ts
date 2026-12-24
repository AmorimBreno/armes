import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ArmesConfig, Tier } from "../core/types.js";
import { profilesOf } from "../providers/index.js";
import { lookupPrice, type PriceTable } from "../providers/pricing.js";
import { PAPEIS_BANCADA } from "../workbench/bancada.js";

/**
 * Configuração do usuário (`<dados>/config.json`, docs/TECNICAS.md e docs/API.md "Configurações"): modelo por nível e
 * por papel, tetos de gasto, ferramentas por papel, skills por bancada/agente e o liga/desliga das técnicas.
 * Tudo opcional: arquivo ausente = comportamento padrão do núcleo (armes.config.yaml + bancadas).
 */

/** Papéis configuráveis: os das bancadas mais o orquestrador do chat do projeto (Commander). */
export const PAPEIS_CONFIG = [...PAPEIS_BANCADA, "orquestrador"] as const;
export type PapelConfig = (typeof PAPEIS_CONFIG)[number];
export const TIERS: Tier[] = ["heavy", "medium", "light"];

export interface SkillAjuste {
  ativa?: boolean;
  /** ids das definições de bancada onde a skill vale (substitui o padrão da definição) */
  bancadas?: string[];
  /** `bancada/agente`: dentro de uma bancada citada aqui, só esses agentes recebem a skill */
  agentes?: string[];
}

export interface Settings {
  versao: 1;
  modelos: { niveis: Partial<Record<Tier, string>>; papeis: Partial<Record<PapelConfig, string>> };
  limites: { projetoUsd?: number; execucaoUsd?: number };
  tools: Record<string, { ativa?: boolean; papeis?: Partial<Record<PapelConfig, boolean>> }>;
  skills: Record<string, SkillAjuste>;
  tecnicas: Record<string, { ativa?: boolean }>;
}

export const defaultSettings = (): Settings => ({ versao: 1, modelos: { niveis: {}, papeis: {} }, limites: {}, tools: {}, skills: {}, tecnicas: {} });

export const MAX_USD = 10_000;

// ---------------------------------------------------------------- catálogo de modelos

export interface ModeloCatalogo {
  id: string;
  nome: string;
  /** US$ por 1 milhão de tokens (null = a tabela não tem o preço) */
  entrada: number | null;
  saida: number | null;
  /** leitura de cache, US$ por 1M tokens (null = a tabela não tem) */
  cache: number | null;
  nivelSugerido: Tier;
}

/** grafia oficial de pedaços que não seguem "primeira letra maiúscula" */
const GRAFIA: Record<string, string> = { gpt: "GPT", deepseek: "DeepSeek", glm: "GLM", oss: "OSS" };

/** "anthropic/claude-opus-5.5" → "Claude Opus 5.5"; "openai/gpt-5.2-codex" → "GPT-5.2 Codex"; "openai/o3" → "o3" */
export function nomeDoModelo(id: string): string {
  const last = id.split("/").pop() ?? id;
  // série o da OpenAI (o3, o4-mini): o nome oficial é em minúsculas
  if (/^o\d/i.test(last)) return last.toLowerCase();
  // números curtos seguidos viram versão: claude-opus-5-5 → 5.5 (datas como 20250514 ficam de fora)
  const partes: string[] = [];
  for (const w of last.split(/[-_ ]+/).filter(Boolean)) {
    const ant = partes[partes.length - 1];
    if (ant !== undefined && /^\d{1,2}$/.test(w) && /^\d{1,2}$/.test(ant)) partes[partes.length - 1] = `${ant}.${w}`;
    else partes.push(w);
  }
  let out = "";
  for (const w of partes) {
    const nome = GRAFIA[w.toLowerCase()] ?? w[0].toUpperCase() + w.slice(1);
    // GPT emenda a versão com hífen: GPT-5.5
    out += !out ? nome : out.endsWith("GPT") && /^\d/.test(nome) ? `-${nome}` : ` ${nome}`;
  }
  return out;
}

/**
 * Modelos do provedor principal: as entradas da tabela de preços (`src/providers/pricing.yaml` + bloco `pricing` da
 * config) com o prefixo do perfil principal ou do tipo dele, mais os modelos que os níveis já usam. Preço por 1M tokens.
 */
export function catalogoModelos(cfg: ArmesConfig, table: PriceTable): ModeloCatalogo[] {
  const profile = profilesOf(cfg)[cfg.provider];
  const prefixes = [...new Set([cfg.provider, profile?.type].filter(Boolean) as string[])];
  const ids = new Set<string>();
  for (const k of Object.keys(table.models)) {
    if (k.includes("*")) continue;
    for (const p of prefixes) if (k.startsWith(`${p}/`)) ids.add(k.slice(p.length + 1));
  }
  const tierModel = new Map<string, Tier>();
  for (const t of TIERS) {
    const m = profile?.tiers?.[t]?.model ?? cfg.tiers[t]?.model;
    if (m) {
      ids.add(m);
      if (!tierModel.has(m)) tierModel.set(m, t);
    }
  }
  const out: ModeloCatalogo[] = [];
  for (const id of ids) {
    const hit = lookupPrice(table, prefixes.map((p) => `${p}/${id}`).concat([id]));
    const entrada = hit ? hit.price.input : null;
    const saida = hit ? hit.price.output : null;
    const cache = hit && typeof hit.price.cacheRead === "number" ? hit.price.cacheRead : null;
    const sug: Tier = tierModel.get(id) ?? (saida === null ? "medium" : saida >= 15 ? "heavy" : saida >= 5 ? "medium" : "light");
    out.push({ id, nome: nomeDoModelo(id), entrada, saida, cache, nivelSugerido: sug });
  }
  const order = { heavy: 0, medium: 1, light: 2 } as const;
  return out.sort((a, b) => order[a.nivelSugerido] - order[b.nivelSugerido] || (b.saida ?? 0) - (a.saida ?? 0) || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------- arquivo

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strList = (v: unknown) => (Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : undefined);

/**
 * Lê o config.json sem quebrar: o que for inválido é descartado e vira aviso (o arquivo só é reescrito quando a
 * pessoa salvar algo). Modelo fora do catálogo também é descartado (o núcleo volta ao padrão daquele nível/papel).
 */
export function parseSettings(raw: unknown, catalogo: Set<string>): { settings: Settings; avisos: string[] } {
  const s = defaultSettings();
  const avisos: string[] = [];
  if (!isObj(raw)) return { settings: s, avisos: raw === undefined ? [] : ["config.json não é um objeto: usando o padrão"] };
  const m = isObj(raw.modelos) ? raw.modelos : {};
  for (const [k, v] of Object.entries(isObj(m.niveis) ? m.niveis : {})) {
    if (!TIERS.includes(k as Tier)) avisos.push(`nível desconhecido em modelos.niveis: ${k}`);
    else if (typeof v !== "string" || !catalogo.has(v)) avisos.push(`modelo fora do catálogo em modelos.niveis.${k}: ${String(v)} (voltou ao padrão)`);
    else s.modelos.niveis[k as Tier] = v;
  }
  for (const [k, v] of Object.entries(isObj(m.papeis) ? m.papeis : {})) {
    if (!(PAPEIS_CONFIG as readonly string[]).includes(k)) avisos.push(`papel desconhecido em modelos.papeis: ${k}`);
    else if (typeof v !== "string" || !catalogo.has(v)) avisos.push(`modelo fora do catálogo em modelos.papeis.${k}: ${String(v)} (voltou ao padrão)`);
    else s.modelos.papeis[k as PapelConfig] = v;
  }
  const l = isObj(raw.limites) ? raw.limites : {};
  for (const k of ["projetoUsd", "execucaoUsd"] as const) {
    const v = l[k];
    if (v === undefined || v === null) continue;
    if (typeof v === "number" && v > 0 && v <= MAX_USD) s.limites[k] = v;
    else avisos.push(`limites.${k} inválido: ${String(v)}`);
  }
  for (const [name, t] of Object.entries(isObj(raw.tools) ? raw.tools : {})) {
    if (!isObj(t)) continue;
    const e: Settings["tools"][string] = {};
    if (typeof t.ativa === "boolean") e.ativa = t.ativa;
    if (isObj(t.papeis)) {
      e.papeis = {};
      for (const [p, v] of Object.entries(t.papeis)) if ((PAPEIS_CONFIG as readonly string[]).includes(p) && typeof v === "boolean") e.papeis[p as PapelConfig] = v;
    }
    s.tools[name] = e;
  }
  for (const [id, k] of Object.entries(isObj(raw.skills) ? raw.skills : {})) {
    if (!isObj(k)) continue;
    const e: SkillAjuste = {};
    if (typeof k.ativa === "boolean") e.ativa = k.ativa;
    const b = strList(k.bancadas);
    if (b) e.bancadas = b;
    const a = strList(k.agentes);
    if (a) e.agentes = a;
    s.skills[id] = e;
  }
  for (const [id, k] of Object.entries(isObj(raw.tecnicas) ? raw.tecnicas : {})) if (isObj(k) && typeof k.ativa === "boolean") s.tecnicas[id] = { ativa: k.ativa };
  return { settings: s, avisos };
}

/** `config.json` com escrita atômica (grava ao lado e renomeia por cima). */
export class SettingsFile {
  constructor(readonly path: string) {}

  read(): { raw: unknown; erro?: string } {
    if (!existsSync(this.path)) return { raw: undefined };
    try {
      return { raw: JSON.parse(readFileSync(this.path, "utf8")) };
    } catch (e) {
      return { raw: undefined, erro: `config.json ilegível (${(e as Error).message}): usando o padrão até salvar de novo` };
    }
  }

  write(s: Settings) {
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(s, null, 2)}\n`);
    renameSync(tmp, this.path);
  }
}
