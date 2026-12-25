import { shippingFor } from "../frete/shipping.js";

/** Soma o carrinho no servidor. O cupom entra antes do frete. */
export function closeOrder({ items, coupon = 0 }) {
  const gross = items.reduce((sum, i) => sum + i.price * i.qty, 0);
  const subtotal = Math.max(0, gross - coupon);
  const shipping = shippingFor(subtotal);
  return { subtotal, shipping, total: subtotal + shipping };
}
