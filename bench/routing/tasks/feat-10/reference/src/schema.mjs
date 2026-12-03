const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function validateConfig(config) {
  const errors = [];
  if (!isObj(config)) return ["config must be an object"];
  if (!isObj(config.flags)) return ["flags must be an object"];
  for (const [name, flag] of Object.entries(config.flags)) {
    if (!isObj(flag)) {
      errors.push(`${name}: flag must be an object`);
      continue;
    }
    if (typeof flag.enabled !== "boolean") errors.push(`${name}: enabled must be a boolean`);
    if ("rollout" in flag) {
      const r = flag.rollout;
      if (typeof r !== "number" || !Number.isFinite(r) || r < 0 || r > 100) errors.push(`${name}: rollout must be a finite number between 0 and 100`);
    }
    if ("overrides" in flag) {
      const o = flag.overrides;
      if (!isObj(o)) errors.push(`${name}: overrides must be an object`);
      else {
        for (const key of Object.keys(o)) {
          if (key !== "users" && key !== "groups") { errors.push(`${name}: unknown key overrides.${key}`); continue; }
          if (!isObj(o[key])) { errors.push(`${name}: overrides.${key} must be an object`); continue; }
          for (const [k, v] of Object.entries(o[key])) {
            if (typeof v !== "boolean") errors.push(`${name}: overrides.${key}.${k} must be a boolean`);
          }
        }
      }
    }
    for (const key of Object.keys(flag)) {
      if (!["enabled", "rollout", "overrides"].includes(key)) errors.push(`${name}: unknown key ${key}`);
    }
  }
  return errors;
}
