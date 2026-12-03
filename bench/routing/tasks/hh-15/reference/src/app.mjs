import { Emitter } from "./emitter.mjs";
import { Router } from "./router.mjs";

export function createApp() {
  const events = new Emitter();
  const root = new Router();
  const app = {
    on: (e, f) => (events.on(e, f), app),
    once: (e, f) => (events.once(e, f), app),
    off: (e, f) => (events.off(e, f), app),
    emit: (e, ...a) => events.emit(e, ...a),
    use: (...a) => (root.use(...a), app),
    get: (p, ...h) => (root.get(p, ...h), app),
    post: (p, ...h) => (root.post(p, ...h), app),
    async handle(req) {
      const ctx = {
        app,
        req,
        method: req.method.toUpperCase(),
        path: req.path,
        baseUrl: "",
        params: {},
        headers: req.headers ?? {},
        query: req.query ?? {},
        state: {},
        status: 404,
        body: undefined,
        res: { headers: {} },
      };
      try {
        await events.emitAsync("request", ctx);
        await root.layer()(ctx, async () => {});
      } catch (err) {
        ctx.status = err.status ?? 500;
        ctx.body = { error: err.expose ? err.message : "internal_error" };
        try {
          events.emit("error", err, ctx);
        } catch {
          // listeners de erro não derrubam a resposta
        }
      }
      await events.emitAsync("response", ctx);
      return { status: ctx.status, headers: ctx.res.headers, body: ctx.body };
    },
  };
  return app;
}
