import { percentOf, splitEven } from "./money.mjs";

export const discountFor = (subtotalCents, pct) => percentOf(subtotalCents, pct);
export const taxFor = (baseCents, rate) => percentOf(baseCents, rate);
export const totalFor = (subtotalCents, discountCents, taxCents) => subtotalCents - discountCents + taxCents;
export const splitInstallments = (totalCents, n) => splitEven(totalCents, n);
