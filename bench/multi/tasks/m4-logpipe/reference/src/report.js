// Camada 3: formatação de valores e renderização de tabelas (texto, markdown, CSV, JSON).

const NUMERIC = new Set(['int', 'dec', 'pct', 'ms', 'bytes']);
const FORMATS = new Set(['raw', 'int', 'dec', 'pct', 'ms', 'bytes', 'date', 'day']);

const group3 = s => s.replace(/\B(?=(\d{3})+$)/g, ',');
function fixedGrouped(n, dec) {
  const s = Math.abs(n).toFixed(dec);
  const [i, f] = s.split('.');
  const out = group3(i) + (f !== undefined ? '.' + f : '');
  return n < 0 && Number(s) !== 0 ? '-' + out : out;
}

function rawString(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export function formatValue(v, format = 'raw') {
  if (!FORMATS.has(format)) throw new RangeError(`formato de valor inválido: ${format}`);
  if (v === null || v === undefined) return '-';
  if (format === 'raw' || typeof v !== 'number' || !Number.isFinite(v)) return rawString(v);
  switch (format) {
    case 'int': return fixedGrouped(v, 0);
    case 'dec': return fixedGrouped(v, 2);
    case 'pct': return `${(v * 100).toFixed(1)}%`;
    case 'ms': {
      if (v < 1000) return `${Math.round(v)} ms`;
      if (v < 60000) return `${(v / 1000).toFixed(2)} s`;
      const total = Math.round(v / 1000);
      return `${Math.floor(total / 60)}m ${String(total % 60).padStart(2, '0')}s`;
    }
    case 'bytes': {
      if (v < 1024) return `${Math.round(v)} B`;
      const units = ['KiB', 'MiB', 'GiB', 'TiB'];
      let x = v / 1024, u = 0;
      while (x >= 1024 && u < units.length - 1) { x /= 1024; u++; }
      return `${x.toFixed(1)} ${units[u]}`;
    }
    case 'date': return new Date(v).toISOString().slice(0, 16).replace('T', ' ');
    case 'day': return new Date(v).toISOString().slice(0, 10);
  }
}

function resolveColumns(rows, columns) {
  const cols = columns ?? (rows.length ? Object.keys(rows[0]) : []);
  return cols.map(c => {
    const col = typeof c === 'string' ? { key: c } : { ...c };
    if (!col.key) throw new TypeError('coluna sem key');
    col.label = col.label ?? col.key;
    col.format = col.format ?? 'raw';
    if (!FORMATS.has(col.format)) throw new RangeError(`formato de valor inválido: ${col.format}`);
    if (!col.align) {
      const vals = rows.map(r => r[col.key]).filter(v => v !== null && v !== undefined);
      col.align = NUMERIC.has(col.format) || (col.format === 'raw' && vals.length > 0 && vals.every(v => typeof v === 'number')) ? 'right' : 'left';
    }
    if (col.align !== 'left' && col.align !== 'right') throw new RangeError(`alinhamento inválido: ${col.align}`);
    return col;
  });
}

const padCell = (s, w, align) => (align === 'right' ? s.padStart(w) : s.padEnd(w));

function renderText(rows, cols, title) {
  let out = title ? `${title}\n${'='.repeat(title.length)}\n` : '';
  if (!cols.length) return out + '(sem dados)\n';
  const cells = rows.map(r => cols.map(c => formatValue(r[c.key], c.format)));
  const widths = cols.map((c, i) => Math.max(c.label.length, ...cells.map(row => row[i].length)));
  const line = parts => parts.join('  ').trimEnd();
  out += line(cols.map((c, i) => padCell(c.label, widths[i], c.align))) + '\n';
  out += line(widths.map(w => '-'.repeat(w))) + '\n';
  if (!rows.length) return out + '(sem dados)\n';
  for (const row of cells) out += line(row.map((s, i) => padCell(s, widths[i], cols[i].align))) + '\n';
  return out;
}

function renderMarkdown(rows, cols, title) {
  let out = title ? `## ${title}\n\n` : '';
  if (!cols.length) return out;
  const esc = s => s.replace(/\|/g, '\\|');
  out += `| ${cols.map(c => esc(c.label)).join(' | ')} |\n`;
  out += `| ${cols.map(c => (c.align === 'right' ? '---:' : ':---')).join(' | ')} |\n`;
  for (const r of rows) out += `| ${cols.map(c => esc(formatValue(r[c.key], c.format))).join(' | ')} |\n`;
  return out;
}

function csvField(s) {
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function renderCSV(rows, cols) {
  if (!cols.length) return '';
  let out = cols.map(c => csvField(c.label)).join(',') + '\n';
  for (const r of rows) out += cols.map(c => csvField(rawString(r[c.key]))).join(',') + '\n';
  return out;
}

function renderJSON(rows, cols) {
  return JSON.stringify(rows.map(r => Object.fromEntries(cols.map(c => [c.key, r[c.key] === undefined ? null : r[c.key]]))), null, 2) + '\n';
}

export function render(rows, { format = 'text', columns, title } = {}) {
  if (!Array.isArray(rows)) throw new TypeError('rows deve ser array');
  const renderers = { text: renderText, markdown: renderMarkdown, csv: renderCSV, json: renderJSON };
  if (!Object.hasOwn(renderers, format)) throw new RangeError(`formato de saída inválido: ${format}`);
  return renderers[format](rows, resolveColumns(rows, columns), title);
}
