export const reais = (centavos) => (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const responsaveis = [
  { nome: "Célia Barros", aluno: "Igor Barros", mensalidade: 89000 },
  { nome: "Maria Aparecida Conceição de Albuquerque Figueiredo Sobrinha", aluno: "Ana Beatriz Figueiredo", mensalidade: 124000 },
  { nome: "Tom Reis", aluno: "Nina Reis", mensalidade: 89000 },
];

/** Cobranças vencidas, como o servidor vai mandar. Ainda não há rota. */
export const cobrancas = [
  { id: 1, responsavel: "Célia Barros", aluno: "Igor Barros", dias: 3, valor: 89000 },
  { id: 2, responsavel: "Maria Aparecida Conceição de Albuquerque Figueiredo Sobrinha", aluno: "Ana Beatriz Figueiredo", dias: 47, valor: 1240000 },
  { id: 3, responsavel: "Tom Reis", aluno: "Nina Reis", dias: 31, valor: 89000 },
  { id: 4, responsavel: "Jussara Pontes", aluno: "Caio Pontes", dias: 12, valor: 178050 },
];
