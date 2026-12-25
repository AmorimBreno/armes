/** Botão que abre uma lista de ações. */
export function criarMenu(rotulo, acoes) {
  const caixa = document.createElement("div");
  caixa.className = "menu";
  const botao = document.createElement("button");
  botao.textContent = "Ações";
  botao.setAttribute("aria-label", rotulo);
  botao.setAttribute("aria-expanded", "false");
  const lista = document.createElement("ul");
  lista.hidden = true;
  const abrir = (sim) => {
    lista.hidden = !sim;
    botao.setAttribute("aria-expanded", String(sim));
  };
  for (const [texto, fazer] of acoes) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.textContent = texto;
    b.addEventListener("click", () => { abrir(false); fazer(); });
    li.append(b);
    lista.append(li);
  }
  botao.addEventListener("click", () => abrir(lista.hidden));
  caixa.addEventListener("keydown", (e) => { if (e.key === "Escape") { abrir(false); botao.focus(); } });
  caixa.append(botao, lista);
  return caixa;
}
