import { config } from "./config.mjs";
import { getItem } from "./items.mjs";
import { round2 } from "./util.mjs";

export function unitPrice(sku, qty, tier = "retail") {
  const item = getItem(sku);
  if (!item) throw new Error(`unknown sku: ${sku}`);
  if (!(tier in config.tiers)) throw new Error(`unknown tier: ${tier}`);
  let pct = 0;
  for (const b of item.breaks) if (b.min <= qty) pct = b.pct;
  return round2(item.price * (1 - pct) * (1 - config.tiers[tier]));
}

export function quote(lines, { tier = "retail" } = {}) {
  let subtotal = 0;
  let tax = 0;
  const out = lines.map(({ sku, qty }) => {
    const unit = unitPrice(sku, qty, tier);
    const amount = round2(unit * qty);
    const lineTax = getItem(sku).taxable ? round2(amount * config.taxRate) : 0;
    subtotal += amount;
    tax += lineTax;
    return { sku, qty, unit, amount, tax: lineTax };
  });
  subtotal = round2(subtotal);
  tax = round2(tax);
  return { currency: config.currency, lines: out, subtotal, tax, total: round2(subtotal + tax) };
}
