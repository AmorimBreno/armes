export function soma(xs) {
  return xs.reduce((a, b) => a + b, 0);
}

export function media(xs) {
  return xs.length ? soma(xs) / xs.length : 0;
}
