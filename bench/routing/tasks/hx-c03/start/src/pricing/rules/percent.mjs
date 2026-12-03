import { Rule } from "./base.mjs";
import { round } from "../../lib/money.mjs";

export class PercentRule extends Rule {
  pct = 0;
  applies() { return true; }
  discount(ctx) {
    if (!this.applies(ctx)) return 0;
    return round(ctx.runningCents * this.pct / 100);
  }
}
