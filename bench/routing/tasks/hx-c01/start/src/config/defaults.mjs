export default {
  logLevel: "info",
  http: { timeoutMs: 5000, retries: 3, backoffMs: 200 },
  features: { cache: false, compression: true },
  tags: ["base"],
};
