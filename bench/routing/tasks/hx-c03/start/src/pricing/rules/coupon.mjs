import { PercentRule } from "./percent.mjs";

export class CouponRule extends PercentRule {
  name = "coupon";
  priority = 10;
  pct = 10;
  applies(ctx) { return ctx.order.coupon === "PRIMEIRA10"; }
}
