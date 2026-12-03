import { TaxPolicy } from "./base.mjs";

export class ExemptTax extends TaxPolicy {
  init() { this.effective = 0; }
}
