export const CURRENCIES = {
  BRL: { exp: 2, symbol: "R$" },
};

export function formatMoney(minor) {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const inteiro = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-" : ""}R$ ${inteiro},${String(abs % 100).padStart(2, "0")}`;
}
