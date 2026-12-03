import test from "node:test";
import assert from "node:assert/strict";
import { createApp, addOrigin } from "../src/app.mjs";

test("defaults", () => {
  const app = createApp();
  assert.equal(app.port, 3000);
  assert.equal(app.logLevel, "info");
});

test("override de porta", () => {
  const app = createApp({ server: { port: 8080 } });
  assert.equal(app.port, 8080);
  assert.deepEqual(app.origins, ["http://localhost"]);
});

test("addOrigin", () => {
  const app = createApp();
  addOrigin(app, "https://x.com");
  assert.deepEqual(app.origins, ["http://localhost", "https://x.com"]);
});

test("apps independentes", () => {
  createApp({ server: { port: 8080 } });
  assert.equal(createApp().port, 3000);
});
