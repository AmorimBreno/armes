const DEFAULTS = {
  server: { port: 3000, cors: { origins: ["http://localhost"] } },
  logLevel: "info",
};

function isPlain(v) {
  return v && typeof v === "object" && !Array.isArray(v);
}

function applyOverrides(target, overrides) {
  for (const [k, v] of Object.entries(overrides)) {
    if (isPlain(v) && isPlain(target[k])) {
      applyOverrides(target[k], v);
    } else {
      target[k] = structuredClone(v);
    }
  }
}

export function createConfig(overrides = {}) {
  const cfg = structuredClone(DEFAULTS);
  applyOverrides(cfg, overrides);
  return cfg;
}
