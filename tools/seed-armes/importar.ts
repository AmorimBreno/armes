/**
 * Importador opcional do projeto "Armes" (o próprio harness) para um banco do app.
 *
 *   npm run seed:armes                                    banco padrão: %APPDATA%\Armes\armes.db (pastas em %APPDATA%\Armes\projetos)
 *   npm run seed:armes -- --db C:\caminho\armes.db        outro banco (as pastas ficam em <pasta do banco>\projetos)
 *   npm run seed:armes -- --projects C:\pastas            outra pasta das pastas dos projetos
 *   npm run seed:armes -- --dry-run                       só mostra o que faria (não cria nem grava nada)
 *   npm run seed:armes -- --force                         apaga o projeto importado antes e importa de novo
 *
 * NÃO roda na abertura do app: o instalador não traz projetos de exemplo. Feche o app antes de importar.
 * Idempotente: se o projeto (id `p-armes`) já existe, não faz nada (use --force para recriar).
 * Grava pelas classes do núcleo (ProjectStore): projeto web, bancadas (estado, etapas, decisões, arquivos, diagramas),
 * mensagens, quadro (whiteboard) e, na pasta do projeto, os arquivos de texto do seed e as imagens de referência.
 * Custos: nenhum. O gasto vem das sessões reais do núcleo, e o projeto importado começa em US$ 0.
 *
 * Definições das bancadas: as bancadas do Armes (nucleo, harness, provedores...) não existem na biblioteca embutida.
 * O importador grava as que faltam em `<dados>/bancadas/<id>/bancada.yaml` (a biblioteca do usuário, a mesma do editor de
 * bancadas; `<dados>` = `--dados` ou a pasta do banco) e marca as instâncias como definidas, mantendo as etapas feitas.
 * Assim a aba Configurar e o "Iniciar bancada" funcionam no projeto importado. Definição que já existe (embutida ou do
 * usuário) não é tocada. Também roda quando o projeto já existe ("ja-existe"): completa o que faltar.
 */
import { randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { erroVisaoVirtualizada, visaoVirtualizada } from "../../src/core/banco.js";
import { boardShapeError, ensureGitignore, slugify } from "../../src/projects/manager.js";
import { ProjectStore, type BenchRow, type BenchState, type ProjectMessage, type ProjectRow } from "../../src/projects/store.js";
import { stringify } from "yaml";

export const ARMES_ID = "p-armes";
const HERE = dirname(fileURLToPath(import.meta.url));
const SEED_DIR = join(HERE, "seed");
const ASSETS_DIR = join(HERE, "assets");
/** ordem de carga: os quatro pedaços de dados e depois o montador (seed-armes.js) */
const SEED_FILES = ["armes-arquivos.js", "armes-estudos.js", "armes-estrutura.js", "armes-diagramas.js", "seed-armes.js"];

export interface ImportOptions {
  db: string;
  /** pasta de dados do usuário (onde fica `bancadas/`); padrão: a pasta do banco, como no núcleo */
  dados?: string;
  /** biblioteca embutida (só para saber o que já existe); padrão: bancadas/ do repositório */
  embutidas?: string;
  projectsDir?: string;
  dryRun?: boolean;
  force?: boolean;
  now?: number;
}

export interface ImportResult {
  status: "criado" | "recriado" | "ja-existe" | "simulado";
  id: string;
  slug: string;
  db: string;
  dir: string;
  benches: number;
  messages: number;
  diagrams: number;
  boardItems: number;
  files: number;
  images: number;
  /** definições de bancada criadas em <dados>/bancadas nesta execução */
  definicoes: string[];
}

/** Banco padrão do app de desktop (userData do Electron, productName "Armes"). */
export function defaultDb(): string {
  if (process.platform === "win32") return join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Armes", "armes.db");
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "Armes", "armes.db");
  return join(process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"), "Armes", "armes.db");
}

/** Roda os arquivos do seed (scripts de navegador) numa caixa isolada e devolve o projeto montado. */
export function loadSeed(pid = ARMES_ID): { project: any; arquivos: { tree: unknown[]; content: Record<string, string>; images: Record<string, { alt?: string }> } } {
  const ctx: any = { AppData: { projects: [] }, ARMES_SEED_PID: pid };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of SEED_FILES) vm.runInContext(readFileSync(join(SEED_DIR, f), "utf8"), ctx, { filename: f });
  const project = ctx.AppData.projects[0];
  if (!project) throw new Error("o seed não montou o projeto (confira tools/seed-armes/seed/)");
  // sai da caixa como dados puros (sem protótipos do contexto do vm)
  return { project: JSON.parse(JSON.stringify(project)), arquivos: JSON.parse(JSON.stringify(ctx.ArmesSeed.arquivos ?? { tree: [], content: {}, images: {} })) };
}

/** Caminho relativo seguro (sem absoluto, sem `..`, sem pastas protegidas). */
function safeRel(p: string): string | null {
  if (typeof p !== "string" || !p || p.includes("\0") || isAbsolute(p) || /^[a-zA-Z]:/.test(p) || /^[\\/]/.test(p)) return null;
  const parts = p.split(/[\\/]+/).filter((x) => x && x !== ".");
  if (!parts.length || parts.some((x) => x === "..") || [".git", ".armes", "node_modules"].includes(parts[0])) return null;
  return parts.join("/");
}

/** Estado gravável: nada fica "rodando" ou "esperando" (o núcleo não tem execução aberta para o projeto importado). */
const STATE: Record<string, BenchState> = { done: "done", running: "idle", waiting: "idle", idle: "idle" };

function benchesOf(seed: any, now: number): BenchRow[] {
  return (seed.benches ?? []).map((b: any): BenchRow => ({
    id: String(b.id),
    name: String(b.name),
    short: String(b.short ?? b.name),
    icon: String(b.icon ?? "bench"),
    definida: false,
    state: STATE[b.state] ?? "idle",
    steps: (b.steps ?? []).map((s: any) => ({ t: String(s.t), done: !!s.done })),
    agents: [],
    decisions: (b.decisions ?? []).map((d: any) => ({ q: String(d.q), a: String(d.a), at: now })),
    files: (b.files ?? []).map(String),
    diagrams: (b.diagrams ?? []).map((d: any) => ({ id: String(d.id), title: String(d.title), kind: String(d.kind), ...(d.data !== undefined ? { data: d.data } : {}), ...(d.ai ? { ai: true, source: "chat", at: now } : {}) })),
    snapshots: [],
  }));
}

function messagesOf(seed: any, pid: string, now: number): ProjectMessage[] {
  const list: any[] = seed.messages ?? [];
  return list.map((m, i): ProjectMessage => {
    const out: ProjectMessage = { id: randomUUID(), from: m.from === "me" ? "me" : "ai", t: String(m.t ?? ""), ts: now - (list.length - i) * 60_000 };
    if (m.bench) out.bench = String(m.bench);
    if (m.ask) {
      out.ask = { q: String(m.ask.q), opts: (m.ask.opts ?? []).map(String), picked: m.ask.picked ?? null, kind: "question", ...(m.ask.bench ? { bench: String(m.ask.bench) } : {}) };
    }
    if (m.diagram && m.diagram.id) out.diagram = { id: String(m.diagram.id), benchId: String(m.diagram.benchId), projectId: pid };
    return out;
  });
}

/** Pasta de cada bancada do Armes no repositório (o agente principal grava só ali e em .scratch/). */
const PASTA_DA_BANCADA: Record<string, string[]> = {
  nucleo: ["src/**", "test/**", "docs/**"],
  harness: ["src/**", "bench/**", "docs/**"],
  provedores: ["src/**", "test/**", "docs/**"],
  estudos: ["bench/**", "docs/**"],
  interface: ["desktop/**", "design/**", "docs/**"],
  design: ["design/**", "docs/**"],
  bancadas: ["bancadas/**", "docs/**"],
};

/** YAML de uma bancada do Armes a partir da instância do seed (nome, ícone, etapas), no formato de docs/BANCADAS.md. */
export function definicaoDaBancada(b: BenchRow): Record<string, unknown> {
  return {
    id: b.id,
    nome: b.name,
    nomeCurto: b.short,
    icone: b.icon,
    versao: 1,
    descricao: `Bancada ${b.name} do projeto Armes (criada pelo importador do projeto Armes).`,
    tipos: ["web"],
    etapas: b.steps.map((s) => s.t),
    agentes: [
      {
        id: "implementador",
        papel: "implementador",
        principal: true,
        gravarEm: [...(PASTA_DA_BANCADA[b.id] ?? ["docs/**"]), ".scratch/**"],
        prompt: `Você cuida da bancada ${b.name} do projeto Armes. Siga as etapas na ordem, registre o andamento no arquivo de plano e grave só nos caminhos permitidos.`,
      },
    ],
  };
}

/** Ids de bancada que já existem numa biblioteca (pastas com bancada.yaml). */
function idsDaBiblioteca(dir: string): Set<string> {
  if (!existsSync(dir)) return new Set();
  return new Set(readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(join(dir, e.name, "bancada.yaml"))).map((e) => e.name));
}

/**
 * Cria em `<dados>/bancadas` as definições que faltam e marca as instâncias como definidas (versão 1), sem mexer nas
 * etapas feitas: o núcleo, ao abrir, vê a definição e não zera o progresso (mesmas etapas, `definida` já igual).
 */
function garantirDefinicoes(benches: BenchRow[], dados: string, embutidas: string): string[] {
  const usuario = join(dados, "bancadas");
  const ja = new Set([...idsDaBiblioteca(embutidas), ...idsDaBiblioteca(usuario)]);
  const criadas: string[] = [];
  for (const b of benches) {
    if (!ja.has(b.id)) {
      const dir = join(usuario, b.id);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "bancada.yaml"), `# Bancada do projeto Armes, criada pelo importador (tools/seed-armes/importar.ts). Edite no Armes (aba Configurar).
${stringify(definicaoDaBancada(b))}`);
      criadas.push(b.id);
      ja.add(b.id);
    }
    b.definida = true;
    b.versao ??= 1;
  }
  return criadas;
}

/** Itens do quadro (soltos e dentro das pastas). */
const boardItems = (b: any) => (b?.items?.length ?? 0) + (b?.folders ?? []).reduce((n: number, f: any) => n + (f.items?.length ?? 0), 0);

function existing(dbPath: string): ProjectRow | null {
  if (!existsSync(dbPath)) return null;
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const has = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='projects'").get();
    if (!has) return null;
    const r = db.prepare("SELECT id, slug, name FROM projects WHERE id = ?").get(ARMES_ID) as any;
    return r ? ({ id: r.id, slug: r.slug, name: r.name } as ProjectRow) : null;
  } finally {
    db.close();
  }
}

export function importArmes(opts: ImportOptions): ImportResult {
  const db = resolve(opts.db);
  // de dentro de um app empacotado (ex.: sessão do Claude) o %APPDATA% é uma mescla com a cópia privada do pacote:
  // gravar ali corrompe o banco do app de verdade (src/core/banco.ts)
  const virt = visaoVirtualizada(db);
  if (virt) throw erroVisaoVirtualizada(db, virt);
  const projectsDir = resolve(opts.projectsDir ?? join(dirname(db), "projetos"));
  const now = opts.now ?? Date.now();
  const { project: seed, arquivos } = loadSeed(ARMES_ID);
  const benches = benchesOf(seed, now);
  const messages = messagesOf(seed, ARMES_ID, now);
  const board = seed.board ?? null;
  const why = board ? boardShapeError(board) : null;
  if (why) throw new Error(`o quadro montado pelo seed é inválido: ${why}`);
  const files = Object.entries(arquivos.content ?? {}).filter(([p]) => safeRel(p));
  const images = Object.keys(arquivos.images ?? {})
    .map((p) => safeRel(p))
    .filter((p): p is string => !!p && existsSync(join(ASSETS_DIR, p)));
  const base = {
    id: ARMES_ID,
    db,
    benches: benches.length,
    messages: messages.length,
    diagrams: benches.reduce((n, b) => n + b.diagrams.length, 0),
    boardItems: boardItems(board),
    files: files.length,
    images: images.length,
  };

  const dados = resolve(opts.dados ?? dirname(db));
  const embutidas = resolve(opts.embutidas ?? join(HERE, "..", "..", "bancadas"));
  const prev = existing(db);
  if (opts.dryRun) {
    const slug = prev?.slug ?? slugify(String(seed.name || "Armes"));
    return { status: prev && !opts.force ? "ja-existe" : "simulado", slug, dir: join(projectsDir, slug), ...base, definicoes: [] };
  }
  if (prev && !opts.force) {
    // projeto já importado: só completa as definições que faltam (as instâncias gravadas ganham "definida")
    const store = new ProjectStore(db);
    try {
      const atuais = store.benches(ARMES_ID);
      const definicoes = garantirDefinicoes(atuais, dados, embutidas);
      atuais.forEach((b, i) => store.saveBench(ARMES_ID, i, b));
      return { status: "ja-existe", slug: prev.slug, dir: join(projectsDir, prev.slug), ...base, definicoes };
    } finally {
      store.close();
    }
  }
  const definicoes = garantirDefinicoes(benches, dados, embutidas);

  const store = new ProjectStore(db);
  try {
    if (prev) store.deleteProject(ARMES_ID);
    // pasta: reaproveita a do projeto importado antes; senão a primeira livre (armes, armes-2, ...)
    const busy = (dir: string) => existsSync(dir) && readdirSync(dir).length > 0;
    let slug = prev?.slug ?? "";
    if (!slug) {
      const root = slugify(String(seed.name || "Armes")) || "armes";
      slug = root;
      for (let i = 2; store.slugTaken(slug) || busy(join(projectsDir, slug)); i++) slug = `${root}-${i}`;
    }
    const dir = join(projectsDir, slug);
    mkdirSync(dir, { recursive: true });
    ensureGitignore(dir);
    for (const [p, text] of files) {
      const rel = safeRel(p)!;
      const to = join(dir, rel);
      if (relative(dir, to).startsWith("..")) continue;
      mkdirSync(dirname(to), { recursive: true });
      writeFileSync(to, String(text));
    }
    for (const rel of images) {
      const to = join(dir, rel);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(join(ASSETS_DIR, rel), to);
    }
    if (!existsSync(join(dir, "README.md"))) writeFileSync(join(dir, "README.md"), `# Armes\n\n${seed.summary ?? ""}\n`);

    const row: ProjectRow = {
      id: ARMES_ID,
      slug,
      name: String(seed.name || "Armes"),
      kind: "web",
      status: "running",
      summary: String(seed.summary ?? "").slice(0, 2000),
      createdAt: now,
      updatedAt: now,
      archived: false,
      permissionMode: "acceptEdits",
      decisions: [],
      filesChars: 0,
      toolsChars: 0,
    };
    store.insertProject(row);
    benches.forEach((b, i) => store.saveBench(ARMES_ID, i, b));
    for (const m of messages) store.saveMessage(ARMES_ID, m);
    if (board) store.saveBoard(ARMES_ID, JSON.stringify(board), now);
    return { status: prev ? "recriado" : "criado", slug, dir, ...base, definicoes };
  } finally {
    store.close();
  }
}

// ---------------------------------------------------------------- linha de comando

function main(argv: string[]) {
  const val = (k: string) => {
    const i = argv.indexOf(k);
    if (i < 0) return undefined;
    const v = argv[i + 1];
    if (!v || v.startsWith("--")) throw new Error(`${k} precisa de um valor`);
    return v;
  };
  if (argv.includes("--help") || argv.includes("-h")) {
    console.log("uso: npm run seed:armes -- [--db <armes.db>] [--projects <pasta>] [--dados <pasta>] [--dry-run] [--force] [--json]");
    return 0;
  }
  const known = new Set(["--db", "--projects", "--dados", "--dry-run", "--force", "--json"]);
  const bad = argv.filter((a, i) => a.startsWith("--") && !known.has(a) && !(i > 0 && ["--db", "--projects", "--dados"].includes(argv[i - 1])));
  if (bad.length) throw new Error(`opção desconhecida: ${bad.join(" ")} (use --help)`);
  const r = importArmes({ db: val("--db") ?? defaultDb(), projectsDir: val("--projects"), dados: val("--dados"), dryRun: argv.includes("--dry-run"), force: argv.includes("--force") });
  if (argv.includes("--json")) {
    console.log(JSON.stringify(r));
    return 0;
  }
  const txt = {
    criado: "Projeto Armes importado.",
    recriado: "Projeto Armes apagado e importado de novo (--force).",
    "ja-existe": "O projeto Armes já existe neste banco: nada foi feito (use --force para recriar).",
    simulado: "Simulação (--dry-run): nada foi gravado.",
  }[r.status];
  console.log(txt);
  console.log(`  banco:    ${r.db}`);
  console.log(`  pasta:    ${r.dir}`);
  console.log(`  id:       ${r.id}`);
  if (r.definicoes.length) console.log(`  bancadas: definições criadas em <dados>/bancadas: ${r.definicoes.join(", ")}`);
  console.log(`  conteúdo: ${r.benches} bancadas, ${r.messages} mensagens, ${r.diagrams} diagramas, ${r.boardItems} itens no quadro, ${r.files} arquivos de texto, ${r.images} imagens`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`[seed:armes] ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
