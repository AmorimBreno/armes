// Composição do app: cada chamada de createApp tem seu próprio banco e relógio.
import { createDb } from './db.js';
import { createUserRepo } from './repo/users.js';
import { createTicketRepo } from './repo/tickets.js';
import { createCommentRepo } from './repo/comments.js';
import { createOutboxRepo } from './repo/outbox.js';
import { createMacroRepo } from './repo/macros.js';
import { createMacroHandlers } from './handlers/macros.js';
import { createNotifier } from './notify.js';
import { createUserHandlers } from './handlers/users.js';
import { createTicketHandlers } from './handlers/tickets.js';
import { createCommentHandlers } from './handlers/comments.js';
import { createReportHandlers } from './handlers/reports.js';

export { AppError } from './errors.js';
export { formatDate, slugify } from './util/format.js';

export function createApp({ clock = () => Date.now() } = {}) {
  const db = createDb();
  const users = createUserRepo(db);
  const tickets = createTicketRepo(db);
  const comments = createCommentRepo(db);
  const outbox = createOutboxRepo(db);
  const notify = createNotifier({ outbox, clock });
  const ticketHandlers = createTicketHandlers({ tickets, users, notify, clock });
  const commentHandlers = createCommentHandlers({ comments, tickets, users, notify, clock });
  return {
    users: createUserHandlers({ users }),
    tickets: ticketHandlers,
    comments: commentHandlers,
    macros: createMacroHandlers({ macros: createMacroRepo(db), users, tickets: ticketHandlers, comments: commentHandlers }),
    reports: createReportHandlers({ tickets, clock }),
    outbox: () => outbox.list(),
  };
}
