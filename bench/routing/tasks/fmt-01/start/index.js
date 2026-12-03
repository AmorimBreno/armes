const carregar = require("./lib/store");
const { resumo } = require("./lib/format");
const { soma } = require("./lib/math");

const dados = carregar();
for (const [nome, valores] of Object.entries(dados)) {
  console.log(resumo(nome, valores), "| total", soma(valores));
}
