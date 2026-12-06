// Formatação de texto e datas (funções puras).
const pad = n => String(n).padStart(2, '0');

/** ms → "DD/MM/AAAA HH:MM" em UTC. */
export function formatDate(ms) {
  const d = new Date(ms);
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** "Impressora não liga!" → "impressora-nao-liga" (até 60 caracteres). */
export function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/** Corta em `max` caracteres, terminando com "…" quando corta. */
export function truncate(text, max) {
  return text.length <= max ? text : text.slice(0, max - 1) + '…';
}
