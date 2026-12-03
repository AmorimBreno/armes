import { BrTax } from "./br.mjs";
import { ExemptTax } from "./exempt.mjs";

const EXEMPT_STATES = new Set(["AM"]);

export function taxFor(customer) {
  return EXEMPT_STATES.has(customer.state) ? new ExemptTax() : new BrTax();
}
