import { painel, mover, trocar, linha, texto, barra, numero } from "/kit/armes.js";
painel("resumo", ({ original, dados }) =>
  trocar(mover(original, "tarefas", "inicio"), "custo", linha([
    texto("Custo"), barra(dados.custo / dados.limite), numero(dados.custo, { formato: "dolar", tamanho: "texto" }),
  ])));
