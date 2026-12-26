import { spawn } from "node:child_process";
import type { DatabaseSync } from "node:sqlite";
import { StringDecoder } from "node:string_decoder";
import { arvore, comAviso, derrubarJa, encerrarArvores, encerrarComandos, gruposDoBash, lerSistema, ouvirGrupo, pausa, semAviso, shellVivo, sinal, soltar, vigiar, WIN, type Comando, type LerSistema, type ProcessoDoSistema } from "../../agent/arvore-processos.js";
import { bashPath } from "../../agent/bash-path.js";
import { DEFAULT_POLICY, decideBash, policyForMode } from "../../agent/permissions.js";
import { ambienteDosFilhos, esconderSegredos } from "../../agent/segredos.js";
import { argumentosInvalidos } from "../../agent/tools.js";
import { redigirSegredos } from "../../projects/observacoes.js";
import { clip, type CtxFerramenta, type FerramentaDaConversa } from "../tipos.js";
import { TOOL_PROCESSO } from "./descricoes.js";

/**
 * Comandos em segundo plano da conversa: o servidor do projeto fica no ar enquanto o agente trabalha, e nada sobra depois.
 * Como cada árvore é achada e encerrada está em src/agent/arvore-processos.ts. O que fica no banco leva a hora de início de cada
 * processo; ler isso no Windows leva de 1 a 10 s, então parar um processo não depende dessa leitura.
 */

export const MAX_PROCESSOS = 4;
export const MAX_SAIDA_GUARDADA = 200_000;
const PRAZO_PARAR_MS = 5_000;
const INTERVALO_SOBRA_MS = 2_000;
/** quanto o `bash` espera antes de responder: o comando que erra na hora já volta com o erro */
const ESPERA_INICIAL_MS = 2_000;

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

interface Aberto extends Comando {
  id: string;
  comando: string;
  codigo?: number;
  parado: boolean;
  /** o shell pode já ter saído: o que ele deixou (`servidor &`) continua sendo deste processo */
  rodando: boolean;
  /** a última árvore lida, que é a que está no banco */
  nos: ProcessoDoSistema[];
  fotos: Promise<unknown>;
  /** só o que ainda não foi lido por `ver` */
  saida: string;
  perdidos: number;
  /** tira da saída as senhas do projeto */
  esconder: (saida: string) => string;
  /** a saída fechou: ninguém mais escreve nela */
  fechou: Promise<void>;
  fim: Promise<void>;
  avisarFim: () => void;
}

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
    const env = ambienteDosFilhos(DEFAULT_POLICY.bash.scrubEnv, o.env);
    const esconder = esconderSegredos(o.cwd);
    const filho = spawn(bashPath(), ["-c", comAviso(comando)], { cwd: o.cwd, env, detached: !WIN, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let avisarFim = () => {};
    const fim = new Promise<void>((ok) => (avisarFim = ok));
    const fechou = new Promise<void>((ok) => filho.once("close", () => ok()));
    const v: Aberto = { id: `p${++this.seq}`, comando, filho, parado: false, rodando: true, nos: [], fotos: Promise.resolve(), saida: "", perdidos: 0, esconder, fechou, fim, avisarFim };
    this.todos.set(v.id, v);
    vigiar(v);
    this.ouvir(v);
    filho.on("error", (e) => {
      // sem pid, o comando nem começou (pasta que não existe, bash ausente)
      if (filho.pid !== undefined) return;
      this.guardar(v, `erro: ${e.message}\n`);
      this.terminar(v);
    });
    filho.on("exit", (codigo) => {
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
    const saida = (v.perdidos ? `[… ${v.perdidos} caracteres mais antigos descartados …]\n` : "") + v.esconder(semAviso(v.saida));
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
    if (WIN && !(await encerrarComandos(vivos))) return;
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
    const receber = ouvirGrupo(
      (grupo) => {
        v.grupo = grupo;
        void this.fotografar(v);
      },
      (t) => this.guardar(v, t),
    );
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
    soltar(v);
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
