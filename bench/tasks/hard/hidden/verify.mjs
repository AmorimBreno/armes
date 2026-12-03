import { pathToFileURL } from "node:url";
import { resolve, join } from "node:path";
import { runCases, assert } from "../../../lib/mini.mjs";

export default async function verify(dir) {
  dir = resolve(dir);
  let lib = {};
  try { lib = await import(pathToFileURL(join(dir, "cron.mjs")).href + "?t=" + Date.now()); } catch {}
  const g = (n) => lib[n] ?? (() => { throw new Error(`export ${n} ausente`); });
  const parseCron = (...a) => g("parseCron")(...a), nextRun = (...a) => g("nextRun")(...a), nextRuns = (...a) => g("nextRuns")(...a), matches = (...a) => g("matches")(...a);
  const eq = assert.deepEqual, D = (s) => new Date(s), iso = (d) => d && d.toISOString();
  const syn = (e) => assert.throws(() => parseCron(e), SyntaxError);
  const C = [], t = (f, n, fn) => C.push([f, n, fn]);
  const rng = (a, b, k = 1) => Array.from({ length: Math.floor((b - a) / k) + 1 }, (_, i) => a + i * k);
  // parsing
  t("parse", "estrela", () => { const c = parseCron("* * * * *"); eq(c.minutes, rng(0, 59)); eq(c.hours, rng(0, 23)); eq(c.dom, rng(1, 31)); eq(c.months, rng(1, 12)); eq(c.dow, rng(0, 6)); });
  t("parse", "lista e intervalo", () => eq(parseCron("1,5-7,30 * * * *").minutes, [1, 5, 6, 7, 30]));
  t("parse", "passo estrela", () => eq(parseCron("*/15 * * * *").minutes, [0, 15, 30, 45]));
  t("parse", "passo intervalo", () => eq(parseCron("10-30/10 * * * *").minutes, [10, 20, 30]));
  t("parse", "passo a partir de a", () => eq(parseCron("5/20 * * * *").minutes, [5, 25, 45]));
  t("parse", "lista com passo", () => eq(parseCron("0,*/30 * * * *").minutes, [0, 30]));
  t("parse", "ordenado e unico", () => eq(parseCron("30,10,10,5-12 * * * *").minutes, [5, 6, 7, 8, 9, 10, 11, 12, 30]));
  t("parse", "nomes de mes", () => eq(parseCron("0 0 1 jan,MAR-may *").months, [1, 3, 4, 5]));
  t("parse", "nomes de dia", () => eq(parseCron("0 0 * * MON-FRI").dow, [1, 2, 3, 4, 5]));
  t("parse", "domingo 7", () => { eq(parseCron("0 0 * * 7").dow, [0]); eq(parseCron("0 0 * * 5-7").dow, [0, 5, 6]); eq(parseCron("0 0 * * 0,7").dow, [0]); });
  t("parse", "espacos", () => eq(parseCron("  5   4 *  * *  ").hours, [4]));
  t("parse", "domStar dowStar", () => { let c = parseCron("0 0 * * 1"); eq([c.domStar, c.dowStar], [true, false]); c = parseCron("0 0 */2 * *"); eq([c.domStar, c.dowStar], [true, true]); c = parseCron("0 0 1 * 1"); eq([c.domStar, c.dowStar], [false, false]); });
  t("parse", "atalhos", () => { eq(parseCron("@hourly").minutes, [0]); eq(parseCron("@hourly").hours.length, 24); eq(parseCron("@daily").hours, [0]); eq(parseCron("@MIDNIGHT").hours, [0]); eq(parseCron("@weekly").dow, [0]); eq(parseCron("@monthly").dom, [1]); eq(parseCron("@yearly").months, [1]); eq(parseCron("@annually").dom, [1]); });
  // invalid
  t("invalid", "campos demais ou de menos", () => { syn("* * * *"); syn("* * * * * *"); syn(""); });
  t("invalid", "fora da faixa", () => { syn("60 * * * *"); syn("* 24 * * *"); syn("* * 0 * *"); syn("* * 32 * *"); syn("* * * 13 *"); syn("* * * 0 *"); syn("* * * * 8"); });
  t("invalid", "passo", () => { syn("*/0 * * * *"); syn("*/x * * * *"); syn("*/ * * * *"); syn("*/5/2 * * * *"); syn("*/-1 * * * *"); });
  t("invalid", "intervalo", () => { syn("30-10 * * * *"); syn("1-2-3 * * * *"); syn("22-2 * * * *"); syn("- * * * *"); });
  t("invalid", "itens vazios", () => { syn("1,,2 * * * *"); syn(",1 * * * *"); syn("1, * * * *"); });
  t("invalid", "caracteres", () => { syn("a * * * *"); syn("? * * * *"); syn("1.5 * * * *"); syn("* * * foo *"); syn("* * * * xyz"); syn("@never"); });
  t("invalid", "nao string", () => assert.throws(() => parseCron(null), SyntaxError));
  // matches
  t("matches", "basico", () => { assert.equal(matches("15 10 * * *", D("2025-06-01T10:15:30Z")), true); assert.equal(matches("15 10 * * *", D("2025-06-01T10:16:00Z")), false); });
  t("matches", "segundos ignorados", () => assert.equal(matches("0 0 * * *", D("2025-06-01T00:00:59.999Z")), true));
  t("matches", "mes e dia", () => { assert.equal(matches("0 0 25 dec *", D("2025-12-25T00:00:00Z")), true); assert.equal(matches("0 0 25 dec *", D("2025-11-25T00:00:00Z")), false); });
  t("matches", "dow", () => { assert.equal(matches("0 0 * * 1", D("2025-03-10T00:00:00Z")), true); assert.equal(matches("0 0 * * 1", D("2025-03-11T00:00:00Z")), false); });
  t("matches", "OR dom/dow", () => { assert.equal(matches("0 0 13 * 5", D("2025-06-13T00:00:00Z")), true); assert.equal(matches("0 0 13 * 5", D("2025-06-20T00:00:00Z")), true); assert.equal(matches("0 0 13 * 5", D("2025-06-14T00:00:00Z")), false); assert.equal(matches("0 0 13 * 5", D("2025-06-13T00:00:00Z")), true); });
  t("matches", "AND quando um é estrela", () => { assert.equal(matches("0 0 */2 * 1", D("2025-03-10T00:00:00Z")), false); assert.equal(matches("0 0 */2 * 1", D("2025-03-11T00:00:00Z")), false); assert.equal(matches("0 0 */2 * 1", D("2025-03-17T00:00:00Z")), true); });
  // nextRun
  t("next", "estritamente depois", () => { eq(iso(nextRun("30 9 * * *", D("2025-03-10T09:30:00Z"))), "2025-03-11T09:30:00.000Z"); eq(iso(nextRun("30 9 * * *", D("2025-03-10T09:29:59.999Z"))), "2025-03-10T09:30:00.000Z"); });
  t("next", "mesmo dia mais tarde", () => eq(iso(nextRun("*/20 * * * *", D("2025-03-10T09:21:10Z"))), "2025-03-10T09:40:00.000Z"));
  t("next", "virada de hora e dia", () => { eq(iso(nextRun("0 0 * * *", D("2025-03-10T23:59:59Z"))), "2025-03-11T00:00:00.000Z"); eq(iso(nextRun("5 * * * *", D("2025-03-10T23:30:00Z"))), "2025-03-11T00:05:00.000Z"); });
  t("next", "virada de ano", () => eq(iso(nextRun("0 0 1 1 *", D("2025-06-15T12:00:00Z"))), "2026-01-01T00:00:00.000Z"));
  t("next", "dia 31 pula meses curtos", () => eq(nextRuns("0 0 31 * *", D("2025-01-31T00:00:00Z"), 4).map(iso), ["2025-03-31T00:00:00.000Z", "2025-05-31T00:00:00.000Z", "2025-07-31T00:00:00.000Z", "2025-08-31T00:00:00.000Z"]));
  t("next", "29 de fevereiro", () => { eq(iso(nextRun("0 0 29 2 *", D("2025-03-01T00:00:00Z"))), "2028-02-29T00:00:00.000Z"); eq(iso(nextRun("0 0 29 2 *", D("2096-03-01T00:00:00Z"))), "2104-02-29T00:00:00.000Z"); });
  t("next", "ano 2100 não é bissexto", () => eq(iso(nextRun("0 0 29 2 *", D("2097-01-01T00:00:00Z"))), "2104-02-29T00:00:00.000Z"));
  t("next", "nunca ocorre", () => { assert.equal(nextRun("0 0 31 2 *", D("2025-01-01T00:00:00Z")), null); assert.equal(nextRun("0 0 30 feb *", D("2025-01-01T00:00:00Z")), null); });
  t("next", "dow", () => eq(iso(nextRun("0 12 * * fri", D("2025-03-10T00:00:00Z"))), "2025-03-14T12:00:00.000Z"));
  t("next", "OR dom/dow (sexta 13)", () => eq(nextRuns("0 0 13 * fri", D("2025-01-01T00:00:00Z"), 4).map(iso), ["2025-01-03T00:00:00.000Z", "2025-01-10T00:00:00.000Z", "2025-01-13T00:00:00.000Z", "2025-01-17T00:00:00.000Z"]));
  t("next", "AND */n com dow concreto", () => { const r = nextRuns("0 0 */2 * mon", D("2025-03-01T00:00:00Z"), 2).map(iso); eq(r, ["2025-03-03T00:00:00.000Z", "2025-03-17T00:00:00.000Z"]); });
  t("next", "lista de horas e minutos", () => eq(nextRuns("0,30 9,17 * * *", D("2025-03-10T09:30:00Z"), 3).map(iso), ["2025-03-10T17:00:00.000Z", "2025-03-10T17:30:00.000Z", "2025-03-11T09:00:00.000Z"]));
  t("next", "mês restrito", () => eq(iso(nextRun("0 0 1 jun,dec *", D("2025-06-01T00:00:00Z"))), "2025-12-01T00:00:00.000Z"));
  t("next", "atalhos", () => { eq(iso(nextRun("@hourly", D("2025-03-10T09:00:00Z"))), "2025-03-10T10:00:00.000Z"); eq(iso(nextRun("@weekly", D("2025-03-10T00:00:00Z"))), "2025-03-16T00:00:00.000Z"); eq(iso(nextRun("@monthly", D("2025-03-10T00:00:00Z"))), "2025-04-01T00:00:00.000Z"); });
  t("next", "nextRuns sequência estrita", () => { const r = nextRuns("* * * * *", D("2025-03-10T09:00:30Z"), 3).map(iso); eq(r, ["2025-03-10T09:01:00.000Z", "2025-03-10T09:02:00.000Z", "2025-03-10T09:03:00.000Z"]); });
  t("next", "nextRuns zero e erro", () => { eq(nextRuns("* * * * *", D("2025-01-01T00:00:00Z"), 0), []); assert.throws(() => nextRuns("bad", D("2025-01-01T00:00:00Z"), 1), SyntaxError); });
  t("next", "desempenho", () => { const t0 = Date.now(); for (let i = 0; i < 60; i++) nextRun("0 0 29 2 *", D("2025-03-01T00:00:00Z")); assert.ok(Date.now() - t0 < 3000, "lento"); });
  t("next", "retorna Date novo e zera segundos", () => { const r = nextRun("* * * * *", D("2025-03-10T09:00:30.500Z")); assert.ok(r instanceof Date); eq([r.getUTCSeconds(), r.getUTCMilliseconds()], [0, 0]); });
  return runCases(C);
}
