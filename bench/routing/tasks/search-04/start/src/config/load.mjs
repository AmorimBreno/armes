import defaults from "./defaults.mjs";

function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b ?? {})) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? merge(a[k] ?? {}, v) : v;
  }
  return out;
}

function normalize(cfg) {
  if (cfg.session.ttlMinutes !== undefined) {
    cfg.session.ttlSeconds = cfg.session.ttlMinutes * 60;
    delete cfg.session.ttlMinutes;
  }
  return cfg;
}

export async function loadConfig(env = process.env) {
  const name = env.NODE_ENV ?? "development";
  const layer = (await import("./" + name + ".mjs")).default;
  const cfg = normalize(merge(defaults, layer));
  if (env.SESSION_TTL_SECONDS) cfg.session.ttlSeconds = Number(env.SESSION_TTL_SECONDS);
  return cfg;
}
