/**
 * Abertura segura do arquivo SQLite do núcleo (armes.db em modo WAL).
 *
 * Dois perigos reais, vistos no app de desktop:
 *
 * 1. Visão virtualizada do %APPDATA%. Um processo aberto de dentro de um app empacotado (MSIX, ex.: o app do Claude, quando
 *    uma sessão roda `node scripts/launch.mjs`, `npm run seed:armes` ou um script de diagnóstico) enxerga %APPDATA% e
 *    %LOCALAPPDATA% mesclados com a cópia privada do pacote (`%LOCALAPPDATA%\Packages\<pacote>\LocalCache\Roaming\...`). O
 *    que ele grava ali vai para a cópia privada; o resto continua vindo do disco real. Com um armes.db antigo na cópia
 *    privada e o -wal real do app ao lado, o SQLite aplica o WAL do banco real sobre o arquivo errado: "malformed database
 *    schema ... orphan index". Se esse processo checkpoint-ar ou mover o banco, estraga o que o app de verdade usa.
 *    `visaoVirtualizada` reconhece isso e o núcleo se recusa a abrir o banco.
 *
 * 2. Banco ilegível na subida. Antes, a conferência abria o banco para escrita: ao fechar, o SQLite fazia checkpoint do
 *    WAL (levando a corrupção para o arquivo principal) e depois tudo ia para `.corrompido-<ts>` com um banco vazio no lugar.
 *    Agora a conferência é só leitura; se falhar, os arquivos originais (com -wal e -shm) vão intactos para
 *    `.corrompido-<ts>` e a subida tenta recuperar: o arquivo principal mais as transações do WAL até a última que deixa o
 *    banco íntegro. Só sem nada aproveitável nasce um banco vazio.
 */
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, isAbsolute } from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export interface VisaoVirtualizada {
  /** pasta do pacote que redireciona as gravações (ex.: ...\Packages\Claude_xxx) */
  pacote: string;
  /** como foi reconhecido: a cópia privada do banco é o próprio arquivo que este processo abre, ou um arquivo de sonda gravado ao lado foi parar na cópia privada */
  por: "copia-privada" | "sonda";
  /** cópia privada do banco que este processo enxerga no lugar do real (quando existe) */
  copia?: string;
}

const dentro = (pai: string, filho: string) => {
  const r = relative(pai, filho);
  return !!r && !r.startsWith("..") && !isAbsolute(r);
};

/**
 * Windows: este processo vê `dbPath` pela virtualização de um app empacotado? Devolve o pacote (e a cópia privada) ou
 * undefined. Fora do Windows, ou com o banco fora de %APPDATA%/%LOCALAPPDATA%, devolve undefined sem tocar no disco.
 */
export function visaoVirtualizada(dbPath: string, env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): VisaoVirtualizada | undefined {
  if (platform !== "win32" || dbPath === ":memory:" || !env.LOCALAPPDATA) return undefined;
  const alvo = resolve(dbPath);
  const raizes: [string | undefined, string][] = [[env.APPDATA, "Roaming"], [env.LOCALAPPDATA, "Local"]];
  const raiz = raizes.find(([r]) => r && dentro(resolve(r).toLowerCase(), alvo.toLowerCase()));
  if (!raiz) return undefined;
  const rel = relative(resolve(raiz[0]!).toLowerCase(), alvo.toLowerCase());
  const relReal = alvo.slice(alvo.length - rel.length); // mesmo trecho, com as maiúsculas originais
  const pacotesDir = join(env.LOCALAPPDATA, "Packages");
  let pacotes: string[];
  try {
    pacotes = readdirSync(pacotesDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => join(pacotesDir, d.name));
  } catch {
    return undefined;
  }
  const noPacote = (p: string, r: string) => join(p, "LocalCache", raiz[1], r);

  // 1) a cópia privada do banco é o mesmo arquivo que este processo abre (mesmo volume e mesmo índice de arquivo)
  if (existsSync(alvo)) {
    try {
      const a = statSync(alvo, { bigint: true });
      if (a.ino !== 0n) {
        for (const p of pacotes) {
          const c = noPacote(p, relReal);
          if (!existsSync(c)) continue;
          const b = statSync(c, { bigint: true });
          if (b.ino === a.ino && b.dev === a.dev) return { pacote: p, por: "copia-privada", copia: c };
        }
      }
    } catch {
      /* sem stat: segue para a sonda */
    }
  }

  // 2) sonda: um arquivo novo gravado ao lado do banco aparece numa cópia privada?
  const dir = dirname(alvo);
  if (!existsSync(dir)) return undefined;
  const nome = `.armes-sonda-${process.pid}-${randomBytes(4).toString("hex")}`;
  const sonda = join(dir, nome);
  try {
    writeFileSync(sonda, "");
  } catch {
    return undefined;
  }
  try {
    const relDir = dirname(relReal);
    for (const p of pacotes) if (existsSync(noPacote(p, join(relDir, nome)))) return { pacote: p, por: "sonda" };
    return undefined;
  } finally {
    try {
      unlinkSync(sonda);
    } catch {
      /* some sozinho com a pasta */
    }
  }
}

/** Mensagem de recusa para a visão virtualizada. */
export function erroVisaoVirtualizada(dbPath: string, v: VisaoVirtualizada): Error {
  return new Error(
    `este processo vê ${dbPath} pela virtualização do pacote ${basename(v.pacote)} (app empacotado do Windows): ` +
      `as gravações iriam para uma cópia privada e o -wal do banco real seria aplicado no arquivo errado, corrompendo os dois. ` +
      `Abra o Armes fora desse app (menu Iniciar, Explorer ou um terminal comum) ou use ARMES_DB em outra pasta.` +
      (v.copia ? ` Cópia privada antiga: ${v.copia} (pode ser apagada com o Armes fechado).` : ""),
  );
}

/** quick_check em conexão só de leitura (fechar não faz checkpoint do WAL). "ok" ou o motivo. */
export function conferirBanco(path: string, completo = false): string {
  try {
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      const r = db.prepare(completo ? "PRAGMA integrity_check" : "PRAGMA quick_check").get() as Record<string, unknown> | undefined;
      return r ? String(Object.values(r)[0]) : "ok";
    } finally {
      db.close();
    }
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

interface QuadroWal {
  pagina: number;
  /** tamanho do banco em páginas, só no quadro que fecha uma transação (commit); 0 nos outros */
  commit: number;
  dados: Buffer;
}

/** Quadros válidos de um WAL (sal e checksum conferidos, para no primeiro inválido) e o tamanho da página. */
export function lerWal(wal: Buffer): { pageSize: number; quadros: QuadroWal[] } | undefined {
  if (wal.length < 32) return undefined;
  const magic = wal.readUInt32BE(0);
  if (magic !== 0x377f0682 && magic !== 0x377f0683) return undefined;
  const be = magic === 0x377f0683;
  const pageSize = wal.readUInt32BE(8);
  if (pageSize < 512 || pageSize > 65536 || (pageSize & (pageSize - 1)) !== 0) return undefined;
  const sal1 = wal.readUInt32BE(16), sal2 = wal.readUInt32BE(20);
  const soma = (buf: Buffer, s: [number, number]): [number, number] => {
    let [s0, s1] = s;
    for (let i = 0; i < buf.length; i += 8) {
      s0 = (s0 + (be ? buf.readUInt32BE(i) : buf.readUInt32LE(i)) + s1) >>> 0;
      s1 = (s1 + (be ? buf.readUInt32BE(i + 4) : buf.readUInt32LE(i + 4)) + s0) >>> 0;
    }
    return [s0, s1];
  };
  let s = soma(wal.subarray(0, 24), [0, 0]);
  if (s[0] !== wal.readUInt32BE(24) || s[1] !== wal.readUInt32BE(28)) return undefined;
  const quadros: QuadroWal[] = [];
  const tam = 24 + pageSize;
  for (let off = 32; off + tam <= wal.length; off += tam) {
    if (wal.readUInt32BE(off + 8) !== sal1 || wal.readUInt32BE(off + 12) !== sal2) break;
    s = soma(wal.subarray(off, off + 8), s);
    s = soma(wal.subarray(off + 24, off + tam), s);
    if (s[0] !== wal.readUInt32BE(off + 16) || s[1] !== wal.readUInt32BE(off + 20)) break;
    quadros.push({ pagina: wal.readUInt32BE(off), commit: wal.readUInt32BE(off + 4), dados: wal.subarray(off + 24, off + tam) });
  }
  return { pageSize, quadros };
}

/**
 * Monta um banco sem WAL a partir do arquivo principal mais as `k` primeiras transações completas do WAL
 * (k = 0: só o arquivo principal).
 */
export function montarBanco(principal: Buffer, wal: { pageSize: number; quadros: QuadroWal[] } | undefined, k: number): Buffer {
  if (!wal || k <= 0) return principal;
  const paginas = new Map<number, Buffer>();
  let feitas = 0, tamanho = 0;
  for (const q of wal.quadros) {
    paginas.set(q.pagina, q.dados);
    if (q.commit) {
      tamanho = q.commit;
      if (++feitas === k) break;
    }
  }
  const out = Buffer.alloc(tamanho * wal.pageSize);
  principal.copy(out, 0, 0, Math.min(principal.length, out.length));
  for (const [pg, dados] of paginas) if (pg <= tamanho) dados.copy(out, (pg - 1) * wal.pageSize);
  return out;
}

export interface Recuperacao {
  /** transações do WAL aproveitadas / transações completas que o WAL tinha */
  transacoes: number;
  total: number;
}

/**
 * Tenta recuperar um banco ilegível a partir do arquivo principal e do WAL guardados: procura a maior quantidade de
 * transações do WAL que ainda deixa o banco íntegro (busca binária, supondo que, estragado, fica estragado) e grava o
 * resultado em `destino` (sem WAL). Devolve o que aproveitou ou undefined se nada passou na conferência.
 */
export function recuperarDeArquivos(principalPath: string, walPath: string | undefined, destino: string): Recuperacao | undefined {
  const principal = existsSync(principalPath) ? readFileSync(principalPath) : Buffer.alloc(0);
  const wal = walPath && existsSync(walPath) ? lerWal(readFileSync(walPath)) : undefined;
  const total = wal ? wal.quadros.filter((q) => q.commit).length : 0;
  const testa = (k: number, completo = false) => {
    const buf = montarBanco(principal, wal, k);
    if (!buf.length) return false;
    writeFileSync(destino, buf);
    for (const ext of ["-wal", "-shm"]) rmSync(destino + ext, { force: true });
    return conferirBanco(destino, completo) === "ok";
  };
  let melhor = -1;
  if (testa(total)) melhor = total;
  else {
    let lo = 0, hi = total - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (testa(mid)) {
        melhor = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
  }
  if (melhor < 0 || !testa(melhor, true)) {
    for (const ext of ["", "-wal", "-shm"]) rmSync(destino + ext, { force: true });
    return undefined;
  }
  for (const ext of ["-wal", "-shm"]) rmSync(destino + ext, { force: true });
  return { transacoes: melhor, total };
}

/**
 * Confere o banco antes de o núcleo abri-lo. Legível (ou `:memory:`, ou arquivo novo): undefined. Ilegível: guarda os
 * arquivos originais intactos em `<arquivo>.corrompido-<ts>` (com -wal e -shm), tenta recuperar no lugar e devolve o aviso.
 * Visto pela virtualização de um app empacotado: lança (ver `visaoVirtualizada`) sem tocar em nada.
 */
export function abrirOuRecuperarBanco(dbPath: string, now = Date.now(), env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string | undefined {
  if (dbPath === ":memory:") return undefined;
  const v = visaoVirtualizada(dbPath, env, platform);
  if (v) throw erroVisaoVirtualizada(dbPath, v);
  if (!existsSync(dbPath)) return undefined;
  const motivo = conferirBanco(dbPath);
  if (motivo === "ok") return undefined;

  const dest = `${dbPath}.corrompido-${now}`;
  try {
    renameSync(dbPath, dest);
    for (const ext of ["-wal", "-shm"]) if (existsSync(dbPath + ext)) renameSync(dbPath + ext, dest + ext);
  } catch (e2) {
    throw new Error(`banco ilegível e não consegui movê-lo: ${e2 instanceof Error ? e2.message : String(e2)}`);
  }
  let rec: Recuperacao | undefined;
  try {
    // só lê os arquivos guardados: eles ficam como estavam
    rec = recuperarDeArquivos(dest, dest + "-wal", `${dbPath}.recuperando`);
    if (rec) renameSync(`${dbPath}.recuperando`, dbPath);
  } catch (e) {
    rec = undefined;
    rmSync(`${dbPath}.recuperando`, { force: true });
    console.error(`[armes] recuperação do banco falhou: ${e instanceof Error ? e.message : String(e)}`);
  }
  const guardado = `os arquivos originais (com o WAL) foram guardados como ${basename(dest)}`;
  const msg = rec
    ? `o banco estava ilegível (${motivo}) e foi recuperado: arquivo principal ${rec.total ? `mais ${rec.transacoes} de ${rec.total} transações do WAL` : "(sem WAL aproveitável)"}; ${guardado}`
    : `o banco estava ilegível (${motivo}) e não deu para recuperar; um banco novo foi criado e ${guardado} (projetos e histórico antigos ficam lá)`;
  console.error(`[armes] ${msg}`);
  return msg;
}

