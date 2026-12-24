import { painel, coluna, texto, botao } from "/kit/armes.js";
painel("painel", ({ estado, mudar }) => { if (estado.t) for (;;); return coluna([texto("antes do laço"), botao("Travar", () => mudar({ t: 1 }))]); });
