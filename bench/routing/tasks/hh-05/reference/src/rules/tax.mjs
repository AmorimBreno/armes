import { TAX_RATES, DEFAULT_TAX_RATE } from "../catalog.mjs";

export default {
  id: "tax",
  apply(ctx) {
    ctx.tax = 0;
    const { cust } = ctx;
    if (cust.taxExempt === true) return;
    const rate = TAX_RATES[String(cust.state || "").toUpperCase()] ?? DEFAULT_TAX_RATE;
    const base = cust.isCompany ? ctx.running : ctx.running + ctx.shipping;
    ctx.tax = Math.round(base * rate);
  },
};
