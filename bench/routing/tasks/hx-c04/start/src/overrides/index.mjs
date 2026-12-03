import { readFileSync } from "node:fs";
import { normalizeFlag } from "../lib/normalize.mjs";

const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));

// Base primeiro; o arquivo do ambiente (prod) só vale para as chaves que ele define para o MESMO tenant.
export function loadOverrides(env) {
  const layers = [read("./base.json")];
  if (env === "prod") layers.push(read("./prod.json"));
  const out = {};
  for (const layer of layers) {
    for (const [tenant, flags] of Object.entries(layer)) {
      const t = (out[tenant] ??= {});
      for (const [f, v] of Object.entries(flags)) t[normalizeFlag(f)] = v;
    }
  }
  return out;
}
