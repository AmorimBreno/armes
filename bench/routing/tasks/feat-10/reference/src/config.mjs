import { validateConfig } from "./schema.mjs";

export function parseConfig(text) {
  const config = JSON.parse(text);
  const errors = validateConfig(config);
  if (errors.length) throw new Error(errors.join("\n"));
  return config;
}

export function stringifyConfig(config) {
  const flags = {};
  for (const name of Object.keys(config.flags).sort()) {
    const f = config.flags[name];
    const out = { enabled: f.enabled };
    if (f.rollout !== undefined) out.rollout = f.rollout;
    if (f.overrides !== undefined) {
      const ov = {};
      for (const part of ["users", "groups"]) {
        if (f.overrides[part] === undefined) continue;
        ov[part] = {};
        for (const k of Object.keys(f.overrides[part]).sort()) ov[part][k] = f.overrides[part][k];
      }
      out.overrides = ov;
    }
    flags[name] = out;
  }
  return JSON.stringify({ flags }, null, 2) + "\n";
}
