const POR_DIA = 1500;
const UM_DIA = 86_400_000;

/** Multa em centavos se a ferramenta voltar em `hoje`. */
export function multa(aluguel, hoje) {
  const atraso = (Date.parse(hoje) - Date.parse(aluguel.devolverEm)) / UM_DIA;
  return Math.max(0, atraso) * POR_DIA;
}
