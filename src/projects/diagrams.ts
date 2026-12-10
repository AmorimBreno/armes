/**
 * Diagramas apresentados pela IA (docs/API.md, seção "Diagramas"). O agente do chat ou da bancada apresenta um diagrama
 * escrevendo, na resposta, um bloco cercado com a linguagem `diagrama` e um JSON dentro:
 *
 * ```diagrama
 * { "title": "Arquitetura da loja", "kind": "architecture", "data": { "nodes": [...], "edges": [...] }, "bench": "api" }
 * ```
 *
 * Bloco cercado e não ferramenta: funciona igual no Commander (que não tem ferramentas), nos agentes das bancadas (laço
 * com ferramentas) e no modo demo, sem mexer no perfil de ferramentas do núcleo; e o texto em volta continua sendo a
 * resposta normal. O núcleo tira o bloco do texto, valida e guarda o diagrama em `project_benches.diagrams`.
 * `data` segue o JSON do kit de diagramas do front (design/catalogo/components/diagrams/diagram-kit.js).
 */

export const DIAGRAM_KINDS = ["architecture", "flow", "graph"] as const;
export type DiagramKind = (typeof DIAGRAM_KINDS)[number];

export interface DiagramInput {
  title: string;
  kind: DiagramKind;
  data: { nodes: Record<string, unknown>[]; edges: Record<string, unknown>[]; groups?: unknown[] } & Record<string, unknown>;
  /** bancada (id da instância) onde o diagrama fica; ausente = a bancada em foco ou a primeira */
  bench?: string;
}

/** Diagrama guardado na bancada (mesmo formato do front: `{ id, title, kind, data }`, mais a origem). */
export interface StoredDiagram {
  id: string;
  title: string;
  kind: DiagramKind;
  data: DiagramInput["data"];
  /** apresentado pela IA (o front reaproveita a aba) */
  ai: true;
  /** quem apresentou: "chat" ou o id do agente da bancada */
  source: string;
  at: number;
}

export const DIAGRAM_LIMITS = { bytes: 32 * 1024, nodes: 60, edges: 120, groups: 20, title: 120, idLen: 60, label: 160, perMessage: 3, perBench: 20 } as const;

/** Fluxo de telas (kind flow): moldura, formas de fluxograma, elemento por cima da tela e selo sim/não (diagram-kit.js). */
export const FLOW_DEVICES = ["phone", "browser", "desktop"] as const;
export const FLOW_SHAPES = ["screen", "start", "end", "process", "decision", "io"] as const;
export const FLOW_OVERLAYS = ["popup", "snackbar", "sheet", "toast"] as const;
export const FLOW_ANSWERS = ["sim", "nao"] as const;
const DESC_MAX = 300;

const FENCE = "```diagrama";
const BLOCK = /```diagrama[^\n]*\n([\s\S]*?)```/g;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Valida um diagrama vindo da IA. Devolve o diagrama limpo ou a mensagem do problema (em português). */
export function validateDiagram(raw: unknown): { ok: true; diagram: DiagramInput } | { ok: false; error: string } {
  const L = DIAGRAM_LIMITS;
  const no = (error: string) => ({ ok: false as const, error });
  if (!isObj(raw)) return no("o bloco precisa ser um objeto JSON com title, kind e data");
  const title = typeof raw.title === "string" ? raw.title.replace(/\s+/g, " ").trim() : "";
  if (!title) return no("falta o título (title)");
  if (title.length > L.title) return no(`título longo demais (máximo ${L.title} caracteres)`);
  if (!DIAGRAM_KINDS.includes(raw.kind as DiagramKind)) return no(`tipo inválido (kind): use ${DIAGRAM_KINDS.join(", ")}`);
  if (raw.bench !== undefined && (typeof raw.bench !== "string" || !raw.bench)) return no("bench precisa ser o id da bancada");
  const data = raw.data;
  if (!isObj(data)) return no('data precisa ser um objeto com "nodes" e "edges"');
  let size = 0;
  try {
    size = Buffer.byteLength(JSON.stringify(data), "utf8");
  } catch {
    return no("data não é JSON serializável");
  }
  if (size > L.bytes) return no(`data grande demais (${Math.ceil(size / 1024)} KB; máximo ${L.bytes / 1024} KB)`);
  if (!Array.isArray(data.nodes) || !data.nodes.length) return no('data.nodes precisa ser uma lista com ao menos um nó');
  if (data.nodes.length > L.nodes) return no(`nós demais (${data.nodes.length}; máximo ${L.nodes})`);
  if (data.edges !== undefined && !Array.isArray(data.edges)) return no("data.edges precisa ser uma lista");
  const edges = (data.edges ?? []) as unknown[];
  if (edges.length > L.edges) return no(`arestas demais (${edges.length}; máximo ${L.edges})`);
  if (data.groups !== undefined && (!Array.isArray(data.groups) || data.groups.length > L.groups)) return no(`data.groups precisa ser uma lista de até ${L.groups} grupos`);
  const ids = new Set<string>();
  for (const [i, n] of (data.nodes as unknown[]).entries()) {
    if (!isObj(n) || typeof n.id !== "string" || !n.id.trim()) return no(`nodes[${i}] precisa de "id" (texto)`);
    if (n.id.length > L.idLen) return no(`nodes[${i}]: id longo demais`);
    if (ids.has(n.id)) return no(`id de nó repetido: "${n.id}"`);
    if (n.label !== undefined && (typeof n.label !== "string" || n.label.length > L.label)) return no(`nodes[${i}]: label precisa ser texto de até ${L.label} caracteres`);
    ids.add(n.id);
  }
  for (const [i, e] of edges.entries()) {
    if (!isObj(e)) return no(`edges[${i}] precisa ser um objeto`);
    for (const k of ["from", "to"] as const) if (typeof e[k] !== "string" || !ids.has(e[k] as string)) return no(`edges[${i}]: o nó "${String(e[k])}" (${k}) não existe em nodes`);
  }
  if (raw.kind === "flow") {
    const err = validarFluxo(data, edges);
    if (err) return no(err);
  }
  const clean = { ...data, nodes: data.nodes as Record<string, unknown>[], edges: edges as Record<string, unknown>[] };
  return { ok: true, diagram: { title, kind: raw.kind as DiagramKind, data: clean, ...(raw.bench ? { bench: raw.bench as string } : {}) } };
}

/** Campos do fluxo de telas: enums e descrições curtas (o tooltip do diagrama mostra desc). */
function validarFluxo(data: Record<string, unknown>, edges: unknown[]): string | null {
  const um = (v: unknown, lista: readonly string[]) => v === undefined || lista.includes(v as string);
  const desc = (v: unknown) => v === undefined || (typeof v === "string" && v.length <= DESC_MAX);
  if (!um(data.device, FLOW_DEVICES)) return `data.device inválido: use ${FLOW_DEVICES.join(", ")}`;
  for (const [i, n] of (data.nodes as Record<string, unknown>[]).entries()) {
    if (!um(n.shape, FLOW_SHAPES)) return `nodes[${i}]: shape inválido (use ${FLOW_SHAPES.join(", ")})`;
    if (!desc(n.desc)) return `nodes[${i}]: desc precisa ser texto de até ${DESC_MAX} caracteres`;
    const sc = n.screen;
    if (sc === undefined) continue;
    if (!isObj(sc)) return `nodes[${i}]: screen precisa ser um objeto`;
    if (!um(sc.overlay, FLOW_OVERLAYS)) return `nodes[${i}]: screen.overlay inválido (use ${FLOW_OVERLAYS.join(", ")})`;
    if (sc.ghost !== undefined && typeof sc.ghost !== "boolean") return `nodes[${i}]: screen.ghost precisa ser true ou false`;
    if (sc.blocks !== undefined && !Array.isArray(sc.blocks)) return `nodes[${i}]: screen.blocks precisa ser uma lista`;
    for (const [j, b] of ((sc.blocks as unknown[]) ?? []).entries()) {
      if (!isObj(b)) return `nodes[${i}].screen.blocks[${j}] precisa ser um objeto`;
      if (!desc(b.desc)) return `nodes[${i}].screen.blocks[${j}]: desc precisa ser texto de até ${DESC_MAX} caracteres`;
    }
  }
  for (const [i, e] of (edges as Record<string, unknown>[]).entries()) {
    if (!um(e.answer, FLOW_ANSWERS)) return `edges[${i}]: answer inválido (use sim ou nao)`;
    if (!desc(e.desc)) return `edges[${i}]: desc precisa ser texto de até ${DESC_MAX} caracteres`;
  }
  return null;
}

/**
 * Tira os blocos ```diagrama do texto. Cada bloco vira um diagrama válido ou um erro (JSON quebrado, forma errada,
 * blocos demais). O texto volta sem os blocos (e sem as linhas vazias que sobraram).
 */
export function extractDiagrams(text: string): { text: string; diagrams: DiagramInput[]; errors: string[] } {
  const diagrams: DiagramInput[] = [];
  const errors: string[] = [];
  if (!text.includes(FENCE)) return { text, diagrams, errors };
  let n = 0;
  let out = text.replace(BLOCK, (_all, body: string) => {
    n++;
    if (n > DIAGRAM_LIMITS.perMessage) {
      if (n === DIAGRAM_LIMITS.perMessage + 1) errors.push(`no máximo ${DIAGRAM_LIMITS.perMessage} diagramas por resposta`);
      return "";
    }
    let raw: unknown;
    try {
      raw = JSON.parse(body);
    } catch {
      errors.push("o JSON do bloco diagrama está quebrado");
      return "";
    }
    const v = validateDiagram(raw);
    if (v.ok) diagrams.push(v.diagram);
    else errors.push(v.error);
    return "";
  });
  // bloco aberto e nunca fechado (resposta cortada): some do texto e vira erro
  const open = out.indexOf(FENCE);
  if (open >= 0) {
    out = out.slice(0, open);
    errors.push("bloco diagrama sem o fechamento ```");
  }
  return { text: out.replace(/\n{3,}/g, "\n\n").trim(), diagrams, errors };
}

/**
 * Parte visível de um texto que ainda está chegando (deltas): sem os blocos completos, sem o bloco aberto e sem um
 * começo de cerca (```diag...) no fim, que pode virar bloco no próximo trecho. Cresce sempre (só corta o final).
 */
export function visibleWhileStreaming(acc: string): string {
  let out = acc.includes(FENCE) ? acc.replace(BLOCK, "") : acc;
  const open = out.indexOf(FENCE);
  if (open >= 0) out = out.slice(0, open);
  for (let k = Math.min(FENCE.length - 1, out.length); k > 0; k--) {
    if (FENCE.startsWith(out.slice(-k))) {
      out = out.slice(0, -k);
      break;
    }
  }
  return out;
}

/** Instrução para o modelo (Commander do projeto e agentes das bancadas). */
export const DIAGRAM_HELP = `Para APRESENTAR um diagrama ao usuário (arquitetura, fluxo de telas ou plano de execução), escreva uma frase curta e depois um bloco assim, com JSON válido:
\`\`\`diagrama
{"title":"Arquitetura do projeto","kind":"architecture","data":{"nodes":[{"id":"web","type":"client","label":"Front-end"},{"id":"api","type":"api","label":"API"},{"id":"db","type":"db","label":"Banco de dados"}],"edges":[{"from":"web","to":"api","label":"HTTPS"},{"from":"api","to":"db"}]}}
\`\`\`
kind: architecture (types: client, api, service, db, queue, external), flow (telas: nodes com label, sub e, para desenhar o que há dentro de cada tela, "screen":{"blocks":[{"k":"title"},{"k":"list","n":4},{"k":"button"}]} com k entre title, text, tiles, cards, list, chips, button, graph, bubbles, toolbar, canvas, progress, tabs, hero, input, nav, image e n = quantidade, no máximo uns 4 blocos por tela; edges com label e "main": true no caminho principal. No fluxo, "device" em data escolhe a moldura (browser para web, phone para mobile, desktop); nodes podem ter "shape" (start e end em pílula, process, decision em losango, io para entrada/saída; padrão screen) e "desc" (frase curta que aparece ao passar o mouse, como "usuário insere o nome no campo"); blocos podem ter "id" e "desc"; screen.overlay (popup, snackbar, sheet, toast) desenha o elemento por cima da tela apagada e screen.ghost: true a tela prevista tracejada; edges podem ter "answer": "sim" ou "nao" (selo ✓/✕ saindo de uma decisão), "gesture" (tap, type, swipe-left…), "fromHot" (id do bloco de onde sai) e "desc") ou graph (types: task, approval, parallel, join, route, loop, end; status: pending, running, waiting, done). Até ${DIAGRAM_LIMITS.nodes} nós, ids únicos, toda aresta liga nós que existem. Opcional: "bench" com o id da bancada.`;
