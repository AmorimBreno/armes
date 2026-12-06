// Camada 3: relatório. Ver TASK.md, seção 4.
const VALUE_FORMATS = ['raw', 'int', 'dec', 'pct', 'ms', 'bytes', 'date', 'day'];
const NUMERIC_FORMATS = ['int', 'dec', 'pct', 'ms', 'bytes'];
const RENDER_FORMATS = ['text', 'markdown', 'csv', 'json'];

const pad2 = (n) => String(n).padStart(2, '0');

function withThousands(s) {
  let sign = '';
  if (s.startsWith('-')) { sign = '-'; s = s.slice(1); }
  const [i, f] = s.split('.');
  return sign + i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (f !== undefined ? '.' + f : '');
}

// "-0" / "-0.00" → sem sinal
const dropNegZero = (s) => (/^-[0.]*$/.test(s) ? s.slice(1) : s);

function rawText(v) {
  if (v === null || v === undefined) return '-';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function formatDate(v, withTime) {
  const d = new Date(v);
  const ymd = `${String(d.getUTCFullYear()).padStart(4, '0')}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  return withTime ? `${ymd} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` : ymd;
}

export function formatValue(v, format = 'raw') {
  if (!VALUE_FORMATS.includes(format)) throw new RangeError(`formato inválido: ${format}`);
  if (v === null || v === undefined) return '-';
  const isNum = typeof v === 'number' && Number.isFinite(v);
  if (isNum) {
    switch (format) {
      case 'int': return withThousands(dropNegZero(v.toFixed(0)));
      case 'dec': return withThousands(dropNegZero(v.toFixed(2)));
      case 'pct': return (v * 100).toFixed(1) + '%';
      case 'ms': {
        if (v < 1000) return `${Math.round(v)} ms`;
        if (v < 60000) return `${(v / 1000).toFixed(2)} s`;
        const total = Math.round(v / 1000);
        return `${Math.floor(total / 60)}m ${pad2(total % 60)}s`;
      }
      case 'bytes': {
        if (v < 1024) return `${Math.round(v)} B`;
        const units = ['KiB', 'MiB', 'GiB', 'TiB'];
        let x = v, i = -1;
        do { x /= 1024; i++; } while (x >= 1024 && i < units.length - 1);
        return `${x.toFixed(1)} ${units[i]}`;
      }
      case 'date': return formatDate(v, true);
      case 'day': return formatDate(v, false);
    }
  }
  return rawText(v);
}

function normalizeColumns(rows, columns) {
  const list = columns === undefined ? (rows.length ? Object.keys(rows[0]) : []) : columns;
  return list.map((c) => {
    const col = typeof c === 'string' ? { key: c } : c;
    if (col.align !== undefined && col.align !== 'left' && col.align !== 'right') {
      throw new RangeError(`align inválido: ${col.align}`);
    }
    return {
      key: col.key,
      label: String(col.label ?? col.key),
      format: col.format ?? 'raw',
      align: col.align,
    };
  });
}

function resolveAlign(col, rows) {
  if (col.align) return col.align;
  if (NUMERIC_FORMATS.includes(col.format)) return 'right';
  if (col.format === 'raw') {
    const vals = rows.map((r) => r[col.key]).filter((v) => v !== null && v !== undefined);
    if (vals.length && vals.every((v) => typeof v === 'number')) return 'right';
  }
  return 'left';
}

function renderText(rows, cols, title) {
  let out = '';
  if (title) out += `${title}\n${'='.repeat(title.length)}\n`;
  if (cols.length === 0) return out + '(sem dados)\n';

  const aligns = cols.map((c) => resolveAlign(c, rows));
  const cells = rows.map((r) => cols.map((c) => formatValue(r[c.key], c.format)));
  const widths = cols.map((c, j) => cells.reduce((m, row) => Math.max(m, row[j].length), c.label.length));
  const line = (vals) => vals
    .map((s, j) => (aligns[j] === 'right' ? s.padStart(widths[j]) : s.padEnd(widths[j])))
    .join('  ')
    .trimEnd();

  out += line(cols.map((c) => c.label)) + '\n';
  out += widths.map((w) => '-'.repeat(w)).join('  ') + '\n';
  for (const row of cells) out += line(row) + '\n';
  if (rows.length === 0) out += '(sem dados)\n';
  return out;
}

function renderMarkdown(rows, cols, title) {
  let out = title ? `## ${title}\n\n` : '';
  if (cols.length === 0) return out;
  const esc = (s) => String(s).replace(/\|/g, '\\|');
  const aligns = cols.map((c) => resolveAlign(c, rows));
  out += `| ${cols.map((c) => esc(c.label)).join(' | ')} |\n`;
  out += `| ${aligns.map((a) => (a === 'right' ? '---:' : ':---')).join(' | ')} |\n`;
  for (const r of rows) {
    out += `| ${cols.map((c) => esc(formatValue(r[c.key], c.format))).join(' | ')} |\n`;
  }
  return out;
}

function renderCsv(rows, cols) {
  if (cols.length === 0) return '';
  const q = (s) => (/[,"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const raw = (v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  let out = cols.map((c) => q(c.label)).join(',') + '\n';
  for (const r of rows) out += cols.map((c) => q(raw(r[c.key]))).join(',') + '\n';
  return out;
}

function renderJson(rows, cols) {
  const arr = rows.map((r) => {
    const o = {};
    for (const c of cols) {
      const v = r[c.key];
      o[c.key] = v === undefined ? null : v;
    }
    return o;
  });
  return JSON.stringify(arr, null, 2) + '\n';
}

export function render(rows, options = {}) {
  const { format = 'text', columns, title } = options;
  if (!RENDER_FORMATS.includes(format)) throw new RangeError(`formato de saída inválido: ${format}`);
  const cols = normalizeColumns(rows, columns);
  switch (format) {
    case 'text': {
      for (const c of cols) formatValue(undefined, c.format); // valida formato
      return renderText(rows, cols, title);
    }
    case 'markdown': {
      for (const c of cols) formatValue(undefined, c.format);
      return renderMarkdown(rows, cols, title);
    }
    case 'csv': return renderCsv(rows, cols);
    case 'json': return renderJson(rows, cols);
  }
}
