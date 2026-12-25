import { buscarPedidos, criarPedido } from "./api.js";

const status = document.querySelector("#status");
const busca = document.querySelector("#busca");
const lista = document.querySelector("#lista");
const form = document.querySelector("#novo");

let pedidos = [];

function desenhar() {
  if (pedidos.length === 0) {
    lista.innerHTML = "<li>Nenhum pedido.</li>";
    return;
  }
  lista.innerHTML = pedidos
    .map((p) => `<li><span>${p.cliente}</span> <span>${p.status}</span> <span>R$ ${p.totalCentavos / 100}</span></li>`)
    .join("");
}

async function carregar() {
  pedidos = await buscarPedidos(status.value, busca.value);
  desenhar();
}

status.addEventListener("change", carregar);
busca.addEventListener("input", carregar);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = new FormData(form);
  form.reset();
  await criarPedido(dados.get("cliente"), Number(dados.get("total")) * 100);
  carregar();
});

carregar();
