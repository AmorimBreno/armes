const halfUp = (num, den) => Math.floor((2 * num + den) / (2 * den));

/** Aplica cupons em ordem. Devolve [{ code, cents }] só com desconto > 0 e o subtotal final. */
export function applyCoupons(lines, subtotal, coupons) {
  const seen = new Set();
  const out = [];
  let cur = subtotal;
  for (const c of coupons) {
    if (seen.has(c.code)) continue;
    seen.add(c.code);
    if (!["percent", "fixed", "bogo"].includes(c.type)) throw new RangeError(`cupom desconhecido: ${c.type}`);
    if (!Number.isInteger(c.value) || c.value < 0) throw new RangeError("valor de cupom inválido");
    if (c.type === "percent" && (c.value < 1 || c.value > 100)) throw new RangeError("percentual inválido");
    if (c.type === "bogo" && !c.sku) throw new RangeError("bogo exige sku");
    if (c.minSubtotalCents !== undefined && cur < c.minSubtotalCents) continue;
    let d = 0;
    if (c.type === "percent") {
      const base = c.sku ? lines.filter((l) => l.sku === c.sku).reduce((s, l) => s + l.totalCents, 0) : cur;
      d = halfUp(base * c.value, 100);
    } else if (c.type === "fixed") d = c.value;
    else {
      const l = lines.find((x) => x.sku === c.sku);
      d = l ? Math.floor(l.qty / 2) * l.unitCents : 0;
    }
    d = Math.min(d, cur);
    if (d > 0) { out.push({ code: c.code, cents: d }); cur -= d; }
  }
  return { discounts: out, remaining: cur };
}
