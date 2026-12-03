import { PercentRule } from "./percent.mjs";

export class VipRule extends PercentRule {
  name = "vip";
  priority = 20;
  pct = 5;
  applies(ctx) { return ctx.customer.tier === "vip"; }
}
