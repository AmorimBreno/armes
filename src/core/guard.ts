import { createHash } from "node:crypto";
import type { StopRules } from "./types.js";

/** Regras de parada do loop: iterações, dólares, tempo e detector de repetição. */
export class StopGuard {
  private startedAt = Date.now();
  private iterations = 0;
  private usd = 0;
  private lastHashes: string[] = [];

  constructor(private rules: StopRules) {}

  get calls() {
    return this.iterations;
  }
  get spent() {
    return this.usd;
  }

  /** Chame antes de cada chamada ao modelo. Devolve o motivo da parada, se houver. */
  check(): string | null {
    const r = this.rules;
    if (this.iterations >= r.maxIterations) return `limite de ${r.maxIterations} iterações`;
    if (this.usd >= r.maxUsd) return `orçamento de US$ ${r.maxUsd.toFixed(2)} esgotado`;
    const secs = (Date.now() - this.startedAt) / 1000;
    if (secs >= r.maxSeconds) return `limite de ${r.maxSeconds}s de tempo`;
    return null;
  }

  /** Chame depois de cada chamada. Devolve o motivo da parada se a saída se repetiu. */
  record(output: string, costUsd: number): string | null {
    this.iterations++;
    this.usd += costUsd;
    const h = createHash("sha1").update(output.trim()).digest("hex");
    this.lastHashes.push(h);
    const n = this.rules.repeatWindow;
    if (n > 1 && this.lastHashes.length >= n && this.lastHashes.slice(-n).every((x) => x === h)) {
      return `${n} saídas idênticas seguidas (sem progresso)`;
    }
    return null;
  }
}
