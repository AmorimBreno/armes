const UM_DIA = 86_400_000;

/** Regras do aluguel. Recebem o aluguel e devolvem outro, sem gravar. */
export function devolver(aluguel) {
  if (aluguel.status === "devolvido") throw new Error("JA_DEVOLVIDO");
  return { ...aluguel, status: "devolvido" };
}

/** Empurra a devolução `dias` para a frente. */
export function adiar(aluguel, dias, hoje) {
  if (aluguel.status === "devolvido") throw new Error("JA_DEVOLVIDO");
  const prazo = aluguel.prazoFinal ?? aluguel.devolverEm;
  if (hoje > prazo) throw new Error("ATRASADO");
  const prazoFinal = new Date(Date.parse(prazo) + dias * UM_DIA).toISOString().slice(0, 10);
  return { ...aluguel, prazoFinal, status: "adiado" };
}
