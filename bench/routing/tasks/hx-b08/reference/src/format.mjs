import { createI18n } from "./i18n/index.mjs";

const en = createI18n("en");
export const formatNumber = en.formatNumber;
export const formatMoney = en.formatMoney;
export const formatDate = en.formatDate;
