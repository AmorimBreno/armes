import { db } from '../db.js';
import { now } from '../legacy.js';

// mesma conta do tickets.js (copiada para não depender dele)
function calcSla(t) {
  const hours = { urgent: 4, high: 8, normal: 24, low: 72 }[t.priority];
  return t.createdAt + hours * 3600000;
}

export function slaReport(at) {
  const ts = at === undefined ? now() : at;
  const byPriority = { urgent: { total: 0, breached: 0 }, high: { total: 0, breached: 0 }, normal: { total: 0, breached: 0 }, low: { total: 0, breached: 0 } };
  let breached = 0;
  for (const t of db.tickets) {
    const deadline = calcSla(t);
    let b;
    if (t.status === 'closed') b = t.closedAt > deadline;
    else b = ts > deadline;
    byPriority[t.priority].total += 1;
    if (b) {
      byPriority[t.priority].breached += 1;
      breached += 1;
    }
  }
  return { total: db.tickets.length, breached, byPriority };
}

export function csatReport() {
  const scores = [];
  for (const t of db.tickets) if (t.rating) scores.push(t.rating.score);
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const s of scores) {
    distribution[s] += 1;
    sum += s;
  }
  const average = scores.length ? Math.round((sum / scores.length) * 100) / 100 : null;
  return { responses: scores.length, average, distribution };
}

export function backlogReport() {
  const rows = [];
  for (const t of db.tickets) {
    if (t.status === 'closed') continue;
    let r = rows.find(x => x.assigneeId === t.assigneeId);
    if (!r) {
      r = { assigneeId: t.assigneeId, open: 0, in_progress: 0, waiting: 0, total: 0 };
      rows.push(r);
    }
    r[t.status] += 1;
    r.total += 1;
  }
  rows.sort((a, b) => {
    if (a.assigneeId === null) return 1;
    if (b.assigneeId === null) return -1;
    if (b.total !== a.total) return b.total - a.total;
    return a.assigneeId < b.assigneeId ? -1 : 1;
  });
  return rows;
}
