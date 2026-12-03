import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/app.mjs";
import { Emitter } from "../src/emitter.mjs";
import { compose } from "../src/compose.mjs";
import { Router } from "../src/router.mjs";
import { logger } from "../src/middleware/logger.mjs";
import { auth } from "../src/middleware/auth.mjs";
import { timing } from "../src/middleware/timing.mjs";

test("onion order", async () => {
  const t = [];
  const run = compose([
    async (c, n) => { t.push("a1"); await n(); t.push("a2"); },
    async (c, n) => { t.push("b1"); await n(); t.push("b2"); },
  ]);
  await run({});
  assert.deepEqual(t, ["a1", "b1", "b2", "a2"]);
});

test("emitter basics", () => {
  const e = new Emitter();
  const t = [];
  e.on("x", () => t.push(1));
  e.once("x", () => t.push(2));
  e.emit("x");
  e.emit("x");
  assert.deepEqual(t, [1, 2, 1]);
});

test("router + app", async () => {
  const app = createApp();
  const log = [];
  app.use(logger(log));
  const api = new Router();
  api.get("/hello/:name", async (ctx) => { ctx.status = 200; ctx.body = { hi: ctx.params.name }; });
  app.use("/api", api);
  const r = await app.handle({ method: "GET", path: "/api/hello/ana" });
  assert.deepEqual(r.body, { hi: "ana" });
  assert.deepEqual(log, ["GET /api/hello/ana 200"]);
});

test("auth and timing", async () => {
  const app = createApp();
  let t = 0;
  app.use(timing({ now: () => t }));
  app.use(auth({ verify: async (tok) => (tok === "ok" ? { id: 1 } : null) }));
  app.get("/me", async (ctx) => { t += 7; ctx.status = 200; ctx.body = ctx.state.user; });
  const r = await app.handle({ method: "GET", path: "/me", headers: { authorization: "Bearer ok" } });
  assert.equal(r.status, 200);
  assert.equal(r.headers["x-response-time"], "7ms");
  const u = await app.handle({ method: "GET", path: "/me", headers: {} });
  assert.equal(u.status, 401);
});
