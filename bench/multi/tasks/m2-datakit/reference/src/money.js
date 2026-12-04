// Dinheiro em centavos inteiros: leitura, formatação, rateio e aplicação de taxas com aritmética decimal exata.

const LOCALES = {
  'pt-BR': { symbol: 'R$', space: ' ', thousands: '.', decimal: ',' },
  'en-US': { symbol: '$', space: '', thousands: ',', decimal: '.' },
};

function getLocale(name) {
  const l = LOCALES[name];
  if (!l) throw new RangeError(`locale não suportado: ${name}`);
  return l;
}

const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function parseMoney(str, { locale = 'pt-BR' } = {}) {
  const L = getLocale(locale);
  if (typeof str !== 'string') throw new TypeError('valor deve ser string');
  let s = str.replace(/ /g, ' ').trim();
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1).trim(); }
  if (s.startsWith('-')) { if (neg) throw new SyntaxError(`valor inválido: ${str}`); neg = true; s = s.slice(1).trim(); }
  if (s.startsWith(L.symbol)) s = s.slice(L.symbol.length).trim();
  if (s.startsWith('-')) { if (neg) throw new SyntaxError(`valor inválido: ${str}`); neg = true; s = s.slice(1).trim(); }
  const T = reEsc(L.thousands), D = reEsc(L.decimal);
  const re = new RegExp(`^(\\d{1,3}(?:${T}\\d{3})+|\\d+)(?:${D}(\\d{1,2}))?$`);
  const m = re.exec(s);
  if (!m) throw new SyntaxError(`valor inválido: ${str}`);
  const units = Number(m[1].split(L.thousands).join(''));
  const cents = units * 100 + Number((m[2] || '0').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) throw new RangeError('valor grande demais');
  return neg && cents !== 0 ? -cents : cents;
}

export function formatMoney(cents, { locale = 'pt-BR', symbol = true, accounting = false } = {}) {
  const L = getLocale(locale);
  if (!Number.isSafeInteger(cents)) throw new TypeError('centavos devem ser inteiro seguro');
  const abs = Math.abs(cents);
  const units = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+$)/g, L.thousands);
  const body = `${units}${L.decimal}${String(abs % 100).padStart(2, '0')}`;
  const withSym = symbol ? `${L.symbol}${L.space}${body}` : body;
  if (cents >= 0) return withSym;
  return accounting ? `(${withSym})` : `-${withSym}`;
}

// Converte número ou string decimal em fração exata { num: BigInt, den: BigInt } com den = 10^k.
export function toDecimal(x) {
  let s;
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) throw new RangeError('número não finito');
    s = String(x);
  } else if (typeof x === 'string') s = x.trim();
  else throw new TypeError('esperado número ou string decimal');
  const m = /^([+-]?)(\d+|\d*\.\d+)(?:e([+-]?\d+))?$/i.exec(s);
  if (!m) throw new RangeError(`decimal inválido: ${x}`);
  let [intPart, frac = ''] = m[2].split('.');
  let digits = (intPart || '0') + frac;
  let scale = frac.length - Number(m[3] || 0);
  if (scale < 0) { digits += '0'.repeat(-scale); scale = 0; }
  let num = BigInt(digits);
  if (m[1] === '-') num = -num;
  return { num, den: 10n ** BigInt(scale) };
}

// Arredonda num/den (den > 0) para inteiro segundo o modo.
function roundFraction(num, den, mode) {
  const neg = num < 0n;
  const a = neg ? -num : num;
  let q = a / den;
  const r = a % den;
  const twice = 2n * r;
  let up;
  switch (mode) {
    case 'half-even': up = twice > den || (twice === den && q % 2n === 1n); break;
    case 'half-up': up = twice >= den; break;
    case 'half-down': up = twice > den; break;
    case 'trunc': up = false; break;
    case 'floor': up = neg && r > 0n; break;
    case 'ceil': up = !neg && r > 0n; break;
    default: throw new RangeError(`modo de arredondamento desconhecido: ${mode}`);
  }
  if (up) q += 1n;
  const v = Number(neg ? -q : q);
  return v === 0 ? 0 : v;
}

export function applyRate(cents, rate, rounding = 'half-even') {
  if (!Number.isSafeInteger(cents)) throw new TypeError('centavos devem ser inteiro seguro');
  const { num, den } = toDecimal(rate);
  return roundFraction(BigInt(cents) * num, den, rounding);
}

export function allocate(cents, ratios) {
  if (!Number.isSafeInteger(cents)) throw new TypeError('centavos devem ser inteiro seguro');
  if (!Array.isArray(ratios) || !ratios.length) throw new RangeError('ratios vazio');
  const decs = ratios.map(r => {
    if (typeof r !== 'number' || !Number.isFinite(r) || r < 0) throw new RangeError('ratio inválido');
    return toDecimal(r);
  });
  const maxDen = decs.reduce((m, d) => (d.den > m ? d.den : m), 1n);
  const w = decs.map(d => d.num * (maxDen / d.den));
  const total = w.reduce((a, b) => a + b, 0n);
  if (total === 0n) throw new RangeError('soma dos ratios é zero');
  const neg = cents < 0;
  const amount = BigInt(Math.abs(cents));
  const shares = w.map(x => (amount * x) / total);
  const rems = w.map((x, i) => ({ i, r: (amount * x) % total, w: x }));
  let left = amount - shares.reduce((a, b) => a + b, 0n);
  rems.sort((a, b) => (a.r === b.r ? a.i - b.i : a.r > b.r ? -1 : 1));
  for (const { i, w: x } of rems) {
    if (left === 0n) break;
    if (x === 0n) continue;
    shares[i] += 1n;
    left -= 1n;
  }
  return shares.map(s => { const v = Number(s); return neg && v !== 0 ? -v : v; });
}

export function splitEven(cents, n) {
  if (!Number.isInteger(n) || n < 1) throw new RangeError('n deve ser inteiro >= 1');
  return allocate(cents, Array(n).fill(1));
}
