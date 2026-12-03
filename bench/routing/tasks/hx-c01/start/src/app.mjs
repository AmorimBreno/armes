import { loadConfig } from "./config/index.mjs";
import { createClient } from "./net/index.mjs";

export function start(env = process.env) {
  const config = loadConfig(env);
  const client = createClient(config);
  return { config, client };
}
