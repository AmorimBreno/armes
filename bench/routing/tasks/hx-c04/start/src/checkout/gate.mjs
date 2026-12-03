import { isEnabled } from "../flags/index.mjs";

export function checkoutVariant(ctx) {
  return isEnabled("new_checkout", ctx) ? "v2" : "v1";
}
