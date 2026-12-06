import { resetDb, db } from './db.js';
import { setClock, AppError, fmtDate, slugify } from './legacy.js';
import { createUser, updateUser, getUser, listUsers } from './handlers/users.js';
import { createTicket, assignTicket, changeStatus, closeTicket, addTag, removeTag, rateTicket, escalateOverdue, getTicket, listTickets } from './handlers/tickets.js';
import { addComment, listComments } from './handlers/comments.js';
import { slaReport, backlogReport, csatReport } from './handlers/reports.js';
import { createMacro, listMacros, applyMacro } from './handlers/macros.js';

export { AppError, slugify };
export const formatDate = fmtDate;

export function createApp(options) {
  const clock = options && options.clock ? options.clock : () => Date.now();
  resetDb();
  setClock(clock);
  return {
    users: { create: createUser, update: updateUser, get: getUser, list: listUsers },
    tickets: {
      create: createTicket, assign: assignTicket, changeStatus, close: closeTicket,
      addTag, removeTag, rate: rateTicket, escalateOverdue, get: getTicket, list: listTickets,
    },
    comments: { add: addComment, list: listComments },
    macros: { create: createMacro, list: listMacros, apply: applyMacro },
    reports: { sla: slaReport, backlog: backlogReport, csat: csatReport },
    outbox: () => db.outbox.map(m => ({ ...m })),
  };
}
