import { Rule } from "./base.mjs";

// R$ 5,00 por unidade a partir da 3a unidade do mesmo SKU (apenas periféricos).
export class BulkRule extends Rule {
  name = "bulk";
  priority = 5;
  discount(ctx) {
    let total = 0;
    for (const l of ctx.lines) {
      if (l.category !== "periferico") continue;
      total += Math.max(0, l.qty - 2) * 500;
    }
    return total;
  }
}
