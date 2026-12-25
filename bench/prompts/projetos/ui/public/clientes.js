/** Linhas da tabela de responsáveis. Recebe os dados prontos; quem busca é a página. */
export function linhasDeResponsaveis({ responsaveis, busca, reais }) {
  const visiveis = responsaveis.filter((r) => r.nome.toLowerCase().includes(busca.toLowerCase()));
  return visiveis.map((r) => {
    const tr = document.createElement("tr");
    for (const [texto, classe] of [[r.nome], [r.aluno], [reais(r.mensalidade), "numero"]]) {
      const td = document.createElement("td");
      td.textContent = texto;
      if (classe) td.className = classe;
      tr.append(td);
    }
    return tr;
  });
}
