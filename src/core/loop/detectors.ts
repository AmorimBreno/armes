import { createHash } from "node:crypto";
import type { StopKind } from "../types.js";

/** Assinatura estável de uma chamada de ferramenta: nome + argumentos com chaves ordenadas. */
export function callSignature(name: string, args: unknown): string {
  const canon = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(canon)
      : v && typeof v === "object"
        ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as any)[k])]))
        : typeof v === "string"
          ? v.trim().replace(/\s+/g, " ")
          : v;
  return createHash("sha1").update(name + ":" + JSON.stringify(canon(args))).digest("hex").slice(0, 12);
}

/**
 * Detector de repetição por assinatura de chamadas. Dispara quando a mesma assinatura aparece
 * `threshold` vezes na janela, ou quando o fim do histórico é um ciclo curto repetido
 * (A,B,A,B / A,B,C,A,B,C) por `cycleReps` voltas.
 */
export class RepetitionDetector {
  private sigs: string[] = [];
  constructor(
    private opts: { window?: number; threshold?: number; maxCycle?: number; cycleReps?: number } = {},
  ) {}

  record(name: string, args: unknown): string | null {
    this.sigs.push(callSignature(name, args));
    return this.check();
  }

  check(): string | null {
    const { window = 8, threshold = 3, maxCycle = 3, cycleReps = 3 } = this.opts;
    const recent = this.sigs.slice(-window);
    const last = recent[recent.length - 1];
    if (last === undefined) return null;
    const n = recent.filter((s) => s === last).length;
    if (n >= threshold) return `mesma chamada repetida ${n}x nas últimas ${recent.length}`;
    for (let len = 2; len <= maxCycle; len++) {
      const need = len * cycleReps;
      if (this.sigs.length < need) continue;
      const tail = this.sigs.slice(-need);
      const pat = tail.slice(0, len);
      if (new Set(pat).size > 1 && tail.every((s, i) => s === pat[i % len])) {
        return `ciclo de ${len} chamadas repetido ${cycleReps}x`;
      }
    }
    return null;
  }
}

/**
 * Detector de falta de progresso: recebe, a cada iteração, uma medida de qualidade
 * (ex.: nº de testes visíveis passando; maior é melhor). Dispara após `patience`
 * iterações seguidas sem superar o melhor valor visto.
 */
export class NoProgressDetector {
  private best = -Infinity;
  private stale = 0;
  constructor(private patience = 2) {}
  record(score: number): string | null {
    if (score > this.best) {
      this.best = score;
      this.stale = 0;
      return null;
    }
    this.stale++;
    return this.stale >= this.patience ? `sem progresso há ${this.stale} iterações (melhor=${this.best})` : null;
  }
}

/** Mesmo erro (assinatura da saída do verificador) várias vezes seguidas = agente girando no mesmo problema. */
export class ErrorRecurrenceDetector {
  private last: string[] = [];
  constructor(private times = 2) {}
  record(errorText: string): string | null {
    const norm = errorText.replace(/\d+(\.\d+)?ms/g, "").replace(/\s+/g, " ").trim();
    this.last.push(createHash("sha1").update(norm).digest("hex"));
    const t = this.last.slice(-this.times);
    return t.length === this.times && t.every((x) => x === t[0]) ? `mesmo erro do verificador ${this.times}x seguidas` : null;
  }
}

const TEST_PATH_RE = /(?:^|\/)(?:test|tests|__tests__|spec|specs)(?:\/|$)|\.(?:test|spec)\.[^/]+$|(?:^|\/)test_[^/]+\.py$|_test\.go$/i;
const INTERNAL_PATH_RE = /^(?:\.armes|\.scratch|\.git)(?:\/|$)/i;

/** Normaliza caminho relativo para formato POSIX sem prefixo `./`. */
function normalizarCaminho(caminho: string): string {
  return caminho.trim().replace(/\\/g, "/").replace(/^\.\//, "");
}

/** Identifica se um caminho representa arquivo de teste. */
export function ehArquivoTeste(caminho: string): boolean {
  const norm = normalizarCaminho(caminho);
  if (!norm) return false;
  return TEST_PATH_RE.test(norm);
}

/** Normaliza comando de verificação para agrupamento estável. */
export function normalizarComando(comando: string): string {
  return comando.trim().replace(/\s+/g, " ");
}

export type EventoCorrecaoFalha =
  | { acao: "fato"; contagem: number; comando: string; arquivos: string[]; mensagem: string }
  | { acao: "parar"; stopKind: Extract<StopKind, "repeat">; contagem: number; comando: string; arquivos: string[]; mensagem: string };

interface EstadoComando {
  falhas: number;
  ultimoEditSeq: number;
  arquivos: Set<string>;
}

/**
 * Detector de ciclos "edição de arquivo de produção → comando de verificação falhou" (EXEC-13).
 * Agrupa por comando normalizado:
 * - Na 3ª falha seguida: emite fato objetivo (`acao: "fato"`), sem dar ordens.
 * - Na 5ª falha seguida: interrompe com `{ acao: "parar", stopKind: "repeat" }`.
 * - Se o comando passar, zera o contador daquele comando.
 */
export class CorrecaoFalhaDetector {
  private editSeq = 0;
  private edicoes: { seq: number; arquivo: string }[] = [];
  private estados = new Map<string, EstadoComando>();

  constructor(private opts: { limiarFato?: number; limiarParar?: number } = {}) {}

  /** Registra edição de arquivo. Ignora arquivos de teste e pastas internas; devolve true se contou como edição de produção. */
  registrarEdicao(caminho: string): boolean {
    const norm = normalizarCaminho(caminho);
    if (!norm || INTERNAL_PATH_RE.test(norm) || ehArquivoTeste(norm)) return false;
    this.editSeq++;
    this.edicoes.push({ seq: this.editSeq, arquivo: norm });
    return true;
  }

  /** Registra resultado de comando de verificação agrupado por comando normalizado. */
  registrarVerificacao(comando: string, passou: boolean): EventoCorrecaoFalha | null {
    const cmd = normalizarComando(comando);
    if (!cmd) return null;

    if (passou) {
      this.estados.set(cmd, { falhas: 0, ultimoEditSeq: this.editSeq, arquivos: new Set() });
      return null;
    }

    let st = this.estados.get(cmd);
    if (!st) {
      st = { falhas: 0, ultimoEditSeq: 0, arquivos: new Set() };
      this.estados.set(cmd, st);
    }

    const novasEdicoes = this.edicoes.filter((e) => e.seq > st.ultimoEditSeq);
    if (novasEdicoes.length === 0) return null;

    for (const e of novasEdicoes) st.arquivos.add(e.arquivo);
    st.ultimoEditSeq = this.editSeq;
    st.falhas++;

    const arquivos = [...st.arquivos];
    const listaArquivos = arquivos.join(", ");
    const limiarFato = this.opts.limiarFato ?? 3;
    const limiarParar = this.opts.limiarParar ?? 5;

    if (st.falhas >= limiarParar) {
      return {
        acao: "parar",
        stopKind: "repeat",
        contagem: st.falhas,
        comando: cmd,
        arquivos,
        mensagem: `${st.falhas}ª falha seguida de \`${cmd}\` depois de editar ${listaArquivos}; ciclo de edição e falha atingiu ${limiarParar} repetições seguidas.`,
      };
    }

    if (st.falhas === limiarFato) {
      return {
        acao: "fato",
        contagem: st.falhas,
        comando: cmd,
        arquivos,
        mensagem: `${st.falhas}ª falha seguida de \`${cmd}\` depois de editar ${listaArquivos}; o erro persiste após ${st.falhas} ciclos seguidos de edição e verificação.`,
      };
    }

    return null;
  }

  contagem(comando: string): number {
    return this.estados.get(normalizarComando(comando))?.falhas ?? 0;
  }

  resetar(comando?: string): void {
    if (comando === undefined) {
      this.estados.clear();
      this.edicoes = [];
      this.editSeq = 0;
      return;
    }
    this.estados.delete(normalizarComando(comando));
  }
}
