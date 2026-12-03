import limits from "./limits.mjs";
import metrics from "./metrics.mjs";

export function installPlugins(app) {
  for (const p of [metrics, limits]) p.install(app);
}
