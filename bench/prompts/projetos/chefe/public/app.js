const PROXIMA = { aberta: "consertando", consertando: "pronta", pronta: "entregue" };
const reais = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const linhas = document.querySelector("#linhas");

function linha(o) {
  const tr = document.createElement("tr");
  for (const texto of [`OS ${o.id}`, o.cliente, o.conserto, reais(o.total)]) tr.insertCell().textContent = texto;
  const situacao = tr.insertCell();
  situacao.textContent = o.situacao;
  if (PROXIMA[o.situacao]) {
    const botao = document.createElement("button");
    botao.textContent = PROXIMA[o.situacao];
    botao.addEventListener("click", async () => {
      await fetch(`/api/ordens/${o.id}/situacao`, { method: "POST", body: PROXIMA[o.situacao] });
      carregar();
    });
    situacao.append(" ", botao);
  }
  return tr;
}

async function carregar() {
  const ordens = await (await fetch("/api/ordens")).json();
  linhas.replaceChildren(...ordens.map(linha));
}

carregar();
