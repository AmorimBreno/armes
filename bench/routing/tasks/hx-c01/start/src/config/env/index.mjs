import development from "./development.mjs";
import production from "./production.mjs";
import staging from "./staging.mjs";

const table = { development, production, staging };

export function envLayer(name = process.env.NODE_ENV) {
  return table[name] ?? table.development;
}
