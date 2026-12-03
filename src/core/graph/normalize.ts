import type { StepDef } from "../types.js";
import type { Cond, GraphDef, NodeDef, StateKeyDef } from "./types.js";

/**
 * Converte a definição escrita no YAML (grafo `nodes:` ou o formato antigo linear `steps:`)
 * para o `GraphDef` com os padrões preenchidos. Não valida: isso é `validateGraph`.
 *
 * Padrões: `start` = primeiro nó; `next` omitido = próximo nó da lista (o último termina o grafo);
 * `task.writes` = id do nó; `papel` = executor; `parallel.onFailure` = fail-fast;
 * `approval.maxRevisions` = 5; condições em texto viram objetos.
 */
export function normalizeGraph(raw: any): GraphDef {
  if (!raw || typeof raw !== "object") throw new Error("workflow vazio ou inválido");
  if (raw.__normalized) return raw as GraphDef;
  const legacy = !raw.nodes && Array.isArray(raw.steps);
  const list: any[] = legacy ? (raw.steps as StepDef[]).map(fromStep) : Array.isArray(raw.nodes) ? raw.nodes : [];
  const state: Record<string, StateKeyDef> = {};
  for (const [k, v] of Object.entries(raw.state ?? {})) state[k] = typeof v === "string" ? { type: v as StateKeyDef["type"] } : { ...(v as StateKeyDef) };
  if (legacy) for (const n of list) if (n.type === "task") state[n.writes] ??= { type: "text", label: LEGACY_LABEL[n.id] };

  const nodes: NodeDef[] = list.map((n, i) => {
    const after = i + 1 < list.length ? String(list[i + 1]?.id) : null;
    const o: any = { ...n };
    switch (o.type) {
      case "task":
        o.writes ??= o.id;
        o.papel ??= "executor";
        o.next = nextOf(o, after);
        break;
      case "join":
        o.writes ??= o.id;
        o.next = nextOf(o, after);
        break;
      case "approval":
        o.maxRevisions ??= 5;
        o.next = nextOf(o, after);
        break;
      case "loop":
        if (typeof o.until === "string") o.until = parseCond(o.until);
        o.next = nextOf(o, after);
        break;
      case "subflow":
        o.next = nextOf(o, after);
        break;
      case "route":
        o.cases = (o.cases ?? []).map((c: any) => ({ ...c, when: typeof c.when === "string" ? parseCond(c.when) : c.when }));
        break;
      case "parallel":
        o.onFailure ??= "fail-fast";
        o.branches = (o.branches ?? []).map((b: any) => ({ ...b }));
        break;
    }
    return o as NodeDef;
  });

  const flows: Record<string, GraphDef> = {};
  for (const [k, v] of Object.entries(raw.flows ?? {})) flows[k] = normalizeGraph({ name: k, ...(v as object) });

  const def: GraphDef = {
    name: String(raw.name ?? "workflow"),
    ...(raw.description ? { description: String(raw.description) } : {}),
    state,
    start: raw.start ?? nodes[0]?.id,
    nodes,
    ...(Object.keys(flows).length ? { flows } : {}),
  };
  Object.defineProperty(def, "__normalized", { value: true, enumerable: false });
  return def;
}

const LEGACY_LABEL: Record<string, string> = { plan: "Plano", implement: "Implementação" };

function nextOf(n: any, after: string | null): string | null {
  return n.next === undefined ? after : n.next;
}

function fromStep(s: StepDef): any {
  if (s.type === "approval") return { ...s };
  const { type: _t, ...rest } = s;
  return { ...rest, type: "task", writes: s.id, papel: s.papel ?? (s.id === "plan" ? "orquestrador" : "executor") };
}

// ---------------------------------------------------------------- condições em texto

const OPS: [string, keyof Extract<Cond, { key: string }>][] = [
  [">=", "gte"],
  ["<=", "lte"],
  ["==", "eq"],
  ["!=", "ne"],
  [">", "gt"],
  ["<", "lt"],
  [" contains ", "contains"],
  [" matches ", "matches"],
];

/**
 * Condição em texto, sem parênteses: `a.b == 3`, `x != "y"`, `nota >= 0.8`, `texto contains erro`,
 * `chave exists`, `chave empty`, `not <cond>`, combinadas com `and` (mais forte) e `or`.
 */
export function parseCond(src: string): Cond {
  const s = src.trim();
  const ors = splitWord(s, "or");
  if (ors.length > 1) return { any: ors.map(parseCond) };
  const ands = splitWord(s, "and");
  if (ands.length > 1) return { all: ands.map(parseCond) };
  if (/^not\s+/i.test(s)) return { not: parseCond(s.replace(/^not\s+/i, "")) };
  const unary = s.match(/^(\S+)\s+(exists|empty)$/i);
  if (unary) return { key: unary[1], [unary[2].toLowerCase()]: true } as Cond;
  for (const [tok, op] of OPS) {
    const i = s.indexOf(tok);
    if (i > 0) {
      const key = s.slice(0, i).trim();
      const raw = s.slice(i + tok.length).trim();
      if (!key || /\s/.test(key) || !raw) break;
      return { key, [op]: literal(raw) } as Cond;
    }
  }
  throw new Error(`condição inválida: "${src}" (use "chave == valor", "chave exists", "a and b"...)`);
}

function splitWord(s: string, word: string): string[] {
  return s.split(new RegExp(`\\s+${word}\\s+`, "i")).map((x) => x.trim()).filter(Boolean);
}

function literal(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return raw.replace(/^'(.*)'$/, "$1");
  }
}
