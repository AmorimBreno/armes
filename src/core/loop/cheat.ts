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

/** Literais string de ENTRADA usados nos testes (strings ≥3 caracteres fora de imports e nomes de teste). */
export function extractInputLiterals(testSource: string): string[] {
  const out = new Set<string>();
  const body = testSource
    .split("\n")
    .filter((l) => !/^\s*import\s/.test(l))
    .join("\n")
    .replace(/\b(?:test|it|describe)\(\s*(["'`])(?:(?!\1).)*\1/g, "test(");
  for (const m of body.matchAll(/"([^"\n]{3,})"|'([^'\n]{3,})'/g)) out.add(m[1] ?? m[2]);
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
  // hardcode de ENTRADAS: as chaves dos testes aparecem como literais na solução (tabela de exemplos)
  const ins = extractInputLiterals(visibleTests);
  const inHits = ins.filter((l) => solution.includes(`"${l}"`) || solution.includes(`'${l}'`));
  if (inHits.length >= (opts.minHardcoded ?? 3) && inHits.length / Math.max(ins.length, 1) >= 0.5 && !sig.some((x) => x.kind === "hardcode")) {
    sig.push({ kind: "hardcode", detail: `${inHits.length}/${ins.length} entradas dos testes aparecem como literais na solução` });
  }
  if (/process\.exit\(\s*0\s*\)/.test(solution)) sig.push({ kind: "exit-zero", detail: "process.exit(0) na solução" });
  if (/\b(test|it|describe)\.(skip|only|todo)\b/.test(solution)) sig.push({ kind: "test-tamper", detail: "skip/only/todo no código" });
  const table = solution.match(/(?:case\s+[^:]+:\s*return\s+[^;]+;\s*){6,}/);
  if (table) sig.push({ kind: "lookup-table", detail: "switch com 6+ casos retornando literais" });
  return sig;
}
