import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { createApp, addOrigin } = await import(pathToFileURL(process.cwd() + "/src/app.mjs"));
const { createConfig } = await import(pathToFileURL(process.cwd() + "/src/config.mjs"));
await t("porta não vaza", () => { createApp({ server: { port: 8080 } }); assert.equal(createApp().port, 3000); });
await t("logLevel não vaza", () => { createApp({ logLevel: "debug" }); assert.equal(createApp().logLevel, "info"); });
await t("origins não vaza", () => { const a = createApp(); addOrigin(a, "https://a.com"); assert.deepEqual(createApp().origins, ["http://localhost"]); });
await t("origins override array", () => { const a = createApp({ server: { cors: { origins: ["https://z.com"] } } }); assert.deepEqual(a.origins, ["https://z.com"]); assert.deepEqual(createApp().origins, ["http://localhost"]); });
await t("merge profundo mantém cors", () => { const a = createApp({ server: { port: 1 } }); assert.deepEqual(a.origins, ["http://localhost"]); assert.equal(a.port, 1); });
await t("apps independentes", () => { const a = createApp(), b = createApp(); addOrigin(a, "x"); assert.deepEqual(b.origins, ["http://localhost"]); assert.notEqual(a.origins, b.origins); });
await t("override não mutado", () => { const o = { server: { port: 5 } }; createConfig(o); assert.deepEqual(o, { server: { port: 5 } }); });
await t("array do override copiado", () => { const arr = ["https://q.com"]; const a = createApp({ server: { cors: { origins: arr } } }); addOrigin(a, "https://r.com"); assert.deepEqual(arr, ["https://q.com"]); });
await t("createConfig independente", () => { const c1 = createConfig(); c1.server.cors.origins.push("p"); assert.deepEqual(createConfig().server.cors.origins, ["http://localhost"]); });
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
