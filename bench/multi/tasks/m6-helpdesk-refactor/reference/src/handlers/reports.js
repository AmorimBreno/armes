// Relatórios gerenciais.
import { PRIORITIES, isBreached } from '../domain/sla.js';

export function createReportHandlers({ tickets, clock }) {
  return {
    /** Total e estourados, no geral e por prioridade. */
    sla(now = clock()) {
      const byPriority = Object.fromEntries(PRIORITIES.map(p => [p, { total: 0, breached: 0 }]));
      let breached = 0;
      const all = tickets.list();
      for (const t of all) {
        const b = isBreached(t, now);
        byPriority[t.priority].total++;
        if (b) { byPriority[t.priority].breached++; breached++; }
      }
      return { total: all.length, breached, byPriority };
    },
    /** Satisfação: respostas, média com 2 casas (null sem respostas) e distribuição de 1 a 5. */
    csat() {
      const scores = tickets.list().filter(t => t.rating).map(t => t.rating.score);
      const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
      for (const s of scores) distribution[s]++;
      const average = scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null;
      return { responses: scores.length, average, distribution };
    },
    /** Chamados não encerrados por responsável (sem responsável = null, sempre por último). */
    backlog() {
      const rows = new Map();
      for (const t of tickets.list()) {
        if (t.status === 'closed') continue;
        const k = t.assigneeId;
        if (!rows.has(k)) rows.set(k, { assigneeId: k, open: 0, in_progress: 0, waiting: 0, total: 0 });
        const r = rows.get(k);
        r[t.status]++;
        r.total++;
      }
      return [...rows.values()].sort((a, b) => {
        if (a.assigneeId === null) return 1;
        if (b.assigneeId === null) return -1;
        return b.total - a.total || (a.assigneeId < b.assigneeId ? -1 : 1);
      });
    },
  };
}
