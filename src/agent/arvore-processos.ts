import { execFile, spawnSync, type ChildProcess } from "node:child_process";
import { bashPath } from "./bash-path.js";

/**
 * Achar e encerrar tudo o que um comando do bash abriu, dos agentes (tools.ts) e dos processos em segundo plano do chat.
 *
 * `taskkill /T` no shell não basta no Windows. Ele segue o pai de cada processo, e o Git Bash quebra essa corrente: quando um
 * programa dele executa outro (o `npm`, que é um script; qualquer `x &`), o do meio morre e o neto fica com um pai que não
 * existe mais. Parar `npm run dev` deixava o servidor vivo. O que não se perde é o grupo de processos do Git Bash, que o `ps`
 * dele mostra. Por isso o grupo inteiro é encerrado, cada um com os filhos dele (o `taskkill /T` confere a hora de início do
 * pai: medido com pid reaproveitado).
 *
 * Fica de fora o programa que se desliga de propósito (o pai nativo morre antes, ou `setsid`): ninguém mais o liga a nós.
 */

export const WIN = process.platform === "win32";
export const pausa = (ms: number) => new Promise<void>((ok) => void setTimeout(ok, ms).unref());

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
export type LerSistema = () => Promise<ProcessoDoSistema[]>;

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
export const gruposDoBash = () => rodar(bashPath(), ["-c", "ps"]).then(lerGrupos, () => []);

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
export async function encerrarArvores(ler: LerSistema, raizes: () => Raiz[], grupos: number[]): Promise<{ limpo: boolean; encerrados: number }> {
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

export function sinal(pid: number, s: "SIGKILL" | 0): boolean {
  try {
    process.kill(pid, s);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

// ---------------------------------------------------------------- comandos do bash

/** Um shell que abrimos. O que ele deixou rodando continua sendo dele, mesmo depois que sai. */
export interface Comando {
  filho: ChildProcess;
  /** grupo de processos; ausente até o bash avisar (`ouvirGrupo`) */
  grupo?: number;
}

/** Enquanto o Node não avisou a saída do shell, o pid dele não foi reaproveitado. */
export const shellVivo = ({ filho }: Comando): Raiz[] => (filho.pid === undefined || filho.exitCode !== null || filho.signalCode !== null ? [] : [{ pid: filho.pid }]);

/** Windows: argumentos do `taskkill` para os shells ainda vivos e todos os membros dos grupos deles; vazio = não resta ninguém. */
function alvos(quais: Comando[], doBash: ReturnType<typeof lerGrupos>): string[] {
  const grupos = new Set(quais.map((v) => v.grupo));
  const pids = [...quais.flatMap(shellVivo), ...doBash.filter((g) => grupos.has(g.grupo))].flatMap((x) => ["/PID", String(x.pid)]);
  return pids.length ? ["/T", "/F", ...pids] : [];
}

/** Windows: encerra os comandos com tudo o que abriram. `true` = conferido, não resta ninguém. */
export async function encerrarComandos(quais: Comando[]): Promise<boolean> {
  for (let volta = 0; volta < 5; volta++) {
    const args = alvos(quais, await gruposDoBash());
    if (!args.length) return true;
    await rodar("taskkill", args).catch(() => {});
    for (const t0 = Date.now(); quais.some((c) => shellVivo(c).length) && Date.now() - t0 < 500; ) await pausa(20);
  }
  return false;
}

/** Síncrono: o núcleo está saindo e nada mais espera. */
export function derrubarJa(quais: Comando[]): void {
  if (!quais.length) return;
  if (!WIN) {
    for (const v of quais) if (v.grupo !== undefined) sinal(-v.grupo, "SIGKILL");
    return;
  }
  const args = alvos(quais, lerGrupos(spawnSync(bashPath(), ["-c", "ps"], { encoding: "utf8", windowsHide: true, timeout: 3_000 }).stdout ?? ""));
  if (args.length) spawnSync("taskkill", args, { windowsHide: true, timeout: 5_000 });
}

/** O que ainda precisa morrer se o núcleo sair agora. */
const vigiados = new Set<Comando>();
let ganchoLigado = false;
export function vigiar(c: Comando): void {
  if (!ganchoLigado) {
    ganchoLigado = true;
    process.on("exit", () => derrubarJa([...vigiados]));
  }
  vigiados.add(c);
}
export const soltar = (c: Comando): void => void vigiados.delete(c);

/**
 * No Windows só o próprio bash sabe o grupo dele: conta na primeira linha da saída, antes de rodar qualquer coisa. Vai na mesma
 * linha do comando para as mensagens de erro continuarem com o número de linha certo.
 */
const AVISO = `printf 'armes-grupo %s\\n' "$$"; `;
export const comAviso = (comando: string): string => (WIN ? AVISO + comando : comando);
/** O bash mostra a linha com erro de sintaxe inteira, com o nosso aviso dentro. */
export const semAviso = (saida: string): string => (WIN ? saida.replaceAll(AVISO, "") : saida);

/** Filtro da saída padrão: entrega o grupo a `aoSaber` e todo o resto a `repassar`. */
export function ouvirGrupo(aoSaber: (grupo: number) => void, repassar: (texto: string) => void): (texto: string) => void {
  if (!WIN) return repassar;
  let inicio: string | undefined = "";
  return (texto) => {
    if (inicio === undefined) return repassar(texto);
    inicio += texto;
    const m = /^armes-grupo (\d+)\n/.exec(inicio);
    // pedaço do aviso: o resto dele ainda vem
    if (!m && ("armes-grupo ".startsWith(inicio) || /^armes-grupo \d*$/.test(inicio))) return;
    const resto = m ? inicio.slice(m[0].length) : inicio;
    inicio = undefined;
    if (m) aoSaber(Number(m[1]));
    if (resto) repassar(resto);
  };
}
