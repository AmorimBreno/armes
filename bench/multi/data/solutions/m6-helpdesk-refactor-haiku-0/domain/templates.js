// Preenche {{variavel}} com os valores conhecidos; desconhecidas ficam como estão.
export function renderTemplate(text, vars) {
  return text.replace(/\{\{(\w+)\}\}/g, (all, k) => (Object.hasOwn(vars, k) ? vars[k] : all));
}
