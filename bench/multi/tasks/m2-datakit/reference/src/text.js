// Largura de exibição em terminal, truncamento, quebra de linhas, alinhamento e tabelas.

const ANSI = /\x1b\[[0-9;]*m/y;
const WIDE = [
  [0x1100, 0x115f], [0x2e80, 0x303e], [0x3040, 0xa4cf], [0xac00, 0xd7a3], [0xf900, 0xfaff],
  [0xfe30, 0xfe4f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x1f300, 0x1f64f], [0x1f900, 0x1f9ff], [0x20000, 0x3fffd],
];

function cpWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp < 32 || (cp >= 0x7f && cp < 0xa0)) return 0;
  if ((cp >= 0x200b && cp <= 0x200d) || cp === 0xfeff) return 0;
  if (/\p{Mn}|\p{Me}/u.test(ch)) return 0;
  for (const [a, b] of WIDE) if (cp >= a && cp <= b) return 2;
  return 1;
}

// Divide em unidades: sequências ANSI (largura 0) e code points.
function units(str) {
  const out = [];
  let i = 0;
  while (i < str.length) {
    ANSI.lastIndex = i;
    const m = ANSI.exec(str);
    if (m) { out.push({ s: m[0], w: 0 }); i += m[0].length; continue; }
    const ch = String.fromCodePoint(str.codePointAt(i));
    out.push({ s: ch, w: cpWidth(ch) });
    i += ch.length;
  }
  return out;
}

export function stringWidth(str) {
  return units(String(str)).reduce((a, u) => a + u.w, 0);
}

export function truncate(str, width, ellipsis = '…') {
  str = String(str);
  if (stringWidth(str) <= width) return str;
  const target = width - stringWidth(ellipsis);
  if (target < 0) return '';
  let acc = 0, out = '';
  for (const u of units(str)) {
    if (acc + u.w > target) break;
    acc += u.w;
    out += u.s;
  }
  return out + ellipsis;
}

function chunks(word, size) {
  const parts = [];
  let cur = '', w = 0;
  for (const u of units(word)) {
    if (w + u.w > size && cur) { parts.push(cur); cur = ''; w = 0; }
    cur += u.s; w += u.w;
  }
  if (cur) parts.push(cur);
  return parts;
}

export function wrap(text, width, { hard = false, indent = '' } = {}) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError('width inválido');
  const iw = stringWidth(indent);
  if (iw >= width) throw new RangeError('indentação não cabe na largura');
  const avail = width - iw;
  const out = [];
  for (const line of String(text).split('\n')) {
    const words = line.split(/[ \t]+/).filter(Boolean);
    if (!words.length) { out.push(''); continue; }
    const lines = [];
    let cur = '', cw = 0;
    const flush = () => { if (cur) lines.push(cur); cur = ''; cw = 0; };
    for (const word of words) {
      const ww = stringWidth(word);
      if (cur && cw + 1 + ww <= avail) { cur += ' ' + word; cw += 1 + ww; continue; }
      if (!cur && ww <= avail) { cur = word; cw = ww; continue; }
      flush();
      if (ww <= avail || !hard) { cur = word; cw = ww; continue; }
      const parts = chunks(word, avail);
      for (let i = 0; i < parts.length - 1; i++) lines.push(parts[i]);
      cur = parts[parts.length - 1]; cw = stringWidth(cur);
    }
    flush();
    for (const l of lines) out.push(indent + l);
  }
  return out.join('\n');
}

export function pad(str, width, align = 'left') {
  str = String(str);
  const extra = width - stringWidth(str);
  if (extra <= 0) return str;
  if (align === 'left') return str + ' '.repeat(extra);
  if (align === 'right') return ' '.repeat(extra) + str;
  if (align === 'center') { const l = Math.floor(extra / 2); return ' '.repeat(l) + str + ' '.repeat(extra - l); }
  throw new RangeError(`alinhamento inválido: ${align}`);
}

export function table(rows, { header = true, align = [] } = {}) {
  if (!Array.isArray(rows)) throw new TypeError('rows deve ser array');
  if (!rows.length) return '';
  const cols = Math.max(...rows.map(r => r.length));
  const cells = rows.map(r => Array.from({ length: cols }, (_, i) => (r[i] === null || r[i] === undefined ? '' : String(r[i]))));
  for (const a of align) if (a !== undefined && !['left', 'right', 'center'].includes(a)) throw new RangeError(`alinhamento inválido: ${a}`);
  const widths = Array.from({ length: cols }, (_, i) => Math.max(1, ...cells.map(r => stringWidth(r[i]))));
  const lines = cells.map(r => r.map((c, i) => pad(c, widths[i], align[i] || 'left')).join(' | '));
  if (header) lines.splice(1, 0, widths.map(w => '-'.repeat(w)).join('-|-'));
  return lines.join('\n');
}
