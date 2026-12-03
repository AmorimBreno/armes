export async function withRetry(fn, cfg) {
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= cfg.retries) throw err;
      await new Promise((r) => setTimeout(r, cfg.backoffMs * 2 ** attempt));
      attempt++;
    }
  }
}
