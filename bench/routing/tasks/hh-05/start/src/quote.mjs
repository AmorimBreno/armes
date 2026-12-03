// Cotação rápida do carrinho (não consome número de nota).
export function quoteItems(items) {
  let gross = 0;
  let discount = 0;
  const out = [];
  for (const it of items || []) {
    const g = it.qty * it.unitCents;
    let v = 0;
    if (it.qty > 50) v = Math.floor(g * 0.1);
    else if (it.qty > 10) v = Math.floor(g * 0.05);
    gross += g;
    discount += v;
    out.push({ sku: it.sku, gross: g, discount: v });
  }
  return { items: out, gross, discount, net: gross - discount };
}
