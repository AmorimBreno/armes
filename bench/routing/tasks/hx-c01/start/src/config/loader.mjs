import defaults from "./defaults.mjs";
import { envLayer } from "./env/index.mjs";
import { profileLayer } from "./profiles/index.mjs";
import { fromEnv } from "./envvars.mjs";
import { deepMerge } from "./merge.mjs";

export function loadConfig(env = process.env) {
  const layers = [defaults, envLayer(env.NODE_ENV), profileLayer(env.APP_PROFILE), fromEnv(env)];
  return layers.reduce((acc, layer) => deepMerge(acc, layer), {});
}
