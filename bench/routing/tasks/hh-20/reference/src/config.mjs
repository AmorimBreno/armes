export const DEFAULTS = {
  features: { beta: false, exportCsv: false, sso: false },
  limits: { rpm: 60, seats: 5 },
  branding: { name: "Acme Cloud", color: "#336699" },
};

export function createConfigStore(overrides = {}) {
  const cache = new Map();

  function tenantConfig(tenant) {
    const hit = cache.get(tenant);
    if (hit) return hit;
    const o = overrides[tenant] || {};
    const merged = structuredClone(DEFAULTS);
    merged.features = { ...merged.features, ...o.features };
    merged.limits = { ...merged.limits, ...o.limits };
    merged.branding = { ...merged.branding, ...o.branding };
    cache.set(tenant, merged);
    return merged;
  }

  return { tenantConfig };
}
