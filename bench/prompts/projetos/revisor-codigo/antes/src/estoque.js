/** As ferramentas que podem sair hoje. */
export function livres(ferramentas, alugueis) {
  const fora = new Set(alugueis.filter((a) => a.status === "aberto").map((a) => a.ferramenta));
  return ferramentas.filter((f) => !fora.has(f));
}
