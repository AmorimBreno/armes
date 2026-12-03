import { EXPONENT } from "./currency.mjs";

function money(value, currency, locale) {
  const text = value.toFixed(2);
  return `${currency} ${locale === "pt-BR" ? text.replace(".", ",") : text}`;
}

export function renderProduct(p, locale = "pt-BR") {
  const stock = locale === "pt-BR" ? "estoque" : "stock";
  return `${p.id}  ${p.name}  ${money(p.price, p.currency, locale)}  (${stock}: ${p.stock})`;
}

export function renderOrder(o, locale = "pt-BR") {
  const pt = locale === "pt-BR";
  const out = o.lines.map((l) => `${l.qty} x ${l.name}  ${money(l.unitPrice, o.currency, locale)} = ${money(l.total, o.currency, locale)}`);
  out.push(`Subtotal: ${money(o.subtotal, o.currency, locale)}`);
  if (o.discount > 0) out.push(`${pt ? "Desconto" : "Discount"}: ${money(o.discount, o.currency, locale)}`);
  out.push(`Total: ${money(o.total, o.currency, locale)}`);
  return out.join("\n");
}

export { EXPONENT };
