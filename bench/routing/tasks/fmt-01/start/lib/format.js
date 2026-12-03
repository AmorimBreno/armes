const { media } = require("./math");

exports.moeda = function moeda(n) {
  return "R$ " + n.toFixed(2).replace(".", ",");
};

exports.resumo = function resumo(nome, valores) {
  return `${nome}: ${exports.moeda(media(valores))}`;
};
