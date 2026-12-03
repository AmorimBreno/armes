// mede o tempo total da cadeia a jusante e expõe em x-response-time
export function timing({ now = () => performance.now() } = {}) {
  return async (ctx, next) => {
    const t0 = now();
    await next();
    ctx.res.headers["x-response-time"] = `${Math.round(now() - t0)}ms`;
  };
}
