export function buildHeaders(cfg) {
  return { "user-agent": cfg.userAgent, accept: "application/json" };
}
