import { createHash } from "node:crypto";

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
