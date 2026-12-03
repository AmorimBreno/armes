const DEFAULT_RATE = 0.05;

export class TaxPolicy {
  constructor() {
    this.init();
  }
  init() {
    this.effective = this.rate ?? DEFAULT_RATE;
  }
  compute(baseCents) {
    return Math.round(baseCents * this.effective);
  }
}
