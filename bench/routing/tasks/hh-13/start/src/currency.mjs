// casas decimais (expoente da unidade menor) por moeda
export const EXPONENT = { BRL: 2, USD: 2, EUR: 2, JPY: 0, KWD: 3 };

export function isCurrency(c) {
  return typeof c === "string" && Object.hasOwn(EXPONENT, c);
}
