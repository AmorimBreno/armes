// converte erros a jusante em resposta e emite "error" no app
export function errorBoundary() {
  return async (ctx, next) => {
    try {
      await next();
    } catch (err) {
      ctx.status = err.status ?? 500;
      ctx.body = { error: err.expose ? err.message : "internal_error" };
      ctx.app.emit("error", err, ctx);
    }
  };
}
