// Exportação: pedidos em CSV e nota fiscal em texto.
import { formatBRL } from './money.js';
import { formatDateBR } from './dates.js';

const csvField = v => {
  const s = v === null || v === undefined ? '' : String(v);
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const brNumber = cents => (cents / 100).toFixed(2).replace('.', ',');

export const ORDER_COLUMNS = {
  id: o => o.id,
  cliente: o => o.customer,
  data: o => o.date,
  status: o => o.status,
  itens: o => o.items.reduce((s, i) => s + i.qty, 0),
  subtotal: o => brNumber(o.quote.subtotal),
  desconto: o => brNumber(o.quote.discount),
  imposto: o => brNumber(o.quote.tax),
  frete: o => brNumber(o.quote.shipping),
  total: o => brNumber(o.quote.total),
  cupom: o => o.quote.coupon ?? '',
  entrega: o => o.deliveryEstimate,
};

/** CSV com separador ";" e números no formato brasileiro (planilha em pt-BR). */
export function ordersToCSV(orders, columns = Object.keys(ORDER_COLUMNS)) {
  for (const c of columns) if (!Object.hasOwn(ORDER_COLUMNS, c)) throw new RangeError(`coluna desconhecida: ${c}`);
  const lines = [columns.join(';')];
  for (const o of orders) lines.push(columns.map(c => csvField(ORDER_COLUMNS[c](o))).join(';'));
  return lines.join('\r\n') + '\r\n';
}

const pad = (s, w) => (s.length >= w ? s : s + ' '.repeat(w - s.length));
const lpad = (s, w) => (s.length >= w ? s : ' '.repeat(w - s.length) + s);

/** Nota fiscal em texto de largura fixa (48 colunas). */
export function invoiceToText(inv) {
  const W = 48;
  const rule = '-'.repeat(W);
  const out = [];
  out.push(`NOTA FISCAL ${inv.number}`);
  out.push(`Data: ${formatDateBR(inv.date)}   Pedido: ${inv.orderId}`);
  out.push(`Cliente: ${inv.customer}`);
  out.push(rule);
  for (const l of inv.lines) {
    const left = `${l.qty}x ${l.name}`.slice(0, W - 16);
    out.push(pad(left, W - 16) + lpad(formatBRL(l.value), 16));
  }
  out.push(rule);
  for (const t of inv.taxSummary) out.push(pad(`Imposto ${t.rate}% sobre ${formatBRL(t.base)}`, W - 16) + lpad(formatBRL(t.tax), 16));
  out.push(pad('Produtos', W - 16) + lpad(formatBRL(inv.totals.products), 16));
  out.push(pad('Impostos', W - 16) + lpad(formatBRL(inv.totals.tax), 16));
  out.push(pad('Frete', W - 16) + lpad(formatBRL(inv.totals.shipping), 16));
  out.push(pad('TOTAL', W - 16) + lpad(formatBRL(inv.totals.total), 16));
  return out.join('\n') + '\n';
}
