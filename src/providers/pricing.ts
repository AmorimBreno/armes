/**
 * Tabela de preços configurável (src/providers/pricing.yaml), com data de referência.
 * Ordem de verdade do custo: o que o provedor informa > esta tabela > catálogo do pi-ai > estimativa.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { ROOT } from "../core/config.js";
import type { PriceEntry, PricingTableConfig } from "../core/types.js";

export interface PriceTable {
  asOf: string;
  source?: string;
  models: Record<string, PriceEntry>;
}

export interface TokenCounts {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  /** Parte de `cacheWrite` com retenção de 1 h. */
  cacheWrite1h?: number;
}

export const defaultPricingPath = () => resolve(ROOT, process.env.ARMES_PRICING ?? "src/providers/pricing.yaml");

const isNum = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0;

function checkEntry(key: string, e: PriceEntry): void {
  if (e.alias) return;
  for (const f of ["input", "output"] as const) if (!isNum(e[f])) throw new Error(`Tabela de preços: ${key}.${f} ausente ou inválido`);
  for (const f of ["cacheRead", "cacheWrite", "cacheWrite1h"] as const)
    if (e[f] !== undefined && !isNum(e[f])) throw new Error(`Tabela de preços: ${key}.${f} inválido`);
}

export function loadPriceTable(path = defaultPricingPath()): PriceTable {
  const raw = parse(readFileSync(path, "utf8")) as PricingTableConfig;
  if (!raw?.asOf) throw new Error(`Tabela de preços ${path}: falta a data de referência (asOf)`);
  const models = raw.models ?? {};
  for (const [k, e] of Object.entries(models)) checkEntry(k, e);
  return { asOf: String(raw.asOf), source: raw.source, models };
}

let base: PriceTable | undefined;
/** Tabela padrão (carregada uma vez). */
export function basePriceTable(): PriceTable {
  return (base ??= loadPriceTable());
}

/** Aplica as sobrescritas do bloco `pricing` da config sobre a tabela base. */
export function mergePriceTable(table: PriceTable, over?: PricingTableConfig): PriceTable {
  if (!over) return table;
  const models = { ...table.models, ...(over.models ?? {}) };
  for (const [k, e] of Object.entries(over.models ?? {})) checkEntry(k, e);
  return { asOf: over.asOf ? String(over.asOf) : table.asOf, source: over.source ?? table.source, models };
}

/**
 * Procura o preço pelas chaves em ordem (ex.: `meu-perfil/modelo`, `anthropic/modelo`).
 * Segue `alias` e aceita curinga `<prefixo>/*`.
 */
export function lookupPrice(table: PriceTable, keys: string[]): { key: string; price: PriceEntry } | undefined {
  for (const key of keys) {
    let k: string | undefined = key;
    let e: PriceEntry | undefined = table.models[k];
    if (!e) {
      const star = `${key.split("/")[0]}/*`;
      if (table.models[star]) {
        k = star;
        e = table.models[star];
      }
    }
    for (let depth = 0; e?.alias && depth < 5; depth++) {
      k = e.alias;
      e = table.models[k];
    }
    if (e && !e.alias) return { key: k!, price: e };
  }
  return undefined;
}

/** Custo em US$ de um uso pelo preço da tabela (inclui escrita de 1 h e preço de contexto longo). */
export function costFromPrice(u: TokenCounts, p: PriceEntry): number {
  const prompt = u.input + u.cacheRead + u.cacheWrite;
  const r = p.longContext && prompt > p.longContext.above ? { ...p, ...p.longContext } : p;
  const w1h = Math.min(u.cacheWrite1h ?? 0, u.cacheWrite);
  const w5 = u.cacheWrite - w1h;
  const cacheRead = r.cacheRead ?? r.input;
  const cacheWrite = r.cacheWrite ?? r.input;
  const cacheWrite1h = r.cacheWrite1h ?? cacheWrite;
  return (u.input * r.input + u.output * r.output + u.cacheRead * cacheRead + w5 * cacheWrite + w1h * cacheWrite1h) / 1e6;
}
