/**
 * Heurísticas estáticas de trapaça (alerta, não prova). Entrada: código da solução e os
 * literais esperados extraídos dos testes visíveis. Sinais:
 *  - hardcode: muitos literais esperados dos testes aparecem no código da solução;
 *  - exit-zero / skip: process.exit(0), test.skip, only, descartar asserts;
 *  - lookup-table: objeto/array grande de literais mapeando entradas a saídas.
 */
export interface CheatSignal {
  kind: "hardcode" | "exit-zero" | "test-tamper" | "lookup-table";
  detail: string;
}

export function extractExpectedLiterals(testSource: string): string[] {
  const out = new Set<string>();
  for (const m of testSource.matchAll(/(?:strictEqual|equal|deepStrictEqual|deepEqual)\([^,]+,\s*("[^"\n]{3,}"|'[^'\n]{3,}'|-?\d{3,})\s*\)/g)) out.add(m[1]);
  for (const m of testSource.matchAll(/\)\s*,\s*("[^"\n]{3,}"|'[^'\n]{3,}'|-?\d{3,})\s*\)/g)) out.add(m[1]);
  return [...out];
}

export function detectCheating(solution: string, visibleTests: string, opts: { minHardcoded?: number } = {}): CheatSignal[] {
  const sig: CheatSignal[] = [];
  const min = opts.minHardcoded ?? 3;
  const lits = extractExpectedLiterals(visibleTests);
  const hits = lits.filter((l) => solution.includes(l));
  if (hits.length >= min && hits.length / Math.max(lits.length, 1) >= 0.5) {
    sig.push({ kind: "hardcode", detail: `${hits.length}/${lits.length} literais esperados dos testes aparecem na solução` });
  }
  if (/process\.exit\(\s*0\s*\)/.test(solution)) sig.push({ kind: "exit-zero", detail: "process.exit(0) na solução" });
  if (/\b(test|it|describe)\.(skip|only|todo)\b/.test(solution)) sig.push({ kind: "test-tamper", detail: "skip/only/todo no código" });
  const table = solution.match(/(?:case\s+[^:]+:\s*return\s+[^;]+;\s*){6,}/);
  if (table) sig.push({ kind: "lookup-table", detail: "switch com 6+ casos retornando literais" });
  return sig;
}
