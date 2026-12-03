import { DEFAULTS } from "./config.mjs";
import { charge } from "./payments.mjs";

// Monta as opções de uma chamada para o gateway, escopadas ao tenant da requisição.
export function makeClientOptions(tenant, overrides = {}) {
  const opts = { ...DEFAULTS, ...overrides };
  if (tenant) opts.headers["x-tenant"] = tenant;
  return opts;
}

export function createClient(tenant) {
  const opts = makeClientOptions(tenant);
  return {
    opts,
    async post(path, body, extraHeaders = {}) {
      const req = { path, body, headers: { ...opts.headers, ...extraHeaders } };
      return charge(req);
    },
  };
}
