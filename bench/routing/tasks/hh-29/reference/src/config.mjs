const DEFAULTS = () => ({ taxRate: 0.0825, currency: "USD", lowStockDefault: 5, maxEvents: 50, tiers: { retail: 0, silver: 0.05, gold: 0.1 } });

export const config = DEFAULTS();

export function configure(partial = {}) {
  for (const k of Object.keys(partial)) if (!(k in config)) throw new Error(`unknown config key: ${k}`);
  const { tiers, ...rest } = partial;
  Object.assign(config, rest);
  if (tiers) config.tiers = { ...config.tiers, ...tiers };
  return config;
}

export function resetConfig() {
  for (const k of Object.keys(config)) delete config[k];
  Object.assign(config, DEFAULTS());
}
