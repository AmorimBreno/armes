import { isBreached, PRIORITIES } from '../domain/sla.js';

export function createReportHandlers({ tickets, now }) {
  return {
    sla(at) {
      const ts = at === undefined ? now() : at;
      const all = tickets.list();
      const byPriority = Object.fromEntries(PRIORITIES.map(p => [p, { total: 0, breached: 0 }]));
      let breached = 0;
      for (const t of all) {
        byPriority[t.priority].total += 1;
        if (isBreached(t, ts)) {
          byPriority[t.priority].breached += 1;
          breached += 1;
        }
      }
      return { total: all.length, breached, byPriority };
    },

    csat() {
      const scores = tickets.list().filter(t => t.rating).map(t => t.rating.score);
      const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      let sum = 0;
      for (const s of scores) {
        distribution[s] += 1;
        sum += s;
      }
      const average = scores.length ? Math.round((sum / scores.length) * 100) / 100 : null;
      return { responses: scores.length, average, distribution };
    },

    backlog() {
      const rows = [];
      for (const t of tickets.list()) {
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
    },
  };
}
