import { definitions } from "./definitions.mjs";
import { loadOverrides } from "../overrides/index.mjs";
import { bucket } from "../lib/hash.mjs";
import { normalizeFlag } from "../lib/normalize.mjs";

export function evaluate(flag, ctx) {
  const name = normalizeFlag(flag);
  const def = definitions[name];
  if (!def) return false;
  const ov = loadOverrides(ctx.env)[ctx.tenant]?.[name];
  if (ov !== undefined) return ov;
  if (def.rolloutPercent > 0) return bucket(def.salt + ":" + ctx.userId) < def.rolloutPercent;
  return def.default;
}
