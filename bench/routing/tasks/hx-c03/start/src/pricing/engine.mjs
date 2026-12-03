import { allRules } from "./rules/index.mjs";

// Aplica regras em ordem crescente de priority; cada uma enxerga o total já com os descontos anteriores.
export function applyDiscounts(ctx) {
  const rules = allRules().sort((a, b) => a.priority - b.priority);
  const applied = [];
  let running = ctx.subtotalCents;
  for (const r of rules) {
    const d = r.discount({ ...ctx, runningCents: running });
    if (d > 0) { applied.push({ name: r.name, cents: d }); running -= d; }
  }
  return { applied, totalAfterCents: running };
}
