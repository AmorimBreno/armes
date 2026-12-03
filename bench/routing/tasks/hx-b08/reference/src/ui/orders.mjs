export function renderOrder({ id, placedAt, totalCents, currency, status }, i18n) {
  return i18n.t("order.row", { id, date: i18n.formatDate(placedAt), total: i18n.formatMoney(totalCents, currency), status: i18n.t("order.status." + status) });
}
