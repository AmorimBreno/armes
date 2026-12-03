const DEFAULTS = {
  server: { port: 3000, cors: { origins: ["http://localhost"] } },
  logLevel: "info",
};

function applyOverrides(target, overrides) {
  for (const [k, v] of Object.entries(overrides)) {
    if (v && typeof v === "object" && !Array.isArray(v) && target[k]) {
      applyOverrides(target[k], v);
    } else {
      target[k] = v;
    }
  }
}

export function createConfig(overrides = {}) {
  const cfg = { ...DEFAULTS };
  applyOverrides(cfg, overrides);
  return cfg;
}
