const DEFAULT_FREE_FROM = 19900;
const FLAT_RATE = 1800;

export function shippingFor(subtotal, env = process.env) {
  const freeFrom = Number(env.SHIPPING_FREE_FROM) || DEFAULT_FREE_FROM;
  return subtotal >= freeFrom ? 0 : FLAT_RATE;
}
