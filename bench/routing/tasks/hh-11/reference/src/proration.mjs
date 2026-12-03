import { localDate, startOfLocalDay } from "./tz.mjs";
import { cycleFor } from "./cycles.mjs";
import { daysBetween } from "./dates.mjs";
import { roundDiv } from "./money.mjs";

const DAY = 86400000;

// limites do ciclo que contém o instante `atMs`, em datas locais e em instantes
export function cycleBounds(anchorDay, tz, atMs) {
  const date = localDate(atMs, tz);
  const { start, end } = cycleFor(anchorDay, date);
  return { date, start, end, startMs: startOfLocalDay(start, tz), endMs: startOfLocalDay(end, tz) };
}

function dayCounts(anchorDay, tz, atMs) {
  const b = cycleBounds(anchorDay, tz, atMs);
  const total = daysBetween(b.start, b.end);
  const remaining = daysBetween(b.date, b.end);
  return { total, remaining };
}

// parte do preço referente aos dias restantes do ciclo (o dia de `atMs` conta como restante)
export function prorateRemaining(priceCents, anchorDay, tz, atMs) {
  const { total, remaining } = dayCounts(anchorDay, tz, atMs);
  return roundDiv(priceCents * remaining, total);
}

// troca de plano no meio do ciclo: crédito do plano antigo (negativo) + cobrança do novo
export function quoteChange({ oldPriceCents, newPriceCents, anchorDay, tz }, atMs) {
  const { total, remaining } = dayCounts(anchorDay, tz, atMs);
  const credit = roundDiv(-oldPriceCents * remaining, total);
  const charge = roundDiv(newPriceCents * remaining, total);
  return { credit, charge, net: credit + charge };
}
