// Utilitários puros de formatação e texto.

function two(n) {
  return String(n).padStart(2, '0');
}

// ms -> "DD/MM/AAAA HH:MM" (UTC)
export function formatDate(ms) {
  const d = new Date(ms);
  return two(d.getUTCDate()) + '/' + two(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ' ' + two(d.getUTCHours()) + ':' + two(d.getUTCMinutes());
}

export function slugify(text) {
  let s = String(text).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  s = s.replace(/[^a-z0-9]+/g, '-');
  s = s.replace(/^-+|-+$/g, '');
  s = s.slice(0, 60);
  s = s.replace(/-+$/, '');
  return s;
}

// Corta em max - 1 caracteres e acrescenta "…" quando passa de max.
export function truncate(texto, max) {
  if (texto.length <= max) return texto;
  return texto.slice(0, max - 1) + '…';
}
