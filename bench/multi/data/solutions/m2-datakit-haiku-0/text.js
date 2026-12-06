const ANSI_SEQ = /\x1b\[[0-9;]*m/y;

const WIDE_RANGES = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3040, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe4f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x1f300, 0x1f64f],
  [0x1f900, 0x1f9ff],
  [0x20000, 0x3fffd],
];

const MARK = /\p{Mn}|\p{Me}/u;

// Divide a string em unidades: sequências ANSI (largura 0) e code points.
function units(s) {
  const out = [];
  let i = 0;
  while (i < s.length) {
    ANSI_SEQ.lastIndex = i;
    const m = ANSI_SEQ.exec(s);
    if (m) {
      out.push(m[0]);
      i += m[0].length;
    } else {
      const ch = String.fromCodePoint(s.codePointAt(i));
      out.push(ch);
      i += ch.length;
    }
  }
  return out;
}

function charWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp < 32 || (cp >= 0x7f && cp <= 0x9f)) return 0;
  if ((cp >= 0x200b && cp <= 0x200d) || cp === 0xfeff) return 0;
  if (MARK.test(ch)) return 0;
  for (const [lo, hi] of WIDE_RANGES) {
    if (cp >= lo && cp <= hi) return 2;
  }
  return 1;
}

const unitWidth = (u) => (u[0] === '\x1b' ? 0 : charWidth(u));

export function stringWidth(str) {
  let w = 0;
  for (const u of units(String(str))) w += unitWidth(u);
  return w;
}

export function truncate(str, width, ellipsis = '…') {
  const s = String(str);
  if (stringWidth(s) <= width) return s;
  const target = width - stringWidth(ellipsis);
  if (target < 0) return '';
  let acc = 0;
  let out = '';
  for (const u of units(s)) {
    const w = unitWidth(u);
    if (acc + w > target) break;
    out += u;
    acc += w;
  }
  return out + ellipsis;
}

// Quebra uma palavra em pedaços de no máximo `avail` de largura.
function splitByWidth(word, avail) {
  const chunks = [];
  let cur = '';
  let acc = 0;
  for (const u of units(word)) {
    const uw = unitWidth(u);
    if (acc + uw > avail && cur !== '') {
      chunks.push(cur);
      cur = '';
      acc = 0;
    }
    cur += u;
    acc += uw;
  }
  chunks.push(cur);
  return chunks;
}

export function wrap(text, width, { hard = false, indent = '' } = {}) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError('width deve ser inteiro ≥ 1');
  const indentW = stringWidth(indent);
  if (width <= indentW) throw new RangeError('width deve ser maior que a indentação');
  const avail = width - indentW;

  const result = [];
  for (const srcLine of String(text).split('\n')) {
    const words = srcLine.split(/[ \t]+/).filter((w) => w !== '');
    if (words.length === 0) {
      result.push('');
      continue;
    }
    const out = [];
    let cur = null;
    let cw = 0;
    const flush = () => {
      if (cur !== null) {
        out.push(cur);
        cur = null;
        cw = 0;
      }
    };
    for (const w of words) {
      const ww = stringWidth(w);
      if (cur !== null && cw + 1 + ww <= avail) {
        cur += ' ' + w;
        cw += 1 + ww;
        continue;
      }
      flush();
      if (ww <= avail || !hard) {
        cur = w;
        cw = ww;
        continue;
      }
      const chunks = splitByWidth(w, avail);
      for (let k = 0; k < chunks.length - 1; k++) out.push(chunks[k]);
      cur = chunks[chunks.length - 1];
      cw = stringWidth(cur);
    }
    flush();
    for (const l of out) result.push(indent + l);
  }
  return result.join('\n');
}

export function pad(str, width, align = 'left') {
  if (!['left', 'right', 'center'].includes(align)) throw new RangeError(`alinhamento inválido: ${align}`);
  const s = String(str);
  const gap = width - stringWidth(s);
  if (gap <= 0) return s;
  if (align === 'right') return ' '.repeat(gap) + s;
  if (align === 'center') {
    const left = Math.floor(gap / 2);
    return ' '.repeat(left) + s + ' '.repeat(gap - left);
  }
  return s + ' '.repeat(gap);
}

export function table(rows, { header = true, align = [] } = {}) {
  if (!rows || rows.length === 0) return '';
  const cells = rows.map((r) => r.map((c) => (c === null || c === undefined ? '' : String(c))));
  const ncols = Math.max(...cells.map((r) => r.length));
  for (const r of cells) while (r.length < ncols) r.push('');
  const widths = [];
  for (let j = 0; j < ncols; j++) {
    let w = 1;
    for (const r of cells) w = Math.max(w, stringWidth(r[j]));
    widths.push(w);
  }
  const lines = cells.map((r) => r.map((c, j) => pad(c, widths[j], align[j] ?? 'left')).join(' | '));
  if (header) lines.splice(1, 0, widths.map((w) => '-'.repeat(w)).join('-|-'));
  return lines.join('\n');
}
