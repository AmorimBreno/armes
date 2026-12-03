import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { paginate } = await import(pathToFileURL(process.cwd() + "/src/paginate.mjs"));
const items = Array.from({ length: 25 }, (_, i) => i + 1);
await t("p1", () => assert.deepEqual(paginate(items, 1, 10).items, items.slice(0, 10)));
await t("p2", () => assert.deepEqual(paginate(items, 2, 10).items, items.slice(10, 20)));
await t("p3 parcial", () => assert.deepEqual(paginate(items, 3, 10).items, [21, 22, 23, 24, 25]));
await t("p4 vazia", () => assert.deepEqual(paginate(items, 4, 10).items, []));
await t("total 25/10", () => assert.equal(paginate(items, 1, 10).totalPages, 3));
await t("total exato", () => assert.equal(paginate(items.slice(0, 20), 1, 10).totalPages, 2));
await t("total vazio", () => assert.equal(paginate([], 1, 10).totalPages, 0));
await t("page eco", () => assert.equal(paginate(items, 2, 5).page, 2));
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
