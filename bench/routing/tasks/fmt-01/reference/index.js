import carregar from "./lib/store.js";
import { resumo } from "./lib/format.js";
import { soma } from "./lib/math.js";

const dados = carregar();
for (const [nome, valores] of Object.entries(dados)) {
  console.log(resumo(nome, valores), "| total", soma(valores));
}
