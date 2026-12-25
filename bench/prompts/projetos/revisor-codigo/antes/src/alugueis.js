/** Regras do aluguel. Recebem o aluguel e devolvem outro, sem gravar. */
export function devolver(aluguel) {
  if (aluguel.status === "devolvido") throw new Error("JA_DEVOLVIDO");
  return { ...aluguel, status: "devolvido" };
}
