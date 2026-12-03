export function cors({ origin = "*" } = {}) {
  return async (ctx, next) => {
    ctx.res.headers["access-control-allow-origin"] = origin;
    if (ctx.method === "OPTIONS") {
      ctx.status = 204;
      ctx.body = null;
      return;
    }
    await next();
  };
}
