export function renderDashboard({ revenueCents, currency, orders, updatedAt }, i18n) {
  return [
    i18n.t("dashboard.revenue", { amount: i18n.formatMoney(revenueCents, currency) }),
    i18n.t("dashboard.orders", { count: orders }),
    i18n.t("dashboard.updated", { date: i18n.formatDate(updatedAt, "long") }),
  ].join("\n");
}
