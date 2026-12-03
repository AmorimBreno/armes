# storefront-ui

Text rendering of the storefront screens. `node --test` runs the tests.

`createApp({ locale })` -> `{ i18n, render(screen, data) }`. Screens: `cart`, `order`, `badge`, `profile`, `eta`, `error`, `receipt`, `dashboard`.

Data shapes: `cart` `{items: [{name, priceCents, currency, qty}]}`; `order` `{id, placedAt, totalCents, currency, status}`; `badge` `{count}`; `profile` `{name, memberSince}`; `eta` `{days}`; `error` `{code, name?, count?}`; `receipt` `{date, items: [...as cart], currency}`; `dashboard` `{revenueCents, currency, orders, updatedAt}`. Dates are ISO strings (`2024-03-05` or `2024-03-05T10:00:00Z`) or `Date`, always read as UTC.

## i18n spec (what has to be built)

### Modules

- `src/i18n/index.mjs` exports `createI18n(locale)` and `pluralCategory(lang, n)`.
- `src/i18n/locales/en.mjs`, `pt.mjs`, `ru.mjs`: each has a default export, the catalog (flat object, dotted keys, value = string or plural object `{one, few, many, other}` with only the needed forms).
- `createI18n(locale)` returns `{ locale, chain, t(key, params), formatNumber(n), formatMoney(cents, currency), formatDate(date, style), missing }`.

### Locale resolution

Only the language subtag counts, case-insensitively (`pt-BR`, `PT_br`, `pt` -> `pt`). Supported: `en`, `pt`, `ru`. `chain` = `[lang, "en"]` for a supported non-English language, `["en"]` otherwise (unsupported language, empty, `undefined`). `locale` is the first element of `chain`.

### `t(key, params = {})`

1. Look the key up through `chain`; first catalog that has it wins. Not found anywhere: return the key itself and add it to the `missing` Set.
2. If the entry is a plural object: `params.count` selects the form with `pluralCategory(lang, count)` where `lang` is the language of the catalog that supplied the entry; if that form is absent use `other`; `other` must exist in every plural entry.
3. Interpolation: each `{name}` is replaced by `params.name`; numbers are rendered with `formatNumber` (of the locale being rendered, not of the catalog language), everything else with `String(...)`. A placeholder without a param is left as is.

### Plural rules (`pluralCategory(lang, n)`, `n` integer >= 0)

- `en`: `one` if n = 1, else `other`.
- `pt`: `one` if n is 0 or 1, else `other`.
- `ru`: `one` if n % 10 = 1 and n % 100 != 11; `few` if n % 10 in 2..4 and n % 100 not in 12..14; otherwise `many`.
- any other language: same as `en`.

### Formats (`formatNumber`, `formatMoney`, `formatDate`), by the rendering locale's language

| | en (and unsupported) | pt | ru |
|---|---|---|---|
| thousands sep | `,` | `.` | U+00A0 |
| decimal sep | `.` | `,` | `,` |
| money | `-$1,234.50` | `-R$` + U+00A0 + `1.234,50` | `-1 234,50` + U+00A0 + `₽` (group sep U+00A0) |
| short date | `03/05/2024` (MM/DD/YYYY) | `05/03/2024` | `05.03.2024` |
| long date | `March 5, 2024` | `5 de março de 2024` | `5 марта 2024 г.` |

`formatNumber(n)` groups the integer part only (integers expected). Money: `cents` is an integer (can be negative), sign first; symbols `USD` `$`, `BRL` `R$`, `EUR` `€`, `RUB` `₽`, any other code is used verbatim as the symbol. Month names: pt `janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro`; ru (genitive) `января февраля марта апреля мая июня июля августа сентября октября ноября декабря`. `formatDate(date, style)` takes `"short"` (default) or `"long"`; `day` has no leading zero in long dates and two digits in short ones.

### Catalog (keys and exact texts)

Where a language column says `-`, that language does NOT have the key (it must fall back to English).

| key | en | pt | ru |
|---|---|---|---|
| `cart.title` | Shopping cart | Carrinho de compras | Корзина |
| `cart.items` | one: You have {count} item in your cart / other: You have {count} items in your cart | one: Você tem {count} item no carrinho / other: Você tem {count} itens no carrinho | one: В корзине {count} товар / few: В корзине {count} товара / many: В корзине {count} товаров |
| `cart.empty` | Your cart is empty | Seu carrinho está vazio | Корзина пуста |
| `cart.line` | {qty} x {name}: {price} | {qty} x {name}: {price} | - |
| `cart.total` | Total: {total} | Total: {total} | Итого: {total} |
| `order.row` | Order #{id} placed on {date} - {total} ({status}) | Pedido #{id} feito em {date} - {total} ({status}) | Заказ #{id} от {date} - {total} ({status}) |
| `order.status.pending` | Pending | Pendente | В обработке |
| `order.status.shipped` | Shipped | Enviado | Отправлен |
| `order.status.delivered` | Delivered | Entregue | Доставлен |
| `order.status.cancelled` | Cancelled | Cancelado | - |
| `badge.none` | No new messages | Nenhuma mensagem nova | Нет новых сообщений |
| `badge.count` | one: {count} new message / other: {count} new messages | one: {count} mensagem nova / other: {count} mensagens novas | one: {count} новое сообщение / few: {count} новых сообщения / many: {count} новых сообщений |
| `profile.hello` | Hello, {name}! | Olá, {name}! | Здравствуйте, {name}! |
| `profile.member_since` | Member since {date} | Membro desde {date} | - |
| `eta.today` | Delivery today | Entrega hoje | Доставка сегодня |
| `eta.days` | one: Delivery in {count} day / other: Delivery in {count} days | one: Entrega em {count} dia / other: Entrega em {count} dias | one: Доставка через {count} день / few: Доставка через {count} дня / many: Доставка через {count} дней |
| `error.out_of_stock` | {name} is out of stock | {name} está sem estoque | Товар «{name}» закончился |
| `error.min_qty` | one: Minimum order: {count} unit / other: Minimum order: {count} units | one: Pedido mínimo: {count} unidade / other: Pedido mínimo: {count} unidades | one: Минимальный заказ: {count} единица / few: Минимальный заказ: {count} единицы / many: Минимальный заказ: {count} единиц |
| `error.payment_failed` | Payment failed. Please try again. | O pagamento falhou. Tente novamente. | Не удалось выполнить платёж. Попробуйте ещё раз. |
| `receipt.header` | Receipt - {date} | Recibo - {date} | Чек - {date} |
| `dashboard.revenue` | Revenue this month: {amount} | Receita do mês: {amount} | Выручка за месяц: {amount} |
| `dashboard.orders` | one: {count} order / other: {count} orders | one: {count} pedido / other: {count} pedidos | one: {count} заказ / few: {count} заказа / many: {count} заказов |
| `dashboard.updated` | Last update: {date} | Última atualização: {date} | Обновлено: {date} |

For Russian plural entries, `other` is not given: since `other` must exist, use the `many` text for `other` in the `ru` catalog.

### Screens (output of `render`, lines joined by `\n`)

- `cart`: no items -> `cart.title` line, then `cart.empty`. Otherwise: `cart.title`; `cart.items` with `count` = number of distinct items (lines); one `cart.line` per item with `qty`, `name`, `price` = formatMoney(priceCents * qty, currency); finally `cart.total` with `total` = formatMoney(sum, currency of the first item).
- `order`: `order.row` with `id`, `date` (short), `total` (money), `status` = `order.status.<status>` translated.
- `badge`: `badge.none` when count is 0, else `badge.count`.
- `profile`: `profile.hello`, then `profile.member_since` with the long date.
- `eta`: `eta.today` when days is 0, else `eta.days` with `count = days`.
- `error`: `error.<code>` with `name` and `count`.
- `receipt`: `receipt.header` (short date), then the same lines as `cart` except the title and the `cart.items` line (item lines and total only; empty receipt: just the header).
- `dashboard`: `dashboard.revenue` (money), `dashboard.orders` with `count = orders`, `dashboard.updated` (long date).
