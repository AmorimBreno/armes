// Camada 1: texto → tokens { type, value, line, col }.
import { LexError } from './errors.js';

export const KEYWORDS = new Set(['let', 'fn', 'if', 'else', 'while', 'for', 'in', 'return', 'break', 'continue', 'true', 'false', 'nil', 'and', 'or', 'not']);
const OPS = ['**','==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '??', '..', '+', '-', '*', '/', '%', '<', '>', '=', '(', ')', '[', ']', '{', '}', ',', ':', '.', ';', '?'];
const ESCAPES = { n: '\n', t: '\t', r: '\r', 0: '\0', '\\': '\\', '"': '"', "'": "'" };

export function tokenize(src) {
  if (typeof src !== 'string') throw new TypeError('fonte deve ser string');
  const tokens = [];
  let i = 0, line = 1, col = 1;
  const adv = n => { for (let k = 0; k < n; k++) { if (src[i] === '\n') { line++; col = 1; } else col++; i++; } };
  const isDigit = c => c >= '0' && c <= '9';
  const isIdStart = c => c !== undefined && /[\p{L}_]/u.test(c);
  const isId = c => c !== undefined && /[\p{L}\p{N}_]/u.test(c);
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n') { adv(1); continue; }
    if (c === '#') { while (i < src.length && src[i] !== '\n') adv(1); continue; }
    const tl = line, tc = col;
    const push = (type, value) => tokens.push({ type, value, line: tl, col: tc });
    if (isDigit(c)) {
      let m;
      const rest = src.slice(i);
      if ((m = /^0[xX][0-9a-fA-F]+/.exec(rest)) || (m = /^0[bB][01]+/.exec(rest))) {
        if (isId(rest[m[0].length])) throw new LexError(`número inválido`, tl, tc);
        push('number', m[0][1].toLowerCase() === 'x' ? parseInt(m[0].slice(2), 16) : parseInt(m[0].slice(2), 2));
        adv(m[0].length);
        continue;
      }
      m = /^\d(?:_?\d)*(?:\.\d(?:_?\d)*)?(?:[eE][+-]?\d+)?/.exec(rest);
      const text = m[0];
      if (rest[text.length] === '_' || isIdStart(rest[text.length])) throw new LexError(`número inválido`, tl, tc);
      push('number', Number(text.replace(/_/g, '')));
      adv(text.length);
      continue;
    }
    if (isIdStart(c)) {
      let j = i;
      while (isId(src[j])) j++;
      const word = src.slice(i, j);
      push(KEYWORDS.has(word) ? 'keyword' : 'ident', word);
      adv(j - i);
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, out = '';
      for (;;) {
        const d = src[j];
        if (d === undefined || d === '\n') throw new LexError('string não terminada', tl, tc);
        if (d === c) { j++; break; }
        if (d === '\\') {
          const e = src[j + 1];
          if (e === 'u') {
            let m = /^\\u\{([0-9a-fA-F]{1,6})\}/.exec(src.slice(j)) || /^\\u([0-9a-fA-F]{4})/.exec(src.slice(j));
            if (!m) throw new LexError('escape unicode inválido', tl, tc);
            const cp = parseInt(m[1], 16);
            if (cp > 0x10ffff) throw new LexError('escape unicode inválido', tl, tc);
            out += String.fromCodePoint(cp);
            j += m[0].length;
            continue;
          }
          if (!(e in ESCAPES)) throw new LexError(`escape inválido: \\${e ?? ''}`, tl, tc);
          out += ESCAPES[e];
          j += 2;
          continue;
        }
        out += d;
        j++;
      }
      push('string', out);
      adv(j - i);
      continue;
    }
    const op = OPS.find(o => src.startsWith(o, i));
    if (!op) throw new LexError(`caractere inesperado: ${c}`, tl, tc);
    push('op', op);
    adv(op.length);
  }
  tokens.push({ type: 'eof', value: null, line, col });
  return tokens;
}
