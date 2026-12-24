import { painel, texto } from "/kit/armes.js";
let n = 0; setInterval(() => n++, 100); painel("painel", ({ aCada, mudar }) => { aCada(500, () => mudar({ n })); return texto("tiques " + n); });
