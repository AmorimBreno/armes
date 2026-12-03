import en from "./locales/en.mjs";
import pt from "./locales/pt.mjs";
import ru from "./locales/ru.mjs";
import { pluralCategory } from "./plural.mjs";
import * as F from "./formats.mjs";

export { pluralCategory };
const CATALOGS = { en, pt, ru };

function languageOf(locale) {
  const m = /^[a-zA-Z]+/.exec(typeof locale === "string" ? locale.trim() : "");
  return m ? m[0].toLowerCase() : "";
}

export function createI18n(locale) {
  const lang = languageOf(locale);
  const chain = lang !== "en" && Object.hasOwn(CATALOGS, lang) ? [lang, "en"] : ["en"];
  const missing = new Set();
  const rendering = chain[0];
  const formatNumber = (n) => F.formatNumber(rendering, n);

  function t(key, params = {}) {
    let entry, from;
    for (const l of chain) {
      if (Object.hasOwn(CATALOGS[l], key)) { entry = CATALOGS[l][key]; from = l; break; }
    }
    if (entry === undefined) { missing.add(key); return key; }
    if (typeof entry === "object") {
      const cat = pluralCategory(from, params.count);
      entry = entry[cat] ?? entry.other;
    }
    return entry.replace(/\{(\w+)\}/g, (whole, name) => {
      if (!Object.hasOwn(params, name) || params[name] === undefined) return whole;
      const v = params[name];
      return typeof v === "number" ? formatNumber(v) : String(v);
    });
  }

  return {
    locale: rendering,
    chain,
    t,
    missing,
    formatNumber,
    formatMoney: (cents, currency) => F.formatMoney(rendering, cents, currency),
    formatDate: (date, style = "short") => F.formatDate(rendering, date, style),
  };
}
