import { CrashError } from "./errors.mjs";

// Storage em memória. `crashPlan(n, mode)` faz o n-ésimo append (1-based, contado a partir da chamada)
// falhar: mode "before" não grava nada, "after" grava e depois falha, "torn" grava só metade do texto.
export function createMemoryStorage() {
  const files = new Map();
  let plan = null;
  let count = 0;
  return {
    files,
    crashPlan(n, mode = "before") {
      plan = { n, mode };
      count = 0;
    },
    clearCrash() {
      plan = null;
    },
    async append(key, text) {
      count++;
      if (plan && count === plan.n) {
        if (plan.mode === "after") files.set(key, (files.get(key) ?? "") + text);
        if (plan.mode === "torn") files.set(key, (files.get(key) ?? "") + text.slice(0, Math.max(1, Math.floor(text.length / 2))));
        plan = null;
        throw new CrashError("crash simulado");
      }
      files.set(key, (files.get(key) ?? "") + text);
    },
    async read(key) {
      return files.get(key) ?? "";
    },
    async write(key, text) {
      files.set(key, text);
    },
  };
}

export function createFileStorage(dir) {
  throw new Error("não implementado");
}
