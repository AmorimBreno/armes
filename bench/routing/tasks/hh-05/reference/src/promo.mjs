import validate from "./rules/validate.mjs";
import volume from "./rules/volume.mjs";
import tier from "./rules/tier.mjs";
import { evaluateCoupon, normalizeCoupon } from "./rules/coupon.mjs";

// Estimativa de economia do cupom para a tela do carrinho. Não consome número de nota nem lança.
export function describeCoupon(order) {
  const code = normalizeCoupon(order);
  if (!code) return { code: null, applies: false, cents: 0, reason: "none" };
  const ctx = { order };
  try {
    validate.apply(ctx);
  } catch {
    return { code, applies: false, cents: 0, reason: "invalid_order" };
  }
  volume.apply(ctx);
  tier.apply(ctx);
  const res = evaluateCoupon(code, ctx);
  const out = { code, applies: res.applies, cents: res.cents };
  if (res.freeShipping) out.freeShipping = true;
  out.reason = res.reason;
  return out;
}
