import { mkdirSync, appendFileSync, readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";
import { CrashError } from "./errors.mjs";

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
  mkdirSync(dir, { recursive: true });
  const path = (key) => {
    if (typeof key !== "string" || key === "" || /[\\/]/.test(key) || key.includes("..")) throw new TypeError("chave inválida: " + key);
    return join(dir, key);
  };
  return {
    async append(key, text) {
      appendFileSync(path(key), text);
    },
    async read(key) {
      const p = path(key);
      return existsSync(p) ? readFileSync(p, "utf8") : "";
    },
    async write(key, text) {
      const p = path(key);
      const tmp = p + ".tmp";
      writeFileSync(tmp, text);
      renameSync(tmp, p);
    },
  };
}
