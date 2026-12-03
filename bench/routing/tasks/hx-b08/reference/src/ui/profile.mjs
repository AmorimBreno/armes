export function renderProfile({ name, memberSince }, i18n) {
  return [i18n.t("profile.hello", { name }), i18n.t("profile.member_since", { date: i18n.formatDate(memberSince, "long") })].join("\n");
}
