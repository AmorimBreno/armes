export const toCents = (reais) => Math.round(reais * 100);
export const formatBRL = (cents) => "R$ " + (cents / 100).toFixed(2).replace(".", ",");

export const clampCents = (cents, min, max) => Math.min(Math.max(cents, min), max);
export const isValidCents = (n) => Number.isSafeInteger(n) && n >= 0;
