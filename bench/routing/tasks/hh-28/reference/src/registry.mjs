import { UnknownWorkflowError } from "./errors.mjs";
import { normalizePolicy } from "./retry.mjs";

export function createRegistry() {
  const wfs = new Map();
  return {
    define(name, steps) {
      const seen = new Set();
      for (const s of steps) {
        if (typeof s.name !== "string" || typeof s.run !== "function") throw new TypeError("passo inválido");
        if (seen.has(s.name)) throw new TypeError("passo duplicado: " + s.name);
        seen.add(s.name);
      }
      wfs.set(name, steps.map((s) => ({ ...s, policy: normalizePolicy(s.retry) })));
    },
    get(name) {
      const w = wfs.get(name);
      if (!w) throw new UnknownWorkflowError(name);
      return w;
    },
  };
}
