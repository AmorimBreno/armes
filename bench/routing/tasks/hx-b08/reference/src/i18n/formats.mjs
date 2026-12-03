const NBSP = " ";
const SYMBOLS = { USD: "$", BRL: "R$", EUR: "€", RUB: "₽" };
const SEPS = { en: { group: ",", dec: "." }, pt: { group: ".", dec: "," }, ru: { group: NBSP, dec: "," } };
const MONTHS = {
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  pt: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
  ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
};

const seps = (lang) => SEPS[lang] ?? SEPS.en;

export function formatNumber(lang, n) {
  const neg = n < 0;
  const body = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, seps(lang).group);
  return (neg ? "-" : "") + body;
}

export function formatMoney(lang, cents, currency) {
  const abs = Math.abs(cents);
  const num = formatNumber(lang, Math.floor(abs / 100)) + seps(lang).dec + String(abs % 100).padStart(2, "0");
  const sym = SYMBOLS[currency] ?? currency;
  const sign = cents < 0 ? "-" : "";
  if (lang === "pt") return sign + sym + NBSP + num;
  if (lang === "ru") return sign + num + NBSP + sym;
  return sign + sym + num;
}

export function formatDate(lang, date, style = "short") {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const L = MONTHS[lang] ? lang : "en";
  if (style === "long") {
    if (L === "pt") return `${day} de ${MONTHS.pt[m]} de ${y}`;
    if (L === "ru") return `${day} ${MONTHS.ru[m]} ${y} г.`;
    return `${MONTHS.en[m]} ${day}, ${y}`;
  }
  const dd = String(day).padStart(2, "0"), mm = String(m + 1).padStart(2, "0");
  if (L === "pt") return `${dd}/${mm}/${y}`;
  if (L === "ru") return `${dd}.${mm}.${y}`;
  return `${mm}/${dd}/${y}`;
}
