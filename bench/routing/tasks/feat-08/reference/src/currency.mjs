export const CURRENCIES = {
  BRL: { exp: 2, symbol: "R$" },
  USD: { exp: 2, symbol: "US$" },
  EUR: { exp: 2, symbol: "€" },
  JPY: { exp: 0, symbol: "¥" },
};

export function formatMoney(minor, code = "BRL") {
  const { exp, symbol } = CURRENCIES[code];
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const p = 10 ** exp;
  const inteiro = String(Math.floor(abs / p)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const frac = exp ? "," + String(abs % p).padStart(exp, "0") : "";
  return `${neg ? "-" : ""}${symbol} ${inteiro}${frac}`;
}

export function formatPlain(minor, code = "BRL") {
  const { exp } = CURRENCIES[code];
  const p = 10 ** exp;
  return exp ? `${Math.floor(minor / p)}.${String(minor % p).padStart(exp, "0")}` : String(minor);
}
