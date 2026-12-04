// Parser e gerador de CSV (RFC 4180 com extensões descritas no TASK.md).

export class CsvError extends Error {
  constructor(message, line, column) {
    super(`${message} (linha ${line}, coluna ${column})`);
    this.name = 'CsvError';
    this.line = line;
    this.column = column;
  }
}

function checkChar(name, value) {
  if (typeof value !== 'string' || value.length !== 1) throw new TypeError(`${name} deve ser um único caractere`);
}

// Devolve uma lista de registros; cada registro é { fields, line }.
function tokenize(text, opts) {
  const { delimiter, quote, trim, comment } = opts;
  const records = [];
  let i = 0, line = 1, col = 1;
  const n = text.length;
  const isWs = c => c === ' ' || c === '\t';
  const atEol = j => text[j] === '\n' || text[j] === '\r';
  const consumeEol = () => {
    if (text[i] === '\r' && text[i + 1] === '\n') i += 2; else i += 1;
    line++; col = 1;
  };
  while (i < n) {
    const recLine = line;
    if (comment != null && text[i] === comment) {
      while (i < n && !atEol(i)) { i++; col++; }
      if (i < n) consumeEol();
      continue;
    }
    const fields = [];
    let empty = true;
    for (;;) {
      // início de campo
      let j = i, jc = col;
      if (trim) while (j < n && isWs(text[j])) { j++; jc++; }
      if (j < n && text[j] === quote) {
        const qLine = line, qCol = jc;
        i = j + 1; col = jc + 1;
        let val = '';
        for (;;) {
          if (i >= n) throw new CsvError('aspas não fechadas', qLine, qCol);
          const c = text[i];
          if (c === quote) {
            if (text[i + 1] === quote) { val += quote; i += 2; col += 2; continue; }
            i++; col++; break;
          }
          if (c === '\r' || c === '\n') {
            if (c === '\r' && text[i + 1] === '\n') { val += '\r\n'; i += 2; } else { val += c; i++; }
            line++; col = 1; continue;
          }
          val += c; i++; col++;
        }
        if (trim) while (i < n && isWs(text[i])) { i++; col++; }
        if (i < n && text[i] !== delimiter && !atEol(i)) throw new CsvError('caractere inesperado após aspas', line, col);
        fields.push(val);
        empty = false;
      } else {
        let val = '';
        while (i < n && text[i] !== delimiter && !atEol(i)) { val += text[i]; i++; col++; }
        if (trim) val = val.replace(/^[ \t]+|[ \t]+$/g, '');
        fields.push(val);
        if (val !== '' || text[i] === delimiter) empty = false;
      }
      if (i < n && text[i] === delimiter) { i++; col++; empty = false; continue; }
      break;
    }
    if (i < n) consumeEol();
    records.push({ fields, line: recLine, empty: empty && fields.length === 1 && fields[0] === '' });
  }
  return records;
}

export function parseCSV(text, options = {}) {
  if (typeof text !== 'string') throw new TypeError('texto deve ser string');
  const opts = {
    delimiter: options.delimiter ?? ',',
    quote: options.quote ?? '"',
    header: !!options.header,
    skipEmptyLines: !!options.skipEmptyLines,
    trim: !!options.trim,
    comment: options.comment ?? null,
    strict: !!options.strict,
  };
  checkChar('delimiter', opts.delimiter);
  checkChar('quote', opts.quote);
  if (opts.comment != null) checkChar('comment', opts.comment);
  if (opts.delimiter === opts.quote) throw new TypeError('delimiter e quote não podem ser iguais');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let records = tokenize(text, opts);
  if (opts.skipEmptyLines) records = records.filter(r => !r.empty);
  if (opts.strict && records.length) {
    const width = records[0].fields.length;
    for (const r of records) if (r.fields.length !== width) throw new CsvError(`registro com ${r.fields.length} campos, esperado ${width}`, r.line, 1);
  }
  if (!opts.header) return records.map(r => r.fields);
  if (!records.length) return [];
  const seen = new Map();
  const keys = records[0].fields.map(name => {
    const count = (seen.get(name) || 0) + 1;
    seen.set(name, count);
    return count === 1 ? name : `${name}_${count}`;
  });
  return records.slice(1).map(r => {
    const obj = {};
    keys.forEach((k, idx) => { obj[k] = idx < r.fields.length ? r.fields[idx] : ''; });
    if (r.fields.length > keys.length) obj._extra = r.fields.slice(keys.length);
    return obj;
  });
}

function fieldToString(v, delimiter, quote) {
  if (v === null || v === undefined) return '';
  const s = v instanceof Date ? v.toISOString() : String(v);
  const needs = s.includes(delimiter) || s.includes(quote) || s.includes('\n') || s.includes('\r') || /^[ \t]|[ \t]$/.test(s);
  return needs ? quote + s.split(quote).join(quote + quote) + quote : s;
}

export function stringifyCSV(rows, options = {}) {
  const delimiter = options.delimiter ?? ',';
  const quote = options.quote ?? '"';
  const eol = options.eol ?? '\n';
  checkChar('delimiter', delimiter);
  checkChar('quote', quote);
  if (!Array.isArray(rows)) throw new TypeError('rows deve ser array');
  if (!rows.length) return '';
  let table = rows;
  if (!Array.isArray(rows[0])) {
    const columns = options.columns ?? Object.keys(rows[0]);
    table = [columns, ...rows.map(o => columns.map(c => o[c]))];
  }
  return table.map(r => r.map(v => fieldToString(v, delimiter, quote)).join(delimiter) + eol).join('');
}
