export function renderBadge({ count }, i18n) {
  return count === 0 ? i18n.t("badge.none") : i18n.t("badge.count", { count });
}
