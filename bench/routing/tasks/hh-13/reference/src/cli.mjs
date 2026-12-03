function money(m, locale) {
  const text = m.toDecimalString();
  return `${m.currency} ${locale === "pt-BR" ? text.replace(".", ",") : text}`;
}

export function renderProduct(p, locale = "pt-BR") {
  const stock = locale === "pt-BR" ? "estoque" : "stock";
  return `${p.id}  ${p.name}  ${money(p.price, locale)}  (${stock}: ${p.stock})`;
}

export function renderOrder(o, locale = "pt-BR") {
  const pt = locale === "pt-BR";
  const out = o.lines.map((l) => `${l.qty} x ${l.name}  ${money(l.unitPrice, locale)} = ${money(l.total, locale)}`);
  out.push(`Subtotal: ${money(o.subtotal, locale)}`);
  if (o.discount.amount > 0) out.push(`${pt ? "Desconto" : "Discount"}: ${money(o.discount, locale)}`);
  out.push(`Total: ${money(o.total, locale)}`);
  return out.join("\n");
}
