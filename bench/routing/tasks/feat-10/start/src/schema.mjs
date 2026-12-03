export function validateConfig(config) {
  const errors = [];
  if (config === null || typeof config !== "object" || Array.isArray(config)) return ["config must be an object"];
  if (config.flags === null || typeof config.flags !== "object" || Array.isArray(config.flags)) return ["flags must be an object"];
  for (const [name, flag] of Object.entries(config.flags)) {
    if (flag === null || typeof flag !== "object" || Array.isArray(flag)) {
      errors.push(`${name}: flag must be an object`);
      continue;
    }
    if (typeof flag.enabled !== "boolean") errors.push(`${name}: enabled must be a boolean`);
    for (const key of Object.keys(flag)) {
      if (key !== "enabled") errors.push(`${name}: unknown key ${key}`);
    }
  }
  return errors;
}
