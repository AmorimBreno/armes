const reais = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const eventos = [
  { titulo: "Concerto de câmara", quando: "Sexta, 20h", centavos: 6000, situacao: "venda" },
  { titulo: "Passaporte da temporada de teatro, com visita aos bastidores e conversa com o elenco", quando: "De março a julho", centavos: 124800, situacao: "venda" },
  { titulo: "Cinema ao ar livre", quando: "Sábado, 19h", centavos: 2500, situacao: "venda" },
  { titulo: "Noite de contos", quando: "Domingo, 18h", centavos: 3000, situacao: "esgotado" },
];

const filtro = document.querySelector("#filtro");
const lista = document.querySelector("#lista");

function cartao(e) {
  const el = document.createElement("article");
  el.className = "cartao ingresso";
  el.innerHTML = `<h2></h2><p class="quando"></p><div class="pe"><span class="preco"></span><a class="botao" href="#"></a></div>`;
  el.querySelector("h2").textContent = e.titulo;
  el.querySelector(".quando").textContent = e.quando;
  el.querySelector(".preco").textContent = reais(e.centavos);
  const botao = el.querySelector(".botao");
  botao.textContent = e.situacao === "venda" ? "Comprar ingresso" : "Avisar se abrir vaga";
  if (e.situacao === "esgotado") botao.classList.add("contorno", "avisar");
  return el;
}

const desenhar = () => lista.replaceChildren(...eventos.filter((e) => e.situacao === filtro.value).map(cartao));
filtro.addEventListener("change", desenhar);
desenhar();
