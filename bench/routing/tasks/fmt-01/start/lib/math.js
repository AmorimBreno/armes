function soma(xs) {
  return xs.reduce((a, b) => a + b, 0);
}

function media(xs) {
  return xs.length ? soma(xs) / xs.length : 0;
}

module.exports = { soma, media };
