import { parseDate, fmtDate, daysInMonth, addMonths } from "./dates.mjs";

// dia de cobrança `anchorDay` (1..31) dentro do mês y/m, limitado ao último dia do mês
export function anchorInMonth(anchorDay, y, m) {
  return fmtDate(y, m, Math.min(anchorDay, daysInMonth(y, m)));
}

// ciclo mensal [start, end) que contém a data `dateStr`
export function cycleFor(anchorDay, dateStr) {
  const { y, m } = parseDate(dateStr);
  let start = anchorInMonth(anchorDay, y, m);
  if (dateStr < start) {
    const p = addMonths(y, m, -1);
    start = anchorInMonth(anchorDay, p.y, p.m);
  }
  const s = parseDate(start);
  const n = addMonths(s.y, s.m, 1);
  const end = anchorInMonth(anchorDay, n.y, n.m);
  return { start, end };
}
