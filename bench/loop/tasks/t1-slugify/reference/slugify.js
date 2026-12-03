export function slugify(texto, { max } = {}) {
  if (typeof texto !== "string") throw new TypeError("texto deve ser string");
  let s = texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (Number.isInteger(max) && max > 0) s = s.slice(0, max).replace(/-+$/g, "");
  return s;
}
