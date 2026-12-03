// registra `METODO caminho-original status` quando a cadeia a jusante termina
export function logger(sink) {
  return async (ctx, next) => {
    try {
      await next();
      sink.push(`${ctx.method} ${ctx.req.path} ${ctx.status}`);
    } catch (err) {
      sink.push(`${ctx.method} ${ctx.req.path} ${err.status ?? 500}`);
      throw err;
    }
  };
}
