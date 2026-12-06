// Camada 1: texto → tokens. Ver TASK.md, seção 2.
import { LexError } from './errors.js';

export const KEYWORDS = new Set([
  'let', 'fn', 'if', 'else', 'while', 'for', 'in', 'return', 'break', 'continue',
  'true', 'false', 'nil', 'and', 'or', 'not',
]);
const OPS2 = new Set(['**', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '??', '..']);
const OPS1 = new Set(['+', '-', '*', '/', '%', '<', '>', '=', '(', ')', '[', ']', '{', '}', ',', ':', '.', ';', '?']);
const IDENT_RE = /[\p{L}_][\p{L}\p{N}_]*/uy;
const START_RE = /^[\p{L}_]$/u;
const ESC = { n: '\n', t: '\t', r: '\r', '0': '\0', '\\': '\\', '"': '"', "'": "'" };

const isDigit = c => c !== undefined && c >= '0' && c <= '9';
const isHex = c => c !== undefined && /^[0-9a-fA-F]$/.test(c);
const isBin = c => c === '0' || c === '1';

// Consome dígitos; '_' só é aceito entre dígitos.
function scanDigits(src, i, pred) {
  let j = i;
  while (j < src.length) {
    const c = src[j];
    if (pred(c)) j++;
    else if (c === '_' && j > i && pred(src[j + 1])) j++;
    else break;
  }
  return j;
}

function scanNumber(src, i, line, col) {
  let j;
  let value;
  const p = src[i + 1];
  if (src[i] === '0' && (p === 'x' || p === 'X')) {
    j = scanDigits(src, i + 2, isHex);
    if (j === i + 2) throw new LexError('número hexadecimal inválido', line, col);
    value = parseInt(src.slice(i + 2, j).replace(/_/g, ''), 16);
  } else if (src[i] === '0' && (p === 'b' || p === 'B')) {
    j = scanDigits(src, i + 2, isBin);
    if (j === i + 2) throw new LexError('número binário inválido', line, col);
    value = parseInt(src.slice(i + 2, j).replace(/_/g, ''), 2);
  } else {
    j = scanDigits(src, i, isDigit);
    if (src[j] === '.' && isDigit(src[j + 1])) j = scanDigits(src, j + 1, isDigit);
    if (src[j] === 'e' || src[j] === 'E') {
      let k = j + 1;
      if (src[k] === '+' || src[k] === '-') k++;
      if (isDigit(src[k])) j = scanDigits(src, k, isDigit);
    }
    value = Number(src.slice(i, j).replace(/_/g, ''));
  }
  if (j < src.length) {
    const ch = String.fromCodePoint(src.codePointAt(j));
    if (START_RE.test(ch) || isDigit(ch)) throw new LexError('número mal formado', line, col);
  }
  return { value, end: j };
}

function scanString(src, i, line, col) {
  const q = src[i];
  let j = i + 1;
  let out = '';
  for (;;) {
    const c = src[j];
    if (c === undefined || c === '\n' || c === '\r') throw new LexError('string sem fechamento', line, col);
    if (c === q) return { value: out, end: j + 1 };
    if (c !== '\\') { out += c; j++; continue; }
    const e = src[j + 1];
    if (e === 'u') {
      if (src[j + 2] === '{') {
        const close = src.indexOf('}', j + 3);
        const hex = close < 0 ? '' : src.slice(j + 3, close);
        if (!/^[0-9a-fA-F]{1,6}$/.test(hex) || parseInt(hex, 16) > 0x10ffff) {
          throw new LexError('escape unicode inválido', line, col);
        }
        out += String.fromCodePoint(parseInt(hex, 16));
        j = close + 1;
        continue;
      }
      const hex = src.slice(j + 2, j + 6);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new LexError('escape unicode inválido', line, col);
      out += String.fromCharCode(parseInt(hex, 16));
      j += 6;
      continue;
    }
    if (e !== undefined && Object.hasOwn(ESC, e)) { out += ESC[e]; j += 2; continue; }
    throw new LexError('escape desconhecido', line, col);
  }
}

export function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0;
  let line = 1;
  let lineStart = 0;
  while (i < n) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '\n') { i++; line++; lineStart = i; continue; }
    if (c === '#') { while (i < n && src[i] !== '\n') i++; continue; }
    const col = i - lineStart + 1;
    if (isDigit(c)) {
      const { value, end } = scanNumber(src, i, line, col);
      toks.push({ type: 'number', value, line, col });
      i = end;
      continue;
    }
    if (c === '"' || c === "'") {
      const { value, end } = scanString(src, i, line, col);
      toks.push({ type: 'string', value, line, col });
      i = end;
      continue;
    }
    const ch = String.fromCodePoint(src.codePointAt(i));
    if (START_RE.test(ch)) {
      IDENT_RE.lastIndex = i;
      const word = IDENT_RE.exec(src)[0];
      toks.push({ type: KEYWORDS.has(word) ? 'keyword' : 'ident', value: word, line, col });
      i += word.length;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (OPS2.has(two)) {
      toks.push({ type: 'op', value: two, line, col });
      i += 2;
      continue;
    }
    if (OPS1.has(c)) {
      toks.push({ type: 'op', value: c, line, col });
      i++;
      continue;
    }
    throw new LexError(`caractere inesperado: ${ch}`, line, col);
  }
  toks.push({ type: 'eof', value: null, line, col: i - lineStart + 1 });
  return toks;
}
