export function calcularFretePorPeso(kg) {
  if (kg <= 1) return 1500;
  if (kg <= 5) return 2500;
  return 2500 + Math.ceil(kg - 5) * 400;
}
