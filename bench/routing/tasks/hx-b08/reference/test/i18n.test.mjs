import test from "node:test";
import assert from "node:assert/strict";
import { createI18n, pluralCategory } from "../src/i18n/index.mjs";
import { createApp } from "../src/app.mjs";

test("plural rules", () => {
  assert.deepEqual([0, 1, 2, 5, 11, 21, 22, 111, 112].map((n) => pluralCategory("ru", n)), ["many", "one", "few", "many", "many", "one", "few", "many", "many"]);
  assert.deepEqual([0, 1, 2].map((n) => pluralCategory("pt", n)), ["one", "one", "other"]);
  assert.deepEqual([0, 1, 2].map((n) => pluralCategory("en", n)), ["other", "one", "other"]);
});

test("fallback and chain", () => {
  const ru = createI18n("RU-ru");
  assert.deepEqual(ru.chain, ["ru", "en"]);
  assert.equal(ru.t("order.status.cancelled"), "Cancelled");
  assert.equal(ru.t("nope.key"), "nope.key");
  assert.ok(ru.missing.has("nope.key"));
  assert.deepEqual(createI18n("fr").chain, ["en"]);
});

test("formats", () => {
  assert.equal(createI18n("pt-BR").formatMoney(123456, "BRL"), "R$ 1.234,56");
  assert.equal(createI18n("ru").formatMoney(-5, "RUB"), "-0,05 ₽");
  assert.equal(createApp({ locale: "ru" }).render("badge", { count: 22 }), "22 новых сообщения");
});
