import { execFile, spawn, spawnSync, type ChildProcess } from "node:child_process";
import type { DatabaseSync } from "node:sqlite";
import { StringDecoder } from "node:string_decoder";
import { bashPath } from "../../agent/bash-path.js";
import { DEFAULT_POLICY, decideBash, policyForMode } from "../../agent/permissions.js";
import { argumentosInvalidos } from "../../agent/tools.js";
import { redigirSegredos } from "../../projects/observacoes.js";
import { clip, type CtxFerramenta, type FerramentaDaConversa } from "../tipos.js";
import { TOOL_PROCESSO } from "./descricoes.js";

/**
 * Comandos em segundo plano da conversa: o servidor do projeto fica no ar enquanto o agente trabalha, e nada sobra depois.
 *
 * `taskkill /T` sozinho não basta no Windows. Ele segue o pai de cada processo, e o Git Bash quebra essa corrente: quando um
 * programa dele executa outro (o `npm`, que é um script; qualquer `x &`), o do meio morre e o neto fica com um pai que não
 * existe mais. `npm run dev` deixava o servidor vivo. O que não se perde é o grupo de processos do Git Bash, que o `ps` dele
 * mostra. Por isso encerramos o grupo inteiro, cada um com os filhos dele (o `taskkill /T` confere a hora de início do pai: medido
 * com pid reaproveitado). Para o que fica no banco, a árvore é montada com as duas informações e a hora de início de cada um; ler
 * isso passa pelo PowerShell e leva de 1 a 10 s, então parar um processo não depende dessa leitura.
 *
 * Fica de fora o programa que se desliga de propósito (o pai nativo morre antes, ou `setsid`): ninguém mais o liga a nós.
 */

const WIN = process.platform === "win32";
export const MAX_PROCESSOS = 4;
export const MAX_SAIDA_GUARDADA = 200_000;
const PRAZO_PARAR_MS = 5_000;
const INTERVALO_SOBRA_MS = 2_000;
/** quanto o `bash` espera antes de responder: o comando que erra na hora já volta com o erro */
const ESPERA_INICIAL_MS = 2_000;

const pausa = (ms: number) => new Promise<void>((ok) => void setTimeout(ok, ms).unref());

// ---------------------------------------------------------------- o que o sistema mostra

export interface ProcessoDoSistema {
  pid: number;
  pai: number;
  /** microssegundos desde 1970, pelo relógio do sistema */
  inicio: number;
  /** grupo de processos: o do Git Bash no Windows, o do sistema fora dele */
  grupo?: number;
}
type Raiz = Pick<ProcessoDoSistema, "pid"> & { inicio?: number };
type LerSistema = () => Promise<ProcessoDoSistema[]>;

const rodar = (arquivo: string, args: string[], prazoMs = 10_000) =>
  new Promise<string>((ok, falha) => {
    execFile(arquivo, args, { windowsHide: true, maxBuffer: 16_000_000, timeout: prazoMs, env: { ...process.env, LC_ALL: "C" } }, (e, saida) => (e ? falha(e) : ok(saida)));
  });

/** `ps` do Git Bash: pid do Windows de cada processo e o grupo dele. Outro bash (o do WSL) não casa com o formato e dá vazio. */
function lerGrupos(saida: string): { pid: number; grupo: number }[] {
  return saida.split("\n").flatMap((l) => {
    const m = /^\s*[A-Z]?\s*\d+\s+\d+\s+(\d+)\s+(\d+)\s/.exec(l);
    return m ? [{ grupo: Number(m[1]), pid: Number(m[2]) }] : [];
  });
}
const gruposDoBash = () => rodar(bashPath(), ["-c", "ps"]).then(lerGrupos, () => []);

const EPOCA_WINDOWS = 621_355_968_000_000_000n;
const TABELA_WINDOWS =
  "Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate | ForEach-Object { if ($_.CreationDate) { \"$($_.ProcessId) $($_.ParentProcessId) $($_.CreationDate.ToUniversalTime().Ticks)\" } }; exit 0";

/** Todos os processos da máquina. Lança quando o sistema não entrega a lista (PowerShell bloqueado, por exemplo). */
export async function lerSistema(): Promise<ProcessoDoSistema[]> {
  let nos: ProcessoDoSistema[];
  if (WIN) {
    const [tabela, grupos] = await Promise.all([rodar("powershell", ["-NoProfile", "-NonInteractive", "-Command", TABELA_WINDOWS], 30_000), gruposDoBash()]);
    const grupoDe = new Map(grupos.map((g) => [g.pid, g.grupo]));
    nos = tabela.split(/\r?\n/).flatMap((l) => {
      const m = /^(\d+) (\d+) (\d+)$/.exec(l);
      if (!m) return [];
      const grupo = grupoDe.get(Number(m[1]));
      return [{ pid: Number(m[1]), pai: Number(m[2]), inicio: Number((BigInt(m[3]) - EPOCA_WINDOWS) / 10n), ...(grupo !== undefined ? { grupo } : {}) }];
    });
  } else {
    nos = (await rodar("ps", ["-A", "-o", "pid=,ppid=,pgid=,stat=,lstart="])).split("\n").flatMap((l) => {
      const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(l);
      // zumbi já morreu; só espera o pai recolher
      return m && !m[4].startsWith("Z") ? [{ pid: Number(m[1]), pai: Number(m[2]), grupo: Number(m[3]), inicio: Date.parse(m[5]) * 1000 }] : [];
    });
  }
  if (!nos.length) throw new Error("o sistema não listou os processos");
  return nos;
}

/** Fora do Windows o `ps` recalcula a hora a cada leitura, em segundos inteiros. */
const FOLGA_HORA = WIN ? 0 : 1_000_000;
const mesmaHora = (a: number, b: number) => Math.abs(a - b) <= FOLGA_HORA;

/**
 * As raízes que ainda são as mesmas (pid e hora), os descendentes delas e quem está nos grupos delas. `mortos`: encerrados
 * agora há pouco, que ainda valem como pai (um filho pode ter nascido entre a leitura e o encerramento).
 */
export function arvore(nos: ProcessoDoSistema[], raizes: Raiz[], gruposNossos: number[], mortos: Raiz[] = []): ProcessoDoSistema[] {
  const porPid = new Map(nos.map((n) => [n.pid, n]));
  const dentro = new Set<ProcessoDoSistema>();
  const pais = new Map<number, number>();
  const grupos = new Set(gruposNossos);
  const entra = (n: ProcessoDoSistema) => {
    dentro.add(n);
    pais.set(n.pid, n.inicio);
    if (n.grupo !== undefined) grupos.add(n.grupo);
  };
  for (const m of mortos) if (!porPid.has(m.pid) && m.inicio !== undefined) pais.set(m.pid, m.inicio);
  for (const r of [...raizes, ...mortos]) {
    const n = porPid.get(r.pid);
    if (n && n.pid !== process.pid && (r.inicio === undefined || mesmaHora(n.inicio, r.inicio))) entra(n);
  }
  for (let antes = -1; antes !== dentro.size; ) {
    antes = dentro.size;
    for (const n of nos) {
      if (dentro.has(n) || n.pid === process.pid) continue;
      const pai = pais.get(n.pai);
      // filho mais velho que o pai é de outro processo, que tinha este pid antes
      if ((pai !== undefined && n.inicio + FOLGA_HORA >= pai) || (n.grupo !== undefined && grupos.has(n.grupo))) entra(n);
    }
  }
  // o pai primeiro: quem vigia os filhos não tem tempo de subir outro no lugar
  return [...dentro].sort((a, b) => a.inicio - b.inicio);
}

/** Encerra e relê o sistema até não sobrar ninguém. `raizes` é função porque a resposta muda enquanto a leitura anda. */
async function encerrarArvores(ler: LerSistema, raizes: () => Raiz[], grupos: number[]): Promise<{ limpo: boolean; encerrados: number }> {
  const mortos = new Map<string, Raiz>();
  for (let volta = 0; volta < 5; volta++) {
    const vivos = arvore(await ler(), raizes(), grupos, [...mortos.values()]);
    if (!vivos.length) return { limpo: true, encerrados: mortos.size };
    if (WIN) await rodar("taskkill", ["/F", ...vivos.flatMap((n) => ["/PID", String(n.pid)])]).catch(() => {});
    else for (const n of vivos) sinal(n.pid, "SIGKILL");
    for (const n of vivos) mortos.set(`${n.pid} ${n.inicio}`, n);
  }
  return { limpo: false, encerrados: mortos.size };
}

function sinal(pid: number, s: "SIGKILL" | 0): boolean {
  try {
    process.kill(pid, s);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

// ---------------------------------------------------------------- tabela

interface Banco {
  gravar(antes: ProcessoDoSistema[], agora: ProcessoDoSistema[], comando: string): void;
}

function criarTabela(db: DatabaseSync): void {
  db.exec("CREATE TABLE IF NOT EXISTS conversa_processos (pid INTEGER, inicio TEXT, projeto TEXT, comando TEXT, PRIMARY KEY (pid, inicio))");
}

function banco(db: DatabaseSync, projeto: string): Banco {
  criarTabela(db);
  return {
    gravar(antes, agora, comando) {
      try {
        const tira = db.prepare("DELETE FROM conversa_processos WHERE pid = ? AND inicio = ?");
        for (const n of antes) tira.run(n.pid, String(n.inicio));
        const poe = db.prepare("INSERT OR REPLACE INTO conversa_processos (pid, inicio, projeto, comando) VALUES (?,?,?,?)");
        for (const n of agora) poe.run(n.pid, String(n.inicio), projeto, clip(redigirSegredos(comando), 500));
      } catch {
        /* o banco fecha antes do último processo sair: a linha velha não casa com ninguém na próxima abertura */
      }
    },
  };
}

/**
 * Uma vez, na abertura do app: encerra o que a execução anterior deixou vivo porque caiu. Só quem tem o mesmo pid e a mesma
 * hora de início, com a árvore dele. Devolve quantos encerrou. Sem a lista do sistema, não toca em ninguém e tenta na próxima.
 */
export async function encerrarOrfaos(db: DatabaseSync, o: { ler?: LerSistema } = {}): Promise<number> {
  criarTabela(db);
  const linhas = db.prepare("SELECT pid, inicio FROM conversa_processos").all() as { pid: number; inicio: string }[];
  if (!linhas.length) return 0;
  const raizes = linhas.map((l) => ({ pid: l.pid, inicio: Number(l.inicio) }));
  try {
    const { limpo, encerrados } = await encerrarArvores(o.ler ?? lerSistema, () => raizes, []);
    const tira = db.prepare("DELETE FROM conversa_processos WHERE pid = ? AND inicio = ?");
    if (limpo) for (const l of linhas) tira.run(l.pid, l.inicio);
    return encerrados;
  } catch {
    return 0;
  }
}

// ---------------------------------------------------------------- processos de uma conversa

interface Aberto {
  id: string;
  comando: string;
  filho: ChildProcess;
  /** o shell já saiu; o que ele deixou rodando (`servidor &`) continua sendo deste processo */
  saiu: boolean;
  shellSaiu: Promise<void>;
  codigo?: number;
  parado: boolean;
  rodando: boolean;
  grupo?: number;
  /** a última árvore lida, que é a que está no banco */
  nos: ProcessoDoSistema[];
  fotos: Promise<unknown>;
  /** só o que ainda não foi lido por `ver` */
  saida: string;
  perdidos: number;
  /** a saída fechou: ninguém mais escreve nela */
  fechou: Promise<void>;
  fim: Promise<void>;
  avisarFim: () => void;
}

/** De todas as conversas, para o encerramento de última hora. */
const abertos = new Set<Aberto>();
let ganchoLigado = false;

/** Enquanto o Node não avisou a saída do shell, o pid dele não foi reaproveitado. */
const shellVivo = (v: Aberto): Raiz[] => (v.saiu || v.filho.pid === undefined ? [] : [{ pid: v.filho.pid }]);

/** Windows: argumentos do `taskkill` para os shells ainda vivos e todos os membros dos grupos deles; vazio = não resta ninguém. */
function alvos(quais: Aberto[], doBash: ReturnType<typeof lerGrupos>): string[] {
  const grupos = new Set(quais.map((v) => v.grupo));
  const pids = [...quais.flatMap(shellVivo), ...doBash.filter((g) => grupos.has(g.grupo))].flatMap((x) => ["/PID", String(x.pid)]);
  return pids.length ? ["/T", "/F", ...pids] : [];
}

/** Síncrono: o núcleo está saindo (`process.on("exit")`) e nada mais espera. */
function derrubarJa(quais: Aberto[]): void {
  if (!quais.length) return;
  if (!WIN) {
    for (const v of quais) if (v.grupo !== undefined) sinal(-v.grupo, "SIGKILL");
    return;
  }
  const args = alvos(quais, lerGrupos(spawnSync(bashPath(), ["-c", "ps"], { encoding: "utf8", windowsHide: true, timeout: 3_000 }).stdout ?? ""));
  if (args.length) spawnSync("taskkill", args, { windowsHide: true, timeout: 5_000 });
}

/** O bash conta o próprio grupo na primeira linha. Em linha separada, erro de sintaxe no comando não impede o aviso. */
const AVISO_GRUPO = `printf 'armes-grupo %s\\n' "$$"\n`;

export class Processos {
  private todos = new Map<string, Aberto>();
  private seq = 0;
  private banco?: Banco;
  private ler: LerSistema;

  constructor(private o: { projeto: string; db?: DatabaseSync; prazoMs?: number; esperaMs?: number; ler?: LerSistema }) {
    if (o.db) this.banco = banco(o.db, o.projeto);
    this.ler = o.ler ?? lerSistema;
  }

  /** `env` ausente = o do núcleo. As chaves saem dele de qualquer jeito. */
  iniciar(comando: string, o: { cwd: string; env?: NodeJS.ProcessEnv }): { id: string } {
    const vivos = this.listar();
    if (vivos.length >= MAX_PROCESSOS)
      throw new Error(`já há ${MAX_PROCESSOS} processos em segundo plano (${vivos.map((v) => `${v.id}: ${clip(v.comando, 60)}`).join("; ")}). Pare um deles antes`);
    // no Windows o nome da variável não diferencia maiúsculas
    const tirar = new Set(DEFAULT_POLICY.bash.scrubEnv);
    const env = Object.fromEntries(Object.entries(o.env ?? process.env).filter(([k]) => !tirar.has(k.toUpperCase())));
    if (!ganchoLigado) {
      ganchoLigado = true;
      process.on("exit", () => derrubarJa([...abertos]));
    }
    const filho = spawn(bashPath(), ["-c", WIN ? AVISO_GRUPO + comando : comando], { cwd: o.cwd, env, detached: !WIN, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let avisarFim = () => {};
    const fim = new Promise<void>((ok) => (avisarFim = ok));
    const fechou = new Promise<void>((ok) => filho.once("close", () => ok()));
    const shellSaiu = new Promise<void>((ok) => filho.once("exit", () => ok()));
    const v: Aberto = { id: `p${++this.seq}`, comando, filho, saiu: false, shellSaiu, parado: false, rodando: true, nos: [], fotos: Promise.resolve(), saida: "", perdidos: 0, fechou, fim, avisarFim };
    this.todos.set(v.id, v);
    abertos.add(v);
    this.ouvir(v);
    filho.on("error", (e) => {
      // sem pid, o comando nem começou (pasta que não existe, bash ausente)
      if (filho.pid !== undefined) return;
      this.guardar(v, `erro: ${e.message}\n`);
      this.terminar(v);
    });
    filho.on("exit", (codigo) => {
      v.saiu = true;
      if (codigo !== null) v.codigo = codigo;
      void this.acompanharSobra(v);
    });
    if (!WIN && filho.pid !== undefined) {
      v.grupo = filho.pid;
      void this.fotografar(v);
    }
    return { id: v.id };
  }

  /** `saida` é só o que apareceu desde a última vez. */
  ver(id: string): { saida: string; rodando: boolean; codigo?: number } {
    const v = this.achar(id);
    const saida = (v.perdidos ? `[… ${v.perdidos} caracteres mais antigos descartados …]\n` : "") + v.saida;
    v.saida = "";
    v.perdidos = 0;
    return { saida, rodando: v.rodando, ...(!v.rodando && !v.parado && v.codigo !== undefined ? { codigo: v.codigo } : {}) };
  }

  /** Volta quando o processo termina, ou depois de `ms`. */
  async aguardar(id: string, ms = this.o.esperaMs ?? ESPERA_INICIAL_MS): Promise<void> {
    await Promise.race([this.achar(id).fim, pausa(ms)]);
  }

  async parar(id: string): Promise<void> {
    await this.encerrar([this.achar(id)]);
  }

  /** Os que estão rodando. */
  listar(): { id: string; comando: string }[] {
    return [...this.todos.values()].flatMap((v) => (v.rodando ? [{ id: v.id, comando: v.comando }] : []));
  }

  /** Só volta quando todos saíram, ou depois do prazo. */
  async pararTodos(): Promise<void> {
    await this.encerrar([...this.todos.values()]);
  }

  private achar(id: string): Aberto {
    const v = this.todos.get(id);
    if (v) return v;
    const vivos = this.listar().map((x) => x.id);
    throw new Error(`não há processo "${id}" (${vivos.length ? `rodando: ${vivos.join(", ")}` : "nenhum está rodando"}). Fechar o app encerra todos: se era de antes, inicie de novo`);
  }

  private async encerrar(quais: Aberto[]): Promise<void> {
    const vivos = quais.filter((v) => v.rodando);
    if (!vivos.length) return;
    for (const v of vivos) v.parado = true;
    await Promise.race([this.derrubar(vivos), pausa(this.o.prazoMs ?? PRAZO_PARAR_MS)]);
  }

  private async derrubar(vivos: Aberto[]): Promise<void> {
    if (WIN) {
      let resta = true;
      for (let volta = 0; resta && volta < 5; volta++) {
        const args = alvos(vivos, await gruposDoBash());
        resta = args.length > 0;
        if (!resta) break;
        await rodar("taskkill", args).catch(() => {});
        await Promise.race([Promise.all(vivos.map((v) => v.shellSaiu)), pausa(500)]);
      }
      if (resta) return;
    }
    // quem estava na última foto e ainda responde: a leitura diz se é ele mesmo ou outro com o mesmo pid
    if (!WIN || vivos.some((v) => v.nos.some((n) => sinal(n.pid, 0))))
      try {
        const raizes = () => vivos.flatMap((v) => [...v.nos, ...shellVivo(v)]);
        if (!(await encerrarArvores(this.ler, raizes, WIN ? [] : vivos.flatMap((v) => v.grupo ?? []))).limpo) return;
      } catch {
        if (!WIN) derrubarJa(vivos);
      }
    await Promise.all(
      vivos.map(async (v) => {
        await Promise.race([v.fechou, pausa(500)]);
        this.terminar(v);
      }),
    );
  }

  private ouvir(v: Aberto): void {
    let cabecalho: string | undefined = WIN ? "" : undefined;
    const receber = (texto: string) => {
      if (cabecalho === undefined) return this.guardar(v, texto);
      cabecalho += texto;
      const i = cabecalho.indexOf("\n");
      if (i < 0) return;
      const m = /^armes-grupo (\d+)$/.exec(cabecalho.slice(0, i));
      const resto = m ? cabecalho.slice(i + 1) : cabecalho;
      cabecalho = undefined;
      this.guardar(v, resto);
      if (!m) return;
      v.grupo = Number(m[1]);
      void this.fotografar(v);
    };
    for (const [canal, para] of [[v.filho.stdout, receber], [v.filho.stderr, (t: string) => this.guardar(v, t)]] as const) {
      // letra com acento pode chegar partida em dois pedaços
      const letras = new StringDecoder("utf8");
      canal?.on("data", (b: Buffer) => para(letras.write(b)));
      canal?.on("error", () => {});
    }
  }

  private guardar(v: Aberto, texto: string): void {
    v.saida += texto;
    const sobra = v.saida.length - MAX_SAIDA_GUARDADA;
    if (sobra <= 0) return;
    v.saida = v.saida.slice(sobra);
    v.perdidos += sobra;
  }

  /** Lê a árvore do processo e troca as linhas dele no banco. `undefined` = o sistema não entregou a lista. */
  private fotografar(v: Aberto): Promise<ProcessoDoSistema[] | undefined> {
    const foto = v.fotos.then(async () => {
      if (!v.rodando) return undefined;
      const todos = await this.ler().catch(() => undefined);
      if (!todos || !v.rodando) return undefined;
      const nos = arvore(todos, [...v.nos, ...shellVivo(v)], v.grupo === undefined ? [] : [v.grupo]);
      this.banco?.gravar(v.nos, nos, v.comando);
      return (v.nos = nos);
    });
    v.fotos = foto;
    return foto;
  }

  /** O shell saiu. Se deixou alguém rodando, o processo só termina quando esse alguém terminar. */
  private async acompanharSobra(v: Aberto): Promise<void> {
    for (let primeira = true; v.rodando; primeira = false) {
      const conhecido = v.nos.some((n) => sinal(n.pid, 0));
      if (!conhecido && !(await this.restaNoGrupo(v))) break;
      if ((primeira || !conhecido) && (await this.fotografar(v))?.length === 0) break;
      await pausa(INTERVALO_SOBRA_MS);
    }
    await Promise.race([v.fechou, pausa(500)]);
    this.terminar(v);
  }

  private async restaNoGrupo(v: Aberto): Promise<boolean> {
    if (v.grupo === undefined) return false;
    return WIN ? (await gruposDoBash()).some((g) => g.grupo === v.grupo) : sinal(-v.grupo, 0);
  }

  private terminar(v: Aberto): void {
    if (!v.rodando) return;
    v.rodando = false;
    // quem herdou a saída e se desligou de nós não segura o núcleo aberto
    v.filho.stdout?.destroy();
    v.filho.stderr?.destroy();
    abertos.delete(v);
    this.banco?.gravar(v.nos, [], v.comando);
    v.nos = [];
    v.avisarFim();
  }
}

// ---------------------------------------------------------------- ferramentas

/** O ramo `segundo_plano` do `bash`: mesma permissão do comando comum, e volta com o id em vez de esperar o fim. */
export async function rodarEmSegundoPlano(p: Processos, args: Record<string, unknown>, ctx: CtxFerramenta): Promise<string> {
  const ruim = argumentosInvalidos("bash", args);
  if (ruim) return ruim;
  const comando = String(args.command);
  const politica = policyForMode(ctx.modo);
  // no chat, rede e instalação perguntam em vez de negar (seção 5.10 do plano)
  const bash = { ...politica.bash, rede: "perguntar" as const };
  try {
    const a = await ctx.ws.autorizar("bash", args, decideBash(comando, ctx.dir, { ...politica, bash }), ctx.signal);
    if (!a.ok) return a.erro ?? "erro: requer aprovação";
    if (ctx.signal?.aborted) return "erro: interrompido";
    const { id } = p.iniciar(comando, { cwd: ctx.dir });
    await p.aguardar(id);
    const { saida, rodando, codigo } = p.ver(id);
    if (!rodando) return `${saida}\n[exit ${codigo ?? null}]`;
    return `processo ${id} em segundo plano: use \`processo\` com este id para ver a saída nova ou parar\n${saida || "(nada na saída ainda)"}`;
  } catch (e) {
    return `erro: ${(e as Error).message}`;
  }
}

export function ferramentaProcesso(p: Processos): FerramentaDaConversa {
  return {
    tool: TOOL_PROCESSO,
    run: async (args) => {
      const id = String(args.id ?? "").trim();
      try {
        if (args.acao !== "ver" && args.acao !== "parar") return 'erro: `acao` é "ver" ou "parar"';
        if (args.acao === "parar") await p.parar(id);
        const { saida, rodando, codigo } = p.ver(id);
        if (args.acao === "parar" && rodando) return `erro: ${id} ainda não saiu; confira com \`acao: ver\` daqui a pouco`;
        const estado = rodando ? "rodando" : codigo === undefined ? "encerrado" : `terminou com código ${codigo}`;
        return `${id} ${estado}\n${saida || "(nada novo na saída)"}`;
      } catch (e) {
        return `erro: ${(e as Error).message}`;
      }
    },
  };
}
