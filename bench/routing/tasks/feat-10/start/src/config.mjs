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
    flags[name] = { enabled: config.flags[name].enabled };
  }
  return JSON.stringify({ flags }, null, 2) + "\n";
}
