import { avisar } from "./aviso.js";
import { criarMenu } from "./menu.js";

const lista = document.querySelector("#pedidos");
let pedidos = Array.from({ length: 12 }, (_, i) => ({ id: 1201 + i, cliente: ["Ana Prado", "Mercado Lua", "Beto Dias"][i % 3] }));
let atual = 0;

function separar(id) {
  pedidos = pedidos.filter((p) => p.id !== id);
  atual = Math.min(atual, pedidos.length - 1);
  desenhar();
  avisar(`Pedido ${id} separado`);
}

function desenhar() {
  lista.replaceChildren(
    ...pedidos.map((p, i) => {
      const li = document.createElement("li");
      li.setAttribute("aria-current", String(i === atual));
      const nome = document.createElement("span");
      nome.textContent = `${p.id} · ${p.cliente}`;
      li.append(nome, criarMenu(`Ações do pedido ${p.id}`, [["Separar", () => separar(p.id)], ["Imprimir etiqueta", () => avisar(`Etiqueta do ${p.id} na impressora`)]]));
      return li;
    }),
  );
}

document.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") atual = Math.min(atual + 1, pedidos.length - 1);
  else if (e.key === "ArrowUp") atual = Math.max(atual - 1, 0);
  else if (e.key.toLowerCase() === "s" && pedidos[atual]) return separar(pedidos[atual].id);
  else return;
  e.preventDefault();
  desenhar();
});

desenhar();
