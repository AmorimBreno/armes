/** Converte um número decimal ("0.0825") em fração exata { num, den } de BigInt. */
function exactRate(rate) {
  const s = String(rate);
  if (/e/i.test(s)) {
    const d = Number(rate).toFixed(12).replace(/0+$/, "");
    return exactRate(d);
  }
  const [i, f = ""] = s.split(".");
  return { num: BigInt(i + f), den: 10n ** BigInt(f.length) };
}

/** Divisão inteira de BigInt com arredondamento metade para o par. */
export function divHalfEven(a, b) {
  let q = a / b;
  const r = a % b;
  const twice = r * 2n;
  if (twice > b || (twice === b && q % 2n !== 0n)) q += 1n;
  return q;
}

export function taxOn(cents, rate) {
  const { num, den } = exactRate(rate);
  return Number(divHalfEven(BigInt(cents) * num, den));
}

/** Parte líquida de um valor que já inclui imposto. */
export function netOf(cents, rate) {
  const { num, den } = exactRate(rate);
  return Number(divHalfEven(BigInt(cents) * den, den + num));
}
