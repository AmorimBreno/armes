export function renderEta({ days }, i18n) {
  return days === 0 ? i18n.t("eta.today") : i18n.t("eta.days", { count: days });
}
