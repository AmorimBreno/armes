import { ehArquivoTeste, normalizarComando } from "../core/loop/detectors.js";

export type TipoEventoEvidencia = "edicao" | "verificacao";
export type ResultadoEvidencia = "pass" | "fail" | "inconclusive" | "ok";

export interface EventoEvidencia {
  seq: number;
  tipo: TipoEventoEvidencia;
  caminho?: string;
  comando?: string;
  resultado: ResultadoEvidencia;
  ultimaLinha: string;
  ehTeste: boolean;
  ts: number;
}

export interface ResumoEvidencias {
  /** Última verificação registrada antes da primeira edição (baseline). */
  estadoAntesPrimeiraEdicao: EventoEvidencia | null;
  /** Primeira verificação que falhou após uma edição em arquivo de teste (ciclo vermelho TDD). */
  primeiroVermelhoAposTeste: EventoEvidencia | null;
  /** Última verificação que passou após a última edição (prova verde atual). */
  ultimoVerdeAposUltimaEdicao: EventoEvidencia | null;
  /** Contagem atual de falhas seguidas por comando normalizado (zera quando o comando passa). */
  falhasSeguidasMesmoComando: Record<string, number>;
  /** Maior contagem atual de falhas seguidas entre todos os comandos. */
  maxFalhasSeguidas: number;
  /** Linha compacta: `"<comando> · <resultado> · <ultimaLinha>"` ou `"sem prova executável"`. */
  linhaResumo: string;
  totalEventos: number;
}

function clonarEvento(e: EventoEvidencia): EventoEvidencia {
  return {
    seq: e.seq,
    tipo: e.tipo,
    ...(e.caminho !== undefined ? { caminho: e.caminho } : {}),
    ...(e.comando !== undefined ? { comando: e.comando } : {}),
    resultado: e.resultado,
    ultimaLinha: e.ultimaLinha,
    ehTeste: Boolean(e.ehTeste),
    ts: e.ts,
  };
}

function formatarLinhaVerificacao(ev: EventoEvidencia): string {
  const cmd = normalizarComando(ev.comando ?? "") || "verificacao";
  const linha = ev.ultimaLinha.trim();
  return linha ? `${cmd} · ${ev.resultado} · ${linha}` : `${cmd} · ${ev.resultado}`;
}

/**
 * Função pura que calcula o resumo de evidências a partir da lista de eventos gravados (EXEC-06).
 */
export function resumirEvidencias(eventos: readonly EventoEvidencia[]): ResumoEvidencias {
  const ordenados = eventos.map(clonarEvento).sort((a, b) => a.seq - b.seq || a.ts - b.ts);

  let seqPrimeiraEdicao = Infinity;
  let seqUltimaEdicao = -Infinity;
  for (const ev of ordenados) {
    if (ev.tipo === "edicao") {
      if (ev.seq < seqPrimeiraEdicao) seqPrimeiraEdicao = ev.seq;
      if (ev.seq > seqUltimaEdicao) seqUltimaEdicao = ev.seq;
    }
  }

  let estadoAntesPrimeiraEdicao: EventoEvidencia | null = null;
  let primeiroVermelhoAposTeste: EventoEvidencia | null = null;
  let ultimoVerdeAposUltimaEdicao: EventoEvidencia | null = null;
  let ultimaVerificacaoAposUltimaEdicao: EventoEvidencia | null = null;
  let viuEdicaoTeste = false;
  const falhasSeguidas: Record<string, number> = {};

  for (const ev of ordenados) {
    if (ev.tipo === "edicao") {
      if (ev.ehTeste) viuEdicaoTeste = true;
      continue;
    }

    // ev.tipo === "verificacao"
    if (ev.seq < seqPrimeiraEdicao) {
      estadoAntesPrimeiraEdicao = ev;
    }

    if (viuEdicaoTeste && !primeiroVermelhoAposTeste && ev.resultado === "fail") {
      primeiroVermelhoAposTeste = ev;
    }

    if (ev.seq > seqUltimaEdicao) {
      ultimaVerificacaoAposUltimaEdicao = ev;
      if (ev.resultado === "pass") {
        ultimoVerdeAposUltimaEdicao = ev;
      }
    }

    const cmd = normalizarComando(ev.comando ?? "");
    if (cmd) {
      if (ev.resultado === "fail") {
        falhasSeguidas[cmd] = (falhasSeguidas[cmd] ?? 0) + 1;
      } else if (ev.resultado === "pass") {
        delete falhasSeguidas[cmd];
      }
    }
  }

  const maxFalhasSeguidas = Object.values(falhasSeguidas).reduce((m, n) => (n > m ? n : m), 0);

  const referenciaResumo = ultimoVerdeAposUltimaEdicao ?? ultimaVerificacaoAposUltimaEdicao;
  const linhaResumo = referenciaResumo ? formatarLinhaVerificacao(referenciaResumo) : "sem prova executável";

  return {
    estadoAntesPrimeiraEdicao: estadoAntesPrimeiraEdicao ? clonarEvento(estadoAntesPrimeiraEdicao) : null,
    primeiroVermelhoAposTeste: primeiroVermelhoAposTeste ? clonarEvento(primeiroVermelhoAposTeste) : null,
    ultimoVerdeAposUltimaEdicao: ultimoVerdeAposUltimaEdicao ? clonarEvento(ultimoVerdeAposUltimaEdicao) : null,
    falhasSeguidasMesmoComando: { ...falhasSeguidas },
    maxFalhasSeguidas,
    linhaResumo,
    totalEventos: ordenados.length,
  };
}

/**
 * Reconstrói o resumo de evidências de forma determinística apenas a partir dos eventos gravados.
 */
export function reconstruirEvidencias(eventos: readonly EventoEvidencia[]): ResumoEvidencias {
  return resumirEvidencias(eventos);
}

/**
 * Livro de evidências em memória para registrar edições e comandos de verificação durante uma execução (EXEC-06).
 */
export class LivroEvidencias {
  private eventos: EventoEvidencia[] = [];
  private proximoSeq = 1;

  constructor(eventosIniciais: readonly EventoEvidencia[] = []) {
    if (eventosIniciais.length > 0) {
      const ordenados = eventosIniciais.map(clonarEvento).sort((a, b) => a.seq - b.seq || a.ts - b.ts);
      this.eventos = ordenados;
      this.proximoSeq = ordenados[ordenados.length - 1].seq + 1;
    }
  }

  registrar(
    entrada: Omit<EventoEvidencia, "seq" | "ts"> & { seq?: number; ts?: number },
  ): EventoEvidencia {
    const seq = entrada.seq ?? this.proximoSeq;
    if (seq >= this.proximoSeq) this.proximoSeq = seq + 1;
    const ev: EventoEvidencia = clonarEvento({
      seq,
      tipo: entrada.tipo,
      ...(entrada.caminho !== undefined ? { caminho: entrada.caminho } : {}),
      ...(entrada.comando !== undefined ? { comando: entrada.comando } : {}),
      resultado: entrada.resultado,
      ultimaLinha: entrada.ultimaLinha,
      ehTeste: entrada.ehTeste,
      ts: entrada.ts ?? Date.now(),
    });
    this.eventos.push(ev);
    return clonarEvento(ev);
  }

  registrarEdicao(
    caminho: string,
    opts: { ehTeste?: boolean; resultado?: ResultadoEvidencia; ultimaLinha?: string; ts?: number } = {},
  ): EventoEvidencia {
    return this.registrar({
      tipo: "edicao",
      caminho,
      resultado: opts.resultado ?? "ok",
      ultimaLinha: opts.ultimaLinha ?? "",
      ehTeste: opts.ehTeste ?? ehArquivoTeste(caminho),
      ...(opts.ts !== undefined ? { ts: opts.ts } : {}),
    });
  }

  registrarVerificacao(
    comando: string,
    resultado: Exclude<ResultadoEvidencia, "ok">,
    ultimaLinha: string,
    opts: { ehTeste?: boolean; ts?: number } = {},
  ): EventoEvidencia {
    return this.registrar({
      tipo: "verificacao",
      comando,
      resultado,
      ultimaLinha,
      ehTeste: opts.ehTeste ?? false,
      ...(opts.ts !== undefined ? { ts: opts.ts } : {}),
    });
  }

  listar(): EventoEvidencia[] {
    return this.eventos.map(clonarEvento);
  }

  resumir(): ResumoEvidencias {
    return resumirEvidencias(this.eventos);
  }

  static reconstruir(eventos: readonly EventoEvidencia[]): LivroEvidencias {
    return new LivroEvidencias(eventos);
  }
}
