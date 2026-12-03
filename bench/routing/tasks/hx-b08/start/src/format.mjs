const SYMBOLS = { USD: "$", BRL: "R$", EUR: "€", RUB: "₽" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function formatNumber(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatMoney(cents, currency = "USD") {
  const abs = Math.abs(cents);
  const whole = formatNumber(Math.floor(abs / 100));
  return (cents < 0 ? "-" : "") + (SYMBOLS[currency] ?? currency) + whole + "." + String(abs % 100).padStart(2, "0");
}

export function formatDate(date, style = "short") {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  if (style === "long") return `${MONTHS[m]} ${day}, ${y}`;
  return `${String(m + 1).padStart(2, "0")}/${String(day).padStart(2, "0")}/${y}`;
}
