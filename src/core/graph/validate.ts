import { PERMISSION_MODES } from "../types.js";
import { validToolsSpec } from "../tool-events.js";
import { normalizeGraph } from "./normalize.js";
import { NODE_TYPES, type Cond, type GraphDef, type GraphIssue, type NodeDef } from "./types.js";

const TIERS = ["heavy", "medium", "light"];
const STATE_TYPES = ["text", "number", "boolean", "json"];
const PAPEIS = ["orquestrador", "executor", "revisor", "junção"];
export const ROOT_SCOPE = "root";

/** Grafo validado e com os escopos calculados (o motor usa os escopos para achar o retorno dos loops). */
export interface CompiledGraph {
  def: GraphDef;
  byId: Map<string, NodeDef>;
  /** escopo de cada nó: "root", "par:<parallel>/<ramo>" ou "loop:<loop>" */
  scopeOf: Map<string, string>;
  /** escopo pai de cada escopo aninhado */
  parentScope: Map<string, string>;
  flows: Record<string, CompiledGraph>;
}

export class GraphError extends Error {
  constructor(
    public issues: GraphIssue[],
    name = "workflow",
  ) {
    super(`Workflow inválido (${name}):\n${issues.map((i) => `- [${i.code}] ${i.message}`).join("\n")}`);
    this.name = "GraphError";
  }
}

/**
 * Validador estático. Recusa: ciclo sem limite, join incompleto, rota sem `else`, chave escrita por
 * dois ramos paralelos, nó inalcançável, nó/chave/referência inexistente, `approval.revise` apontando
 * para depois, e ainda: loop sem `max`, corpo de loop que não volta, saltos entre escopos, aprovação
 * dentro de ramo paralelo, `best` sem agente juiz, leitura de chave de ramo irmão e subfluxo recursivo.
 */
export function validateGraph(raw: unknown): { ok: boolean; issues: GraphIssue[] } {
  let def: GraphDef;
  try {
    def = normalizeGraph(raw);
  } catch (e) {
    return { ok: false, issues: [{ code: "esquema", message: e instanceof Error ? e.message : String(e) }] };
  }
  const issues = analyze(def).issues;
  return { ok: issues.length === 0, issues };
}

/** Normaliza, valida e devolve o grafo compilado; lança `GraphError` com todos os achados. */
export function compileGraph(raw: unknown): CompiledGraph {
  const def = normalizeGraph(raw);
  const r = analyze(def);
  if (r.issues.length) throw new GraphError(r.issues, def.name);
  return r.compiled;
}

// ---------------------------------------------------------------- análise

/**
 * `shared` existe só na análise de um subfluxo: os nomes de `flows` são um espaço único,
 * definido no workflow raiz, e todos os grafos compilados apontam para o mesmo mapa.
 */
function analyze(def: GraphDef, shared?: { defs: Record<string, GraphDef>; compiled: Record<string, CompiledGraph> }): { issues: GraphIssue[]; compiled: CompiledGraph } {
  const issues: GraphIssue[] = [];
  const add = (code: GraphIssue["code"], message: string, node?: string) => issues.push({ code, message, ...(node ? { node } : {}) });
  const byId = new Map<string, NodeDef>();
  const flowDefs = shared?.defs ?? def.flows ?? {};
  const flows: Record<string, CompiledGraph> = shared?.compiled ?? {};
  const compiled: CompiledGraph = { def, byId, scopeOf: new Map(), parentScope: new Map(), flows };

  // 1. esquema e ids
  if (!Array.isArray(def.nodes) || !def.nodes.length) add("esquema", "o workflow não tem nós (`nodes:` ou `steps:`)");
  for (const [k, v] of Object.entries(def.state)) {
    if (!v || !STATE_TYPES.includes(v.type)) add("esquema", `estado "${k}": tipo inválido (${v?.type}); use ${STATE_TYPES.join(", ")}`);
  }
  for (const n of def.nodes ?? []) {
    if (!n || typeof n.id !== "string" || !n.id) {
      add("esquema", "nó sem `id`");
      continue;
    }
    if (byId.has(n.id)) add("id-duplicado", `id repetido "${n.id}"`, n.id);
    else byId.set(n.id, n);
    if (!NODE_TYPES.includes(n.type)) add("esquema", `nó "${n.id}": tipo "${(n as any).type}" não existe (${NODE_TYPES.join(", ")})`, n.id);
    schema(n, add);
  }
  if (!def.start || !byId.has(def.start)) add("ref-inexistente", `start aponta para "${def.start}", que não existe`);

  // 2. subfluxos embutidos (validados um a um; recursão entre eles é recusada)
  if (!shared) {
    for (const [name, sub] of Object.entries(flowDefs)) {
      const r = analyze(sub, { defs: flowDefs, compiled: flows });
      flows[name] = r.compiled;
      for (const i of r.issues) issues.push({ ...i, message: `subfluxo "${name}": ${i.message}` });
    }
    checkFlowRecursion(def, add);
  }

  // 3. referências entre nós
  const ref = (from: NodeDef, field: string, to: string | null | undefined) => {
    if (to == null) return;
    if (!byId.has(to)) add("ref-inexistente", `nó "${from.id}": ${field} aponta para "${to}", que não existe`, from.id);
  };
  for (const n of byId.values()) {
    switch (n.type) {
      case "task":
      case "join":
      case "approval":
      case "subflow":
      case "loop":
        ref(n, "next", n.next);
        break;
    }
    if (n.type === "route") {
      (n.cases ?? []).forEach((c, i) => ref(n, `cases[${i}].to`, c.to));
      ref(n, "else", n.else);
    }
    if (n.type === "parallel") {
      for (const b of n.branches ?? []) ref(n, `ramo ${b.name}`, b.start);
      ref(n, "join", n.join);
      const j = byId.get(n.join);
      if (j && j.type !== "join") add("join-sem-parallel", `parallel "${n.id}": join "${n.join}" não é um nó join`, n.id);
    }
    if (n.type === "loop") ref(n, "body", n.body);
    if (n.type === "approval") ref(n, "revise", n.revise);
    if (n.type === "subflow" && n.flow && !flowDefs[n.flow]) add("ref-inexistente", `subflow "${n.id}": fluxo "${n.flow}" não existe em flows`, n.id);
  }

  // 4. escopos (regiões de ramos e corpos de loop) a partir do início
  const { scopeOf, parentScope } = compiled;
  const reachedStop = new Set<string>();
  const walk = (from: string, scope: string, stopAt: string | null) => {
    const stack = [from];
    while (stack.length) {
      const id = stack.pop()!;
      if (id === stopAt) {
        reachedStop.add(`${scope}>${stopAt}`);
        continue;
      }
      const n = byId.get(id);
      if (!n) continue;
      const had = scopeOf.get(id);
      if (had !== undefined) {
        if (had !== scope) add("escopo", `nó "${id}" é alcançado a partir de dois escopos (${describe(had)} e ${describe(scope)}); ramos e corpos de loop só se ligam pelo parallel/join e pelo loop`, id);
        continue;
      }
      scopeOf.set(id, scope);
      const endHere = () => {
        if (scope !== ROOT_SCOPE) add("fim-em-escopo", `nó "${id}" termina o grafo dentro de ${describe(scope)}; ${scope.startsWith("par:") ? "ligue o ramo ao join" : "volte para o loop"}`, id);
      };
      switch (n.type) {
        case "task":
        case "join":
        case "approval":
        case "subflow":
          if (n.next == null) endHere();
          else stack.push(n.next);
          break;
        case "end":
          endHere();
          break;
        case "route":
          for (const c of n.cases ?? []) stack.push(c.to);
          if (n.else) stack.push(n.else);
          break;
        case "loop": {
          const inner = `loop:${id}`;
          parentScope.set(inner, scope);
          if (byId.has(n.body)) walk(n.body, inner, id);
          if (!reachedStop.has(`${inner}>${id}`)) add("loop-sem-retorno", `o corpo do loop "${id}" nunca volta para o loop`, id);
          if (n.next == null) endHere();
          else stack.push(n.next);
          break;
        }
        case "parallel":
          for (const b of n.branches ?? []) {
            const inner = `par:${id}/${b.name}`;
            parentScope.set(inner, scope);
            if (byId.has(b.start)) walk(b.start, inner, n.join);
            if (!reachedStop.has(`${inner}>${n.join}`)) add("join-incompleto", `o ramo "${b.name}" do parallel "${id}" nunca chega ao join "${n.join}"`, id);
          }
          if (n.join) stack.push(n.join);
          break;
      }
    }
  };
  if (byId.has(def.start)) walk(def.start, ROOT_SCOPE, null);
  for (const id of byId.keys()) if (!scopeOf.has(id)) add("inalcancavel", `nó "${id}" é inalcançável a partir de "${def.start}"`, id);

  const chain = (scope: string | undefined) => {
    const out: string[] = [];
    for (let s = scope; s; s = parentScope.get(s)) out.push(s);
    return out;
  };

  // 5. arestas para frente (sem retorno de loop nem revise) e ciclos
  const forward = new Map<string, string[]>();
  for (const n of byId.values()) {
    const out: string[] = [];
    const push = (t: string | null | undefined) => t != null && byId.has(t) && out.push(t);
    switch (n.type) {
      case "task":
      case "join":
      case "approval":
      case "subflow":
        push(n.next);
        break;
      case "route":
        for (const c of n.cases ?? []) push(c.to);
        push(n.else);
        break;
      case "loop":
        push(n.body);
        push(n.next);
        break;
      case "parallel":
        for (const b of n.branches ?? []) push(b.start);
        push(n.join);
        break;
    }
    const scope = scopeOf.get(n.id);
    // retorno ao loop vindo do próprio corpo é a aresta limitada por `max`
    forward.set(n.id, out.filter((t) => !(byId.get(t)?.type === "loop" && scope === `loop:${t}`)));
  }
  const cycle = findCycle(forward);
  if (cycle) add("ciclo-sem-limite", `ciclo sem limite: ${cycle.join(" → ")}; use um nó loop (com max) ou o revise de uma aprovação`, cycle[0]);

  const reaches = (from: string, to: string) => {
    const seen = new Set<string>();
    const st = [from];
    while (st.length) {
      const x = st.pop()!;
      if (x === to) return true;
      if (seen.has(x)) continue;
      seen.add(x);
      st.push(...(forward.get(x) ?? []));
    }
    return false;
  };

  // 6. join: só pode ser alcançado pelos ramos do seu parallel
  const joinOwner = new Map<string, string>();
  for (const n of byId.values()) {
    if (n.type !== "parallel" || !byId.has(n.join)) continue;
    if (joinOwner.has(n.join)) add("join-sem-parallel", `join "${n.join}" é usado por dois parallel ("${joinOwner.get(n.join)}" e "${n.id}")`, n.join);
    joinOwner.set(n.join, n.id);
  }
  for (const n of byId.values()) {
    if (n.type === "join" && !joinOwner.has(n.id)) add("join-sem-parallel", `join "${n.id}" não fecha nenhum parallel`, n.id);
    for (const t of forward.get(n.id) ?? []) {
      const owner = joinOwner.get(t);
      if (!owner || n.id === owner) continue;
      const sc = scopeOf.get(n.id) ?? "";
      if (!sc.startsWith(`par:${owner}/`)) add("join-sem-parallel", `nó "${n.id}" aponta para o join "${t}" sem ser ramo do parallel "${owner}"`, n.id);
    }
  }

  // 7. aprovações
  const hasApproval = (flowName: string, seen = new Set<string>()): boolean => {
    const f = flowDefs[flowName];
    if (!f || seen.has(flowName)) return false;
    seen.add(flowName);
    return (f.nodes ?? []).some((x) => x.type === "approval" || (x.type === "subflow" && hasApproval(x.flow, seen)));
  };
  for (const n of byId.values()) {
    const inBranch = chain(scopeOf.get(n.id)).some((s) => s.startsWith("par:"));
    if (n.type === "approval") {
      if (inBranch) add("aprovacao-em-ramo", `aprovação "${n.id}" dentro de ramo paralelo: o humano decide uma coisa por vez`, n.id);
      if (!Number.isInteger(n.maxRevisions) || n.maxRevisions! < 1) add("esquema", `aprovação "${n.id}": maxRevisions precisa ser inteiro >= 1`, n.id);
      if (n.show && !def.state[n.show]) add("chave-nao-declarada", `aprovação "${n.id}": show "${n.show}" não é chave do estado`, n.id);
      if (n.revise && byId.has(n.revise)) {
        if (scopeOf.get(n.revise) !== scopeOf.get(n.id)) add("escopo", `aprovação "${n.id}": revise "${n.revise}" está em outro escopo`, n.id);
        else if (n.revise === n.id || !reaches(n.revise, n.id)) add("revise-adiante", `aprovação "${n.id}": revise deve apontar para um nó anterior, e "${n.revise}" não vem antes`, n.id);
      }
    }
    if (n.type === "subflow" && inBranch && hasApproval(n.flow)) add("aprovacao-em-ramo", `subflow "${n.id}" tem aprovação e está dentro de ramo paralelo`, n.id);
  }

  // 8. estado: chaves escritas e lidas
  const writesOf = (n: NodeDef): string[] =>
    n.type === "task" || n.type === "join" ? [n.writes!] : n.type === "subflow" ? Object.keys(n.outputs ?? {}) : [];
  const readsOf = (n: NodeDef): { keys: string[]; steps: string[]; other: string[] } => {
    const r = { keys: [] as string[], steps: [] as string[], other: [] as string[] };
    const tpl = (s?: string) => templateRefs(s ?? "", r);
    if (n.type === "task") {
      tpl(n.system);
      tpl(n.prompt);
      tpl(n.cascade?.spec);
    }
    if (n.type === "join") {
      tpl(n.system);
      tpl(n.prompt);
    }
    if (n.type === "approval") tpl(n.message);
    if (n.type === "route") for (const c of n.cases ?? []) condKeys(c.when, r.keys);
    if (n.type === "loop" && n.until) condKeys(n.until, r.keys);
    if (n.type === "approval" && n.show) r.keys.push(n.show);
    if (n.type === "subflow") r.keys.push(...Object.values(n.inputs ?? {}));
    return r;
  };
  for (const n of byId.values()) {
    for (const k of writesOf(n)) if (!def.state[k]) add("chave-nao-declarada", `nó "${n.id}" escreve "${k}", que não está declarada em state`, n.id);
    const r = readsOf(n);
    for (const k of r.keys) {
      if (k.startsWith("$")) {
        const m = k.match(/^\$(loop|revisoes|falhas)\.([\w-]+)/);
        const want = m && { loop: "loop", revisoes: "approval", falhas: "join" }[m[1]];
        if (!m || byId.get(m[2])?.type !== want) add("ref-inexistente", `nó "${n.id}" lê "${k}": embutido inexistente (use $loop.<loop>, $revisoes.<aprovação>, $falhas.<join>)`, n.id);
      } else if (!def.state[k.split(".")[0]]) add("chave-nao-declarada", `nó "${n.id}" lê "${k}", que não está declarada em state`, n.id);
    }
    for (const s of r.steps) {
      const t = byId.get(s);
      if (!t || !writesOf(t).length) add("ref-inexistente", `nó "${n.id}" usa {{steps.${s}.output}}, mas "${s}" não é um nó que escreve no estado`, n.id);
    }
    for (const o of r.other) {
      if (o === "branches" && n.type === "join") continue;
      add("ref-inexistente", `nó "${n.id}": marcador {{${o}}} desconhecido (use task, feedback, state.<chave>, steps.<nó>.output${n.type === "join" ? ", branches" : ""})`, n.id);
    }
    if (n.type === "subflow") {
      const sub = flowDefs[n.flow];
      for (const [child, parent] of Object.entries(n.inputs ?? {})) {
        if (sub && !sub.state[child]) add("chave-nao-declarada", `subflow "${n.id}": entrada "${child}" não existe no estado do fluxo "${n.flow}"`, n.id);
        if (!def.state[parent]) add("chave-nao-declarada", `subflow "${n.id}": "${parent}" não está declarada em state`, n.id);
      }
      for (const child of Object.values(n.outputs ?? {})) {
        if (sub && !sub.state[child]) add("chave-nao-declarada", `subflow "${n.id}": saída "${child}" não existe no estado do fluxo "${n.flow}"`, n.id);
      }
    }
  }

  // 9. ramos paralelos: uma chave por ramo; ramos não leem o que o irmão escreve (contexto isolado)
  for (const p of byId.values()) {
    if (p.type !== "parallel") continue;
    const written = new Map<string, Set<string>>(); // ramo -> chaves
    const readers = new Map<string, { node: string; key: string }[]>();
    for (const b of p.branches ?? []) {
      const sc = `par:${p.id}/${b.name}`;
      const w = new Set<string>();
      const rd: { node: string; key: string }[] = [];
      for (const n of byId.values()) {
        if (!chain(scopeOf.get(n.id)).includes(sc)) continue;
        for (const k of writesOf(n)) w.add(k);
        const r = readsOf(n);
        for (const k of r.keys) if (!k.startsWith("$")) rd.push({ node: n.id, key: k.split(".")[0] });
        for (const s of r.steps) {
          const t = byId.get(s);
          if (t) for (const k of writesOf(t)) rd.push({ node: n.id, key: k });
        }
      }
      written.set(b.name, w);
      readers.set(b.name, rd);
    }
    const names = [...written.keys()];
    for (let i = 0; i < names.length; i++)
      for (let j = i + 1; j < names.length; j++)
        for (const k of written.get(names[i])!)
          if (written.get(names[j])!.has(k))
            add("chave-dupla", `chave "${k}" é escrita pelos ramos "${names[i]}" e "${names[j]}" do parallel "${p.id}"; cada chave só pode ser escrita por um ramo`, p.id);
    for (const [b, rd] of readers)
      for (const { node, key } of rd)
        for (const [other, w] of written)
          if (other !== b && w.has(key) && !written.get(b)!.has(key))
            add("leitura-isolada", `nó "${node}" (ramo "${b}") lê "${key}", escrita pelo ramo "${other}": ramos têm contexto isolado e só se veem depois do join`, node);
    if ((p.branches ?? []).length < 2) add("esquema", `parallel "${p.id}" precisa de pelo menos 2 ramos`, p.id);
    const bn = (p.branches ?? []).map((b) => b.name);
    if (new Set(bn).size !== bn.length) add("esquema", `parallel "${p.id}": nomes de ramo repetidos`, p.id);
  }

  return { issues, compiled };
}

function describe(scope: string) {
  if (scope === ROOT_SCOPE) return "o fluxo principal";
  if (scope.startsWith("loop:")) return `o corpo do loop "${scope.slice(5)}"`;
  const [p, b] = scope.slice(4).split("/");
  return `o ramo "${b}" do parallel "${p}"`;
}

type Add = (code: GraphIssue["code"], message: string, node?: string) => void;

function schema(n: NodeDef, add: Add) {
  const req = (field: string, ok: boolean) => !ok && add("esquema", `nó "${n.id}" (${n.type}): campo "${field}" obrigatório ou inválido`, n.id);
  switch (n.type) {
    case "task":
      req("agent", typeof n.agent === "string" && !!n.agent);
      req("tier", TIERS.includes(n.tier));
      req("system", typeof n.system === "string");
      req("prompt", typeof n.prompt === "string");
      req("papel", !n.papel || PAPEIS.includes(n.papel));
      if (n.cascade) req("cascade.tiers", Array.isArray(n.cascade.tiers) && n.cascade.tiers.length > 0 && n.cascade.tiers.every((t) => TIERS.includes(t)));
      req("tools", validToolsSpec(n.tools));
      if (n.maxTurns !== undefined) req("maxTurns", Number.isInteger(n.maxTurns) && n.maxTurns >= 1);
      if (n.mode !== undefined) req("mode", PERMISSION_MODES.includes(n.mode));
      if (n.check !== undefined) {
        req("check", !!n.check && typeof n.check.command === "string" && n.check.command.trim() !== "");
        if (n.check?.maxAttempts !== undefined) req("check.maxAttempts", Number.isInteger(n.check.maxAttempts) && n.check.maxAttempts >= 1 && n.check.maxAttempts <= 10);
        if (!n.tools) add("esquema", `nó "${n.id}": check exige tools`, n.id);
      }
      if (n.writePaths !== undefined)
        req("writePaths", Array.isArray(n.writePaths) && n.writePaths.length > 0 && n.writePaths.every((p) => typeof p === "string" && p.trim() !== "" && !p.includes("..") && !/^([a-zA-Z]:|[\\/])/.test(p)));
      if (n.cascade && n.tools) add("esquema", `nó "${n.id}": cascade e tools juntos ainda não são suportados`, n.id);
      break;
    case "route":
      if (!n.else) add("rota-sem-else", `rota "${n.id}" sem else: toda rota precisa de um destino padrão`, n.id);
      req("cases", Array.isArray(n.cases));
      for (const c of n.cases ?? []) {
        req("cases[].to", typeof c?.to === "string");
        req("cases[].when", isCond(c?.when));
      }
      break;
    case "parallel":
      req("branches", Array.isArray(n.branches));
      req("join", typeof n.join === "string");
      req("onFailure", n.onFailure === "fail-fast" || n.onFailure === "continue");
      for (const b of n.branches ?? []) {
        req("branches[].name", typeof b?.name === "string" && /^[\w-]+$/.test(b.name));
        req("branches[].start", typeof b?.start === "string");
        if (b?.budget) req("branches[].budget", (b.budget.usd ?? 1) > 0 && (b.budget.iterations ?? 1) >= 1);
      }
      break;
    case "join":
      req("policy", n.policy === "all" || n.policy === "best");
      if (n.policy === "best" && !n.agent) add("best-sem-agente", `join "${n.id}" com policy best precisa de um agente juiz (agent)`, n.id);
      if (n.agent) req("tier", TIERS.includes(n.tier ?? "medium"));
      break;
    case "loop":
      if (!Number.isInteger(n.max) || n.max < 1) add("loop-sem-limite", `loop "${n.id}" sem limite: "max" é obrigatório (inteiro >= 1)`, n.id);
      req("body", typeof n.body === "string");
      if (n.until !== undefined) req("until", isCond(n.until));
      break;
    case "approval":
      req("message", typeof n.message === "string");
      break;
    case "subflow":
      req("flow", typeof n.flow === "string");
      break;
  }
}

function isCond(c: any): boolean {
  if (!c || typeof c !== "object") return false;
  if (Array.isArray(c.all)) return c.all.every(isCond);
  if (Array.isArray(c.any)) return c.any.every(isCond);
  if (c.not) return isCond(c.not);
  return typeof c.key === "string" && ["eq", "ne", "gt", "gte", "lt", "lte", "contains", "matches", "exists", "empty"].some((op) => op in c);
}

function condKeys(c: Cond | string, out: string[]) {
  if (!c || typeof c !== "object") return;
  if ("all" in c) c.all.forEach((x) => condKeys(x, out));
  else if ("any" in c) c.any.forEach((x) => condKeys(x, out));
  else if ("not" in c) condKeys(c.not, out);
  else if (typeof c.key === "string") out.push(c.key);
}

/** Marcadores {{...}} de um modelo de texto. */
export function templateRefs(s: string, out: { keys: string[]; steps: string[]; other: string[] }) {
  for (const m of s.matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) {
    const t = m[1];
    if (t === "task" || t === "feedback") continue;
    const st = t.match(/^state\.([\w-]+(?:\.[\w-]+)*)$/);
    if (st) {
      out.keys.push(st[1]);
      continue;
    }
    const sp = t.match(/^steps\.([\w-]+)\.output$/);
    if (sp) out.steps.push(sp[1]);
    else out.other.push(t);
  }
}

function findCycle(edges: Map<string, string[]>): string[] | null {
  const color = new Map<string, 1 | 2>();
  const path: string[] = [];
  const dfs = (x: string): string[] | null => {
    color.set(x, 1);
    path.push(x);
    for (const y of edges.get(x) ?? []) {
      if (color.get(y) === 1) return [...path.slice(path.indexOf(y)), y];
      if (!color.has(y)) {
        const c = dfs(y);
        if (c) return c;
      }
    }
    path.pop();
    color.set(x, 2);
    return null;
  };
  for (const x of edges.keys()) {
    if (color.has(x)) continue;
    const c = dfs(x);
    if (c) return c;
  }
  return null;
}

function checkFlowRecursion(def: GraphDef, add: Add) {
  const refs = (g: GraphDef) => (g.nodes ?? []).filter((n) => n.type === "subflow").map((n) => (n as any).flow as string);
  const graph = new Map<string, string[]>([["$raiz", refs(def)]]);
  for (const [k, v] of Object.entries(def.flows ?? {})) graph.set(k, refs(v));
  const cyc = findCycle(graph);
  if (cyc) add("subflow-recursivo", `subfluxos em ciclo: ${cyc.filter((x) => x !== "$raiz").join(" → ")}`);
}
