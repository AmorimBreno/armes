export class CsvError extends Error {
  constructor(message, line, column) {
    super(message);
    this.name = 'CsvError';
    this.line = line;
    this.column = column;
  }
}

const isOneChar = (v) => typeof v === 'string' && [...v].length === 1;

export function parseCSV(text, options = {}) {
  const delim = options.delimiter ?? ',';
  const quote = options.quote ?? '"';
  const comment = options.comment ?? null;
  if (!isOneChar(delim)) throw new TypeError('delimiter deve ter exatamente um caractere');
  if (!isOneChar(quote)) throw new TypeError('quote deve ter exatamente um caractere');
  if (comment !== null && !isOneChar(comment)) throw new TypeError('comment deve ter exatamente um caractere ou ser null');
  const header = !!options.header;
  const skipEmpty = !!options.skipEmptyLines;
  const trim = !!options.trim;
  const strict = !!options.strict;

  let s = String(text ?? '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const n = s.length;
  const records = [];
  let i = 0;
  let line = 1;
  let lineStart = 0;

  const nlLen = (j) => (s[j] === '\r' ? (s[j + 1] === '\n' ? 2 : 1) : s[j] === '\n' ? 1 : 0);
  const crossNewline = (j) => {
    const L = nlLen(j);
    line++;
    lineStart = j + L;
    return j + L;
  };
  const colOf = (j) => j - lineStart + 1;
  const isWs = (c) => c === ' ' || c === '\t';
  const skipWs = () => {
    if (trim) while (i < n && isWs(s[i])) i++;
  };

  while (i < n) {
    const recLine = line;
    const recStart = i;
    if (comment !== null && s.startsWith(comment, i)) {
      while (i < n && nlLen(i) === 0) i++;
      if (i < n) i = crossNewline(i);
      continue;
    }
    const fields = [];
    let rawEnd = n;
    for (;;) {
      let value;
      skipWs();
      if (i < n && s.startsWith(quote, i)) {
        const openLine = line;
        const openCol = colOf(i);
        i += quote.length;
        value = '';
        let closed = false;
        while (i < n) {
          if (s.startsWith(quote, i)) {
            if (s.startsWith(quote, i + quote.length)) {
              value += quote;
              i += 2 * quote.length;
            } else {
              i += quote.length;
              closed = true;
              break;
            }
          } else {
            const L = nlLen(i);
            if (L) {
              value += s.slice(i, i + L);
              i = crossNewline(i);
            } else {
              value += s[i];
              i++;
            }
          }
        }
        if (!closed) throw new CsvError('aspas não fechadas', openLine, openCol);
        skipWs();
        if (i < n && !s.startsWith(delim, i) && nlLen(i) === 0) {
          throw new CsvError('caractere inesperado após aspa de fechamento', line, colOf(i));
        }
      } else {
        const start = i;
        while (i < n && !s.startsWith(delim, i) && nlLen(i) === 0) i++;
        value = s.slice(start, i);
        if (trim) value = value.replace(/[ \t]+$/, '');
      }
      fields.push(value);
      if (i < n && s.startsWith(delim, i)) {
        i += delim.length;
        continue;
      }
      if (i < n) {
        rawEnd = i;
        i = crossNewline(i);
      }
      break;
    }
    const raw = s.slice(recStart, rawEnd);
    const blank =
      fields.length === 1 && fields[0] === '' && (raw === '' || (trim && /^[ \t]*$/.test(raw)));
    records.push({ fields, line: recLine, blank });
  }

  let rows = records;
  if (skipEmpty) rows = rows.filter((r) => !r.blank);
  if (strict && rows.length) {
    const width = rows[0].fields.length;
    for (const r of rows) {
      if (r.fields.length !== width) {
        throw new CsvError(
          `número de campos inesperado: esperado ${width}, obtido ${r.fields.length}`,
          r.line,
          1,
        );
      }
    }
  }
  const data = rows.map((r) => r.fields);
  if (!header) return data;
  if (data.length === 0) return [];

  const names = [];
  const used = new Set();
  for (const raw of data[0]) {
    let name = raw;
    if (used.has(name)) {
      let k = 2;
      while (used.has(`${raw}_${k}`)) k++;
      name = `${raw}_${k}`;
    }
    used.add(name);
    names.push(name);
  }
  return data.slice(1).map((row) => {
    const obj = {};
    names.forEach((nm, j) => {
      obj[nm] = j < row.length ? row[j] : '';
    });
    if (row.length > names.length) obj._extra = row.slice(names.length);
    return obj;
  });
}

export function stringifyCSV(rows, options = {}) {
  const delim = options.delimiter ?? ',';
  const quote = options.quote ?? '"';
  const eol = options.eol ?? '\n';
  if (!Array.isArray(rows) || rows.length === 0) return '';

  let data;
  if (Array.isArray(rows[0])) {
    data = rows;
  } else {
    const cols = options.columns ?? Object.keys(rows[0]);
    data = [cols, ...rows.map((o) => cols.map((c) => (o == null ? undefined : o[c])))];
  }

  const fmt = (v) => {
    if (v === null || v === undefined) return '';
    const str = String(v);
    const needsQuote =
      str.includes(delim) || str.includes(quote) || /[\r\n]/.test(str) || /^[ \t]|[ \t]$/.test(str);
    return needsQuote ? quote + str.split(quote).join(quote + quote) + quote : str;
  };

  return data.map((row) => row.map(fmt).join(delim) + eol).join('');
}
