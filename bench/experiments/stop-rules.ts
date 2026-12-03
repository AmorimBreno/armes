// Regras de parada (g): sessão "presa" (mesma falha repetida) com e sem regras, e checagem de falso positivo nos roteiros saudáveis.
import { writeFileSync } from "node:fs";
import { buildScenarios } from "../../src/agent/scenarios.js";
import { runScenario } from "../../src/agent/session.js";
import type { Layers } from "../../src/agent/types.js";

const scs = buildScenarios(process.cwd());
const base: Layers = { cache: true, stablePrefix: true, pin: true, lazy: true };
const configs: { id: string; label: string; stop?: Layers["stop"] }[] = [
  { id: "G0", label: "sem regras de parada" },
  { id: "G1", label: "só limite de turnos (12)", stop: { maxTurns: 12, maxUsd: 99, repeatWindow: 99 } },
  { id: "G2", label: "só orçamento (US$ 0,05)", stop: { maxTurns: 99, maxUsd: 0.05, repeatWindow: 99 } },
  { id: "G3", label: "detector de repetição (3 falhas idênticas)", stop: { maxTurns: 99, maxUsd: 99, repeatWindow: 3 } },
  { id: "G4", label: "combinadas (turnos 40, US$ 0,30, repetição 3)", stop: { maxTurns: 40, maxUsd: 0.3, repeatWindow: 3 } },
];
const rows: any[] = [];
for (const sc of scs) {
  for (const c of configs) {
    if (!sc.stuck && c.id === "G0") continue;
    const m = runScenario(sc, { ...base, stop: c.stop });
    const row = { scenario: sc.name, config: c.id, label: c.label, turns: m.turns, stopReason: m.stopReason ?? "concluiu", usd: +(m.costUsd.sonnet).toFixed(4) };
    rows.push(row);
    console.log(row);
  }
}
writeFileSync("bench/runs/stop-rules.json", JSON.stringify(rows, null, 2));
