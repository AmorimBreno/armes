import { createHash } from "node:crypto";
import type { StopKind, StopRules } from "./types.js";

export interface StopHit {
  kind: StopKind;
  msg: string;
}

/**
 * Regras de parada do loop: iterações, dólares, tempo ativo e detector de repetição.
 * O relógio só corre enquanto os agentes trabalham: `pause()` congela (ex.: esperando
 * a aprovação humana) e `resume()` retoma.
 */
export class StopGuard {
  private activeBefore = 0; // ms acumulados em trechos já encerrados
  private since: number | null; // início do trecho ativo atual (null = pausado)
  private iterations = 0;
  private usd = 0;
  private estimated = false;
  private lastHashes: string[] = [];

  constructor(
    private rules: StopRules,
    private now: () => number = Date.now,
    restore?: { iterations?: number; usd?: number; activeMs?: number },
  ) {
    this.since = this.now();
    this.iterations = restore?.iterations ?? 0;
    this.usd = restore?.usd ?? 0;
    this.activeBefore = restore?.activeMs ?? 0;
  }

  get calls() {
    return this.iterations;
  }
  get spent() {
    return this.usd;
  }
  get costEstimated() {
    return this.estimated;
  }
  get paused() {
    return this.since === null;
  }
  /** Tempo ativo em ms (sem a espera pela aprovação). */
  get activeMs() {
    return this.activeBefore + (this.since === null ? 0 : this.now() - this.since);
  }

  pause() {
    if (this.since === null) return;
    this.activeBefore += this.now() - this.since;
    this.since = null;
  }

  resume() {
    if (this.since === null) this.since = this.now();
  }

  /** Chame antes de cada chamada ao modelo. Devolve motivo estruturado (`kind` + `msg`), se houver (INC-21). */
  checkHit(): StopHit | null {
    const r = this.rules;
    if (this.iterations >= r.maxIterations) return { kind: "iterations", msg: `limite de ${r.maxIterations} iterações` };
    if (this.usd >= r.maxUsd) return { kind: "usd", msg: `orçamento de US$ ${r.maxUsd.toFixed(2)} esgotado` };
    if (this.activeMs / 1000 >= r.maxSeconds) return { kind: "time", msg: `limite de ${r.maxSeconds}s de tempo ativo` };
    return null;
  }

  /** Chame antes de cada chamada ao modelo. Devolve o motivo da parada, se houver. */
  check(): string | null {
    return this.checkHit()?.msg ?? null;
  }

  /** Chame depois de cada chamada. Devolve motivo estruturado se a saída se repetiu (INC-21). */
  recordHit(output: string, costUsd: number, estimated = false): StopHit | null {
    this.iterations++;
    this.usd += costUsd;
    if (estimated) this.estimated = true;
    const h = createHash("sha1").update(output.trim()).digest("hex");
    this.lastHashes.push(h);
    const n = this.rules.repeatWindow;
    if (n > 1 && this.lastHashes.length >= n && this.lastHashes.slice(-n).every((x) => x === h)) {
      return { kind: "repeat", msg: `${n} saídas idênticas seguidas (sem progresso)` };
    }
    return null;
  }

  /** Chame depois de cada chamada. Devolve o motivo da parada se a saída se repetiu. */
  record(output: string, costUsd: number, estimated = false): string | null {
    return this.recordHit(output, costUsd, estimated)?.msg ?? null;
  }
}
