import { createDb } from './db.js';
import { AppError } from './errors.js';
import { formatDate, slugify } from './util/format.js';
import { createNotifier } from './notify.js';
import { createUsersRepo } from './repo/users.js';
import { createTicketsRepo } from './repo/tickets.js';
import { createCommentsRepo } from './repo/comments.js';
import { createMacrosRepo } from './repo/macros.js';
import { createOutboxRepo } from './repo/outbox.js';
import { createUserHandlers } from './handlers/users.js';
import { createTicketHandlers } from './handlers/tickets.js';
import { createCommentHandlers } from './handlers/comments.js';
import { createMacroHandlers } from './handlers/macros.js';
import { createReportHandlers } from './handlers/reports.js';

export { AppError, formatDate, slugify };

// Cada app tem seu banco, sua sequência de ids e seu relógio.
export function createApp(options) {
  const clock = options && options.clock ? options.clock : () => Date.now();
  const now = () => clock();

  const db = createDb();
  const users = createUsersRepo(db);
  const tickets = createTicketsRepo(db);
  const comments = createCommentsRepo(db);
  const macros = createMacrosRepo(db);
  const outbox = createOutboxRepo(db);
  const notifier = createNotifier({ outbox, now });
  const deps = { users, tickets, comments, macros, notifier, now };

  return {
    users: createUserHandlers(deps),
    tickets: createTicketHandlers(deps),
    comments: createCommentHandlers(deps),
    macros: createMacroHandlers(deps),
    reports: createReportHandlers(deps),
    outbox: () => outbox.list(),
  };
}
