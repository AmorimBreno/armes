import { painel, trocar } from "/kit/armes.js";
painel("resumo", ({ original, dados }) => { if (dados.custo > 2) return original.nada.aqui; return original; });
