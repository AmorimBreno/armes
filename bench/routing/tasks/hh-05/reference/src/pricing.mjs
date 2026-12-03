import { rules as defaultRules } from "./rules/index.mjs";
import { runPipeline } from "./pipeline.mjs";

export function createPricer({ rules = defaultRules } = {}) {
  let seq = 0;
  return {
    resetInvoiceCounter() {
      seq = 0;
    },
    priceOrder(order) {
      seq++;
      const invoice = "INV-" + String(seq).padStart(6, "0");
      const ctx = runPipeline(rules, order);
      return {
        invoice,
        lines: ctx.lines.map((l) => ({ sku: l.sku, qty: l.qty, gross: l.gross, volume: l.volume, net: l.net })),
        subtotal: ctx.subtotal,
        discounts: ctx.discounts,
        shipping: ctx.shipping,
        tax: ctx.tax,
        total: ctx.running + ctx.shipping + ctx.tax,
      };
    },
  };
}

const shared = createPricer();
export const priceOrder = (order) => shared.priceOrder(order);
export const resetInvoiceCounter = () => shared.resetInvoiceCounter();
