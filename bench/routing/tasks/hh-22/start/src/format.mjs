const SYMBOLS = { BRL: "R$", USD: "US$", EUR: "€" };

export function money(cents, currency = "BRL") {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const frac = String(abs % 100).padStart(2, "0");
  return `${sign}${SYMBOLS[currency] ?? currency} ${whole},${frac}`;
}
