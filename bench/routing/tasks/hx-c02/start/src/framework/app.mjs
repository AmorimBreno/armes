import { Pipeline } from "./pipeline.mjs";
import { makeRes } from "./response.mjs";

export class App {
  pipeline = new Pipeline();
  routes = new Map();
  state = { config: { trustProxy: false, rateLimit: { max: 100, windowSec: 60 } } };

  use(fn, opts) { this.pipeline.add(fn, opts); return this; }
  route(method, path, handler) { this.routes.set(`${method} ${path}`, handler); return this; }

  async handle(req) {
    const res = makeRes();
    const stack = [...this.pipeline.ordered(), (r, s) => this.#dispatch(r, s)];
    let i = -1;
    const run = async (n) => {
      if (n <= i) throw new Error("next() called twice");
      i = n;
      const fn = stack[n];
      if (!fn) return;
      await fn(req, res, () => run(n + 1), this.state);
    };
    try { await run(0); } catch (err) { res.status = err.status ?? 500; res.body = { error: err.message }; }
    return res;
  }

  async #dispatch(req, res) {
    const h = this.routes.get(`${req.method} ${req.path}`);
    if (!h) { res.status = 404; return; }
    await h(req, res);
  }
}
