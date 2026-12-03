import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { renderGreeting } = await import(pathToFileURL(process.cwd() + "/src/render.mjs"));
await t("str 2", () => assert.equal(renderGreeting({ userId: "2" }), "Olá, Bruno!"));
await t("num 1", () => assert.equal(renderGreeting({ userId: 1 }), "Olá, Ana!"));
await t("str 3", () => assert.equal(renderGreeting({ userId: "3" }), "Olá, Carla!"));
await t("inexistente", () => assert.equal(renderGreeting({ userId: "99" }), "Olá, visitante!"));
await t("ausente", () => assert.equal(renderGreeting({}), "Olá, visitante!"));
await t("lixo", () => assert.equal(renderGreeting({ userId: "abc" }), "Olá, visitante!"));
await t("vazio nao vira 0", () => assert.equal(renderGreeting({ userId: "" }), "Olá, visitante!"));
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
