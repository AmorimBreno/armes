import { createConfig } from "./config.mjs";

export function createApp(overrides) {
  const cfg = createConfig(overrides);
  return {
    port: cfg.server.port,
    logLevel: cfg.logLevel,
    origins: cfg.server.cors.origins,
  };
}

export function addOrigin(app, origin) {
  app.origins.push(origin);
}
