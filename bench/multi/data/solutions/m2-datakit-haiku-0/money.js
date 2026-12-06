const LOCALES = {
  'pt-BR': { symbol: 'R$', symbolSpace: true, group: '.', decimal: ',' },
  'en-US': { symbol: '$', symbolSpace: false, group: ',', decimal: '.' },
};

const ROUNDINGS = new Set(['half-even', 'half-up', 'half-down', 'floor', 'ceil', 'trunc']);

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function localeOf(locale) {
  const L = LOCALES[locale];
  if (!L) throw new RangeError(`locale não suportado: ${locale}`);
  return L;
}

// Converte número ou string decimal em { n: BigInt, e } com valor = n × 10^e (exato).
function toDecimal(x) {
  let s;
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) throw new RangeError(`valor decimal inválido: ${x}`);
    s = String(x);
  } else if (typeof x === 'string') {
    s = x;
  } else {
    throw new RangeError(`valor decimal inválido: ${x}`);
  }
  const m = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(s);
  if (!m) throw new RangeError(`valor decimal inválido: ${s}`);
  const frac = m[3] ?? '';
  let n = BigInt(m[2] + frac);
  if (m[1] === '-') n = -n;
  const e = -frac.length + (m[4] !== undefined ? Number(m[4]) : 0);
  return { n, e };
}

// Divisão inteira arredondada (num/den, den > 0) pelo modo indicado.
function roundDiv(num, den, mode) {
  const neg = num < 0n;
  const a = neg ? -num : num;
  const q = a / den;
  const r = a % den;
  if (r === 0n) return neg ? -q : q;
  const cmp = 2n * r - den;
  let up;
  switch (mode) {
    case 'trunc': up = false; break;
    case 'floor': up = neg; break;
    case 'ceil': up = !neg; break;
    case 'half-up': up = cmp >= 0n; break;
    case 'half-down': up = cmp > 0n; break;
    default: up = cmp > 0n || (cmp === 0n && q % 2n === 1n); break; // half-even
  }
  const mag = up ? q + 1n : q;
  return neg ? -mag : mag;
}

export function parseMoney(str, { locale = 'pt-BR' } = {}) {
  const L = localeOf(locale);
  if (typeof str !== 'string') throw new SyntaxError('valor monetário deve ser string');
  let s = str.trim();
  let paren = false;
  if (s.startsWith('(') && s.endsWith(')')) {
    paren = true;
    s = s.slice(1, -1);
  }
  const num =
    L.decimal === ','
      ? String.raw`(\d+|\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?`
      : String.raw`(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?`;
  const symPart = `(?:${escapeRe(L.symbol)}[ \\u00A0]?)?`;
  const re = new RegExp(`^(-)?${symPart}(-)?${num}$`);
  const m = re.exec(s);
  if (!m) throw new SyntaxError(`valor monetário inválido: ${str}`);
  const [, sign1, sign2, intRaw, fracRaw] = m;
  if (sign1 && sign2) throw new SyntaxError(`sinal duplicado: ${str}`);
  if (paren && (sign1 || sign2)) throw new SyntaxError(`sinal dentro de parênteses: ${str}`);
  const intPart = Number(intRaw.split(L.group).join(''));
  const fracPart = fracRaw !== undefined ? Number(fracRaw.padEnd(2, '0')) : 0;
  let cents = intPart * 100 + fracPart;
  if (paren || sign1 || sign2) cents = -cents;
  return cents + 0; // normaliza -0
}

export function formatMoney(cents, { locale = 'pt-BR', symbol = true, accounting = false } = {}) {
  const L = localeOf(locale);
  if (!Number.isSafeInteger(cents)) throw new TypeError('cents deve ser inteiro seguro');
  const neg = cents < 0;
  const abs = Math.abs(cents);
  const int = Math.floor(abs / 100);
  const frac = abs % 100;
  const grouped = String(int).replace(/\B(?=(\d{3})+(?!\d))/g, L.group);
  const number = `${grouped}${L.decimal}${String(frac).padStart(2, '0')}`;
  let body;
  if (!symbol) body = number;
  else if (L.symbolSpace) body = `${L.symbol} ${number}`;
  else body = `${L.symbol}${number}`;
  if (!neg) return body;
  return accounting ? `(${body})` : `-${body}`;
}

export function applyRate(cents, rate, rounding = 'half-even') {
  if (!ROUNDINGS.has(rounding)) throw new RangeError(`modo de arredondamento inválido: ${rounding}`);
  const { n, e } = toDecimal(rate);
  let num = BigInt(cents) * n;
  let den = 1n;
  if (e >= 0) num *= 10n ** BigInt(e);
  else den = 10n ** BigInt(-e);
  return Number(roundDiv(num, den, rounding));
}

export function allocate(cents, ratios) {
  if (!Number.isInteger(cents)) throw new TypeError('cents deve ser inteiro');
  if (!Array.isArray(ratios) || ratios.length === 0) throw new RangeError('pesos vazios');
  const decs = ratios.map((r) => {
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0) {
      throw new RangeError(`peso inválido: ${r}`);
    }
    return toDecimal(r);
  });
  const minE = Math.min(...decs.map((d) => d.e));
  const W = decs.map((d) => d.n * 10n ** BigInt(d.e - minE));
  const T = W.reduce((a, b) => a + b, 0n);
  if (T === 0n) throw new RangeError('soma dos pesos é zero');

  const neg = cents < 0;
  const A = BigInt(Math.abs(cents));
  const q = W.map((w) => (A * w) / T);
  const rem = W.map((w) => (A * w) % T);
  const left = Number(A - q.reduce((a, b) => a + b, 0n));
  const order = W.map((_, i) => i).sort((i, j) => (rem[j] > rem[i] ? 1 : rem[j] < rem[i] ? -1 : i - j));
  for (let k = 0; k < left; k++) q[order[k]] += 1n;
  return q.map((x) => Number(neg ? -x : x));
}

export function splitEven(cents, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n deve ser inteiro ≥ 1');
  return allocate(cents, Array(n).fill(1));
}
