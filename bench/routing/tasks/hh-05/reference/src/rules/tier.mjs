import { TIER_RATES } from "../catalog.mjs";

export function tierDiscountCents(cust, amount) {
  let rate = TIER_RATES[cust.tier] || 0;
  if (cust.isCompany && cust.tier !== "gold") rate = 0;
  return rate > 0 ? Math.round(amount * rate) : 0;
}

export default {
  id: "tier",
  apply(ctx) {
    const d = tierDiscountCents(ctx.cust, ctx.running);
    if (d > 0) {
      ctx.discounts.push({ id: "tier", cents: d });
      ctx.running -= d;
    }
  },
};
