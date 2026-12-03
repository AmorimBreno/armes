import { EXPONENT, isCurrency } from "./currency.mjs";

export class Money {
  #amount;
  #currency;

  constructor(amount, currency) {
    if (!Number.isSafeInteger(amount)) throw new RangeError("amount deve ser inteiro seguro");
    if (!isCurrency(currency)) throw new RangeError("moeda desconhecida: " + currency);
    this.#amount = amount;
    this.#currency = currency;
    Object.freeze(this);
  }

  static of(amount, currency) {
    return new Money(amount, currency);
  }

  // `value`: número ou string decimal em unidade maior; no máximo EXPONENT[currency] casas decimais
  static fromDecimal(value, currency) {
    if (!isCurrency(currency)) throw new RangeError("moeda desconhecida: " + currency);
    const s = typeof value === "number" ? String(value) : value;
    const m = typeof s === "string" ? /^(\d+)(?:\.(\d+))?$/.exec(s) : null;
    const exp = EXPONENT[currency];
    if (!m || (m[2] ?? "").length > exp) throw new RangeError("valor decimal inválido: " + value);
    const minor = Number(m[1] + (m[2] ?? "").padEnd(exp, "0"));
    return new Money(minor, currency);
  }

  get amount() { return this.#amount; }
  get currency() { return this.#currency; }

  add(o) {
    if (o.currency !== this.#currency) throw new TypeError("moedas diferentes");
    return new Money(this.#amount + o.amount, this.#currency);
  }

  subtract(o) {
    if (o.currency !== this.#currency) throw new TypeError("moedas diferentes");
    return new Money(this.#amount - o.amount, this.#currency);
  }

  times(n) {
    if (!Number.isInteger(n)) throw new TypeError("fator deve ser inteiro");
    return new Money(this.#amount * n, this.#currency);
  }

  equals(o) {
    return o instanceof Money && o.amount === this.#amount && o.currency === this.#currency;
  }

  toDecimalString() {
    const exp = EXPONENT[this.#currency];
    const neg = this.#amount < 0;
    const digits = String(Math.abs(this.#amount)).padStart(exp + 1, "0");
    const int = digits.slice(0, digits.length - exp);
    const frac = digits.slice(digits.length - exp);
    return (neg ? "-" : "") + int + (exp ? "." + frac : "");
  }

  toNumber() {
    return Number(this.toDecimalString());
  }

  toJSON() {
    return { amount: this.#amount, currency: this.#currency };
  }
}
