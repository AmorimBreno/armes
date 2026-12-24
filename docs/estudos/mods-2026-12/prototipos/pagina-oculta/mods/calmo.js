import { painel, coluna, linha, titulo, texto, numero, botao, campo } from "/kit/armes.js";
painel("painel", ({ estado, mudar, dados }) => coluna([titulo("Calmo"), numero(estado.n || 0, { tamanho: "grande" }), linha([botao("Mais", () => mudar({ n: (estado.n || 0) + 1 })), texto("dado " + (dados.x ?? "-"))]), campo(estado.t || "", (v) => mudar({ t: v }), { rotulo: "Nota" })]));
