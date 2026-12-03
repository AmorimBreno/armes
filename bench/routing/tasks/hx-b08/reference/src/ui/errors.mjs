export function renderError({ code, name, count }, i18n) {
  return i18n.t("error." + code, { name, count });
}
