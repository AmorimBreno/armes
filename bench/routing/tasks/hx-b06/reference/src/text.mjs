export function normalize(s) {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
