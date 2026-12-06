// Notificações: único ponto que monta e enfileira mensagens.
import { truncate } from './util/format.js';

export function createNotifier({ outbox, clock }) {
  const send = (to, subject, body) => (to ? outbox.push({ to, subject, body, at: clock() }) : null);
  return {
    ticketOpened: t => send(t.requesterId, `Chamado ${t.id} aberto`, t.title),
    ticketAssigned: t => send(t.assigneeId, `Chamado ${t.id} atribuído a você`, `${t.title} (prioridade ${t.priority})`),
    ticketEscalated: t => send(t.assigneeId, `Chamado ${t.id} escalado para ${t.priority}`, t.title),
    ticketClosed: t => send(t.requesterId, `Chamado ${t.id} encerrado`, `Resolução: ${t.resolution || '(sem descrição)'}`),
    staffReplied: (t, text) => send(t.requesterId, `Nova resposta no chamado ${t.id}`, truncate(text, 80)),
    customerReplied: (t, text) => send(t.assigneeId, `Cliente respondeu o chamado ${t.id}`, truncate(text, 80)),
  };
}
