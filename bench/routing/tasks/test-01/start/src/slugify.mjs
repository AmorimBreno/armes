export function slugify(text, { separator = "-", maxLength = Infinity } = {}) {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  let s = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, separator);
  const esc = separator.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  s = s.replace(new RegExp(`^(?:${esc})+|(?:${esc})+$`, "g"), "");
  if (s.length > maxLength) {
    s = s.slice(0, maxLength);
    s = s.replace(new RegExp(`(?:${esc})+$`), "");
  }
  return s;
}
