import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const fails = [];
const t = async (n, f) => { try { await f(); } catch (e) { fails.push(n + ": " + String(e.message).split("\n")[0]); } };
const { parseDuration } = await import(pathToFileURL(process.cwd() + "/src/duration.mjs"));
const ok = [["1h30m", 5400000], ["2h15m10s", 8110000], ["45s", 45000], ["250ms", 250], ["1h 30m", 5400000], ["1.5h", 5400000], ["1m30s", 90000], ["90s", 90000], ["1m500ms", 60500], ["0s", 0], ["0.5s", 500]];
for (const [i, o] of ok) await t(i, () => assert.equal(parseDuration(i), o));
for (const bad of ["", "abc", "10x", "1h lixo", "30", "h", "1h30", "  "]) await t("throws " + JSON.stringify(bad), () => assert.throws(() => parseDuration(bad), Error));
if (fails.length) { console.log(fails.join("\n")); process.exit(1); }
