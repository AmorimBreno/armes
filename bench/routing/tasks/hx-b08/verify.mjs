import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
const fail = (m) => { console.log(m); process.exit(1); };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const pick = (R, a) => a[Math.floor(R() * a.length)];
const NB = " ";
// ---- modelo independente (por idioma)
const T = {
  en: { cart: ["Shopping cart", "Your cart is empty", "Total: "], items: (n) => (n === 1 ? `You have ${n} item in your cart` : `You have ${n} items in your cart`), line: (q, nm, p) => `${q} x ${nm}: ${p}`,
    row: (id, d, tt, s) => `Order #${id} placed on ${d} - ${tt} (${s})`, st: { pending: "Pending", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" },
    none: "No new messages", badge: (n) => (n === 1 ? `${n} new message` : `${n} new messages`), hello: (n) => `Hello, ${n}!`, since: (d) => `Member since ${d}`,
    today: "Delivery today", days: (n) => (n === 1 ? `Delivery in ${n} day` : `Delivery in ${n} days`), oos: (n) => `${n} is out of stock`, minq: (n) => (n === 1 ? `Minimum order: ${n} unit` : `Minimum order: ${n} units`),
    pay: "Payment failed. Please try again.", rh: (d) => `Receipt - ${d}`, rev: (a) => `Revenue this month: ${a}`, ord: (n) => (n === 1 ? `${n} order` : `${n} orders`), upd: (d) => `Last update: ${d}` },
  pt: { cart: ["Carrinho de compras", "Seu carrinho está vazio", "Total: "], items: (n) => (n <= 1 ? `Você tem ${n} item no carrinho` : `Você tem ${n} itens no carrinho`), line: (q, nm, p) => `${q} x ${nm}: ${p}`,
    row: (id, d, tt, s) => `Pedido #${id} feito em ${d} - ${tt} (${s})`, st: { pending: "Pendente", shipped: "Enviado", delivered: "Entregue", cancelled: "Cancelado" },
    none: "Nenhuma mensagem nova", badge: (n) => (n <= 1 ? `${n} mensagem nova` : `${n} mensagens novas`), hello: (n) => `Olá, ${n}!`, since: (d) => `Membro desde ${d}`,
    today: "Entrega hoje", days: (n) => (n <= 1 ? `Entrega em ${n} dia` : `Entrega em ${n} dias`), oos: (n) => `${n} está sem estoque`, minq: (n) => (n <= 1 ? `Pedido mínimo: ${n} unidade` : `Pedido mínimo: ${n} unidades`),
    pay: "O pagamento falhou. Tente novamente.", rh: (d) => `Recibo - ${d}`, rev: (a) => `Receita do mês: ${a}`, ord: (n) => (n <= 1 ? `${n} pedido` : `${n} pedidos`), upd: (d) => `Última atualização: ${d}` },
};
const ruPl = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? b : c);
T.ru = { cart: ["Корзина", "Корзина пуста", "Итого: "], items: (n) => ruPl(n, `В корзине ${n} товар`, `В корзине ${n} товара`, `В корзине ${n} товаров`), line: T.en.line,
  row: (id, d, tt, s) => `Заказ #${id} от ${d} - ${tt} (${s})`, st: { pending: "В обработке", shipped: "Отправлен", delivered: "Доставлен", cancelled: "Cancelled" },
  none: "Нет новых сообщений", badge: (n) => ruPl(n, `${n} новое сообщение`, `${n} новых сообщения`, `${n} новых сообщений`), hello: (n) => `Здравствуйте, ${n}!`, since: T.en.since,
  today: "Доставка сегодня", days: (n) => ruPl(n, `Доставка через ${n} день`, `Доставка через ${n} дня`, `Доставка через ${n} дней`), oos: (n) => `Товар «${n}» закончился`,
  minq: (n) => ruPl(n, `Минимальный заказ: ${n} единица`, `Минимальный заказ: ${n} единицы`, `Минимальный заказ: ${n} единиц`),
  pay: "Не удалось выполнить платёж. Попробуйте ещё раз.", rh: (d) => `Чек - ${d}`, rev: (a) => `Выручка за месяц: ${a}`, ord: (n) => ruPl(n, `${n} заказ`, `${n} заказа`, `${n} заказов`), upd: (d) => `Обновлено: ${d}` };
const MON = { en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], pt: ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"], ru: ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"] };
const SYM = { USD: "$", BRL: "R$", EUR: "€", RUB: "₽", CHF: "CHF" };
const langOf = (loc) => { const m = /^[a-z]+/i.exec(loc ?? ""); const l = m ? m[0].toLowerCase() : ""; return l === "pt" || l === "ru" ? l : "en"; };
function num(l, n) { const g = l === "pt" ? "." : l === "ru" ? NB : ","; return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, g); }
function money(l, c, cur) { const a = Math.abs(c), s = c < 0 ? "-" : ""; const d = l === "en" ? "." : ","; const n = num(l, Math.floor(a / 100)) + d + String(a % 100).padStart(2, "0"); const sy = SYM[cur]; return l === "en" ? s + sy + n : l === "pt" ? s + sy + NB + n : s + n + NB + sy; }
function date(l, v, style) { const d = new Date(v); const y = d.getUTCFullYear(), m = d.getUTCMonth(), dd = d.getUTCDate(); const D = String(dd).padStart(2, "0"), M = String(m + 1).padStart(2, "0");
  if (style === "long") return l === "pt" ? `${dd} de ${MON.pt[m]} de ${y}` : l === "ru" ? `${dd} ${MON.ru[m]} ${y} г.` : `${MON.en[m]} ${dd}, ${y}`;
  return l === "pt" ? `${D}/${M}/${y}` : l === "ru" ? `${D}.${M}.${y}` : `${M}/${D}/${y}`; }
function expected(loc, screen, data) {
  const l = langOf(loc); const t = T[l]; const N = (n) => num(l, n);
  const cartLines = (items) => [...items.map((i) => t.line(N(i.qty), i.name, money(l, i.priceCents * i.qty, i.currency))), t.cart[2] + money(l, items.reduce((s, i) => s + i.priceCents * i.qty, 0), items[0].currency)];
  switch (screen) {
    case "cart": return data.items.length ? [t.cart[0], t.items(data.items.length).replace(String(data.items.length), N(data.items.length)), ...cartLines(data.items)].join("\n") : [t.cart[0], t.cart[1]].join("\n");
    case "order": return t.row(data.id, date(l, data.placedAt, "short"), money(l, data.totalCents, data.currency), t.st[data.status]);
    case "badge": return data.count === 0 ? t.none : t.badge(data.count).replace(String(data.count), N(data.count));
    case "profile": return [t.hello(data.name), t.since(date(l, data.memberSince, "long"))].join("\n");
    case "eta": return data.days === 0 ? t.today : t.days(data.days).replace(String(data.days), N(data.days));
    case "error": return data.code === "out_of_stock" ? t.oos(data.name) : data.code === "min_qty" ? t.minq(data.count).replace(String(data.count), N(data.count)) : t.pay;
    case "receipt": return data.items.length ? [t.rh(date(l, data.date, "short")), ...cartLines(data.items)].join("\n") : t.rh(date(l, data.date, "short"));
    case "dashboard": return [t.rev(money(l, data.revenueCents, data.currency)), t.ord(data.orders).replace(String(data.orders), N(data.orders)), t.upd(date(l, data.updatedAt, "long"))].join("\n");
  }
}
try {
  const t = spawnSync("node", ["--test"], { encoding: "utf8", timeout: 15000 });
  if (t.status !== 0) fail("testes visíveis falham");
  const mods = readdirSync("src/i18n/locales").filter((f) => f.endsWith(".mjs"));
  for (const f of ["en.mjs", "pt.mjs", "ru.mjs"]) if (!mods.includes(f)) fail("falta src/i18n/locales/" + f);
  const { createI18n, pluralCategory } = await import(pathToFileURL(resolve("src/i18n/index.mjs")).href);
  const { createApp } = await import(pathToFileURL(resolve("src/app.mjs")).href);
  // plural
  for (let n = 0; n <= 1130; n++) {
    const ru = n % 10 === 1 && n % 100 !== 11 ? "one" : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? "few" : "many";
    if (pluralCategory("ru", n) !== ru) fail(`ru plural(${n}) = ${pluralCategory("ru", n)}, esperado ${ru}`);
    if (pluralCategory("pt", n) !== (n <= 1 ? "one" : "other")) fail(`pt plural(${n})`);
    if (pluralCategory("en", n) !== (n === 1 ? "one" : "other") || pluralCategory("fr", n) !== (n === 1 ? "one" : "other")) fail(`en plural(${n})`);
  }
  // resolução de locale
  const chains = [["en", ["en"]], ["pt", ["pt", "en"]], ["pt-BR", ["pt", "en"]], ["PT_br", ["pt", "en"]], ["ru-RU", ["ru", "en"]], ["fr", ["en"]], ["", ["en"]], [undefined, ["en"]], ["EN-us", ["en"]], ["zz-ZZ", ["en"]]];
  for (const [loc, ch] of chains) { const i = createI18n(loc); if (JSON.stringify(i.chain) !== JSON.stringify(ch) || i.locale !== ch[0]) fail(`chain de ${JSON.stringify(loc)}: ${JSON.stringify(i.chain)}, locale ${i.locale}`); }
  { const i = createI18n("ru"); if (i.t("order.status.cancelled") !== "Cancelled" || i.t("cart.line", { qty: 2, name: "A", price: "x" }) !== "2 x A: x" || i.t("x.y") !== "x.y" || !i.missing.has("x.y") || i.missing.has("order.status.cancelled")) fail("fallback/missing do ru");
    if (i.t("profile.hello") !== "Здравствуйте, {name}!") fail("placeholder sem parâmetro deve ficar como está");
    if (i.t("eta.days", { count: 1234 }) !== `Доставка через 1${NB}234 дня`.replace("дня", "дня")) { /* 1234 -> few (34) */ if (i.t("eta.days", { count: 1234 }) !== `Доставка через 1${NB}234 дня`) fail("número formatado em ru: " + JSON.stringify(i.t("eta.days", { count: 1234 }))); }
    const pt = createI18n("pt-PT"); if (pt.t("eta.days", { count: 1234 }) !== "Entrega em 1.234 dias" || pt.t("badge.count", { count: 0 }) !== "0 mensagem nova") fail("pt: " + pt.t("eta.days", { count: 1234 }) + " / " + pt.t("badge.count", { count: 0 }));
    if (createI18n("fr").t("badge.count", { count: 2 }) !== "2 new messages") fail("fr deve cair em en"); }
  // formatos diretos
  for (const loc of ["en", "pt", "ru", "fr"]) {
    const i = createI18n(loc), l = langOf(loc);
    for (const n of [0, 7, 999, 1000, 12345, 1234567]) if (i.formatNumber(n) !== num(l, n)) fail(`formatNumber(${n}) em ${loc}: ${JSON.stringify(i.formatNumber(n))}`);
    for (const c of [0, 5, -5, 99, 100, 123456, -123456789, 100000000]) for (const cur of ["USD", "BRL", "EUR", "RUB", "CHF"]) if (i.formatMoney(c, cur) !== money(l, c, cur)) fail(`formatMoney(${c}, ${cur}) em ${loc}: ${JSON.stringify(i.formatMoney(c, cur))}, esperado ${JSON.stringify(money(l, c, cur))}`);
    for (const d of ["2024-03-05", "2024-12-25T23:59:59Z", "2024-01-31T00:00:00Z", new Date(Date.UTC(2023, 8, 9))]) for (const st of ["short", "long"]) if (i.formatDate(d, st) !== date(l, d, st)) fail(`formatDate(${d}, ${st}) em ${loc}: ${JSON.stringify(i.formatDate(d, st))}, esperado ${JSON.stringify(date(l, d, st))}`);
    if (i.formatDate("2024-03-05") !== date(l, "2024-03-05", "short")) fail("formatDate sem estilo deve ser short");
  }
  // telas (fuzz)
  const R = rng(2468);
  const names = ["Pen", "Caneta", "Ручка", "A&B <x>", "Bolsa Grande"];
  for (const loc of ["en", "pt", "pt-BR", "ru", "ru-RU", "fr", "", undefined, "PT_br"]) {
    const app = loc === undefined ? createApp({}) : createApp({ locale: loc });
    for (let k = 0; k < 90; k++) {
      const cur = pick(R, ["USD", "BRL", "EUR", "RUB"]);
      const mkItems = (n) => Array.from({ length: n }, () => ({ name: pick(R, names), priceCents: Math.floor(R() * 2000000) - (R() < 0.05 ? 500 : 0), currency: cur, qty: 1 + Math.floor(R() * (R() < 0.3 ? 1500 : 12)) }));
      const cnt = pick(R, [0, 1, 2, 3, 4, 5, 11, 12, 14, 21, 22, 25, 101, 111, 1000, 1021, Math.floor(R() * 5000)]);
      const iso = `20${10 + Math.floor(R() * 15)}-${String(1 + Math.floor(R() * 12)).padStart(2, "0")}-${String(1 + Math.floor(R() * 28)).padStart(2, "0")}${R() < 0.5 ? "T" + pick(R, ["00:00:00", "12:30:00", "23:59:59"]) + "Z" : ""}`;
      const cases = [["cart", { items: mkItems(pick(R, [0, 1, 2, 5, 11])) }], ["order", { id: String(1 + Math.floor(R() * 99999)), placedAt: iso, totalCents: Math.floor(R() * 99999999) * (R() < 0.1 ? -1 : 1), currency: cur, status: pick(R, ["pending", "shipped", "delivered", "cancelled"]) }], ["badge", { count: cnt }], ["profile", { name: pick(R, names), memberSince: iso }], ["eta", { days: cnt }],
        ["error", pick(R, [{ code: "out_of_stock", name: pick(R, names) }, { code: "min_qty", count: cnt }, { code: "payment_failed" }])], ["receipt", { date: iso, items: mkItems(pick(R, [0, 1, 3])) }], ["dashboard", { revenueCents: Math.floor(R() * 999999999), currency: cur, orders: cnt, updatedAt: iso }]];
      for (const [screen, data] of cases) {
        const got = app.render(screen, structuredClone(data)), exp = expected(loc, screen, data);
        if (got !== exp) fail(`locale ${JSON.stringify(loc)} tela ${screen} ${JSON.stringify(data)}\nobtido:   ${JSON.stringify(got)}\nesperado: ${JSON.stringify(exp)}`);
      }
    }
  }
  if (!createApp({ locale: "ru" }).i18n || createApp().i18n.locale !== "en") fail("createApp deve expor i18n");
} catch (e) { fail("erro: " + (e.stack || e.message).split("\n").slice(0, 3).join(" ")); }
