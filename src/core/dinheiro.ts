/** Valor em dólares como a pessoa lê, com vírgula. Abaixo de um centavo vai com mais casas, para o que custou pouco não parecer de graça. */
export const emDolares = (v: number): string => `US$ ${v.toFixed(v <= 0 || v >= 0.01 ? 2 : v >= 0.0001 ? 4 : 6).replace(".", ",")}`;
