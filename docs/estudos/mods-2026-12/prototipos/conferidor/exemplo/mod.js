import { painel, coluna, linha, secao, texto, numero, grafico, lista, botao, escolha, vazio } from "/kit/armes.js";

painel("custo", ({ dados, estado, mudar, acao }) => {
  if (!dados.dias.length) return vazio("Nenhum gasto registrado ainda.");
  const n = estado.n ?? 7, dias = dados.dias.slice(0, n), porAgente = {};
  for (const d of dias) for (const a of d.agentes) porAgente[a.nome] = (porAgente[a.nome] ?? 0) + a.custo;
  const agentes = Object.entries(porAgente).sort((a, b) => b[1] - a[1]);
  const total = agentes.reduce((soma, [, v]) => soma + v, 0);
  return coluna([
    escolha([[7, "7 dias"], [30, "30 dias"]], n, (v) => mudar({ n: v })),
    secao("Total do período", [
      numero(total, { formato: "dolar", tamanho: "grande" }),
      grafico([...dias].reverse().map((d) => ({ rotulo: d.data.slice(8), valor: d.agentes.reduce((s, a) => s + a.custo, 0) })), { formato: "dolar" }),
    ]),
    secao("Por agente", lista(agentes, ([nome, v]) =>
      linha([texto(nome), numero(v, { formato: "dolar", tamanho: "texto" })], { entre: true, chave: nome }))),
    botao("Perguntar sobre as mais caras", () => acao("conversa.preencher", "Quais tarefas custaram mais nesses dias?"), { tom: "principal" }),
  ]);
});
