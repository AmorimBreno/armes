import { calcular } from "./preco.js";

/** `banco` tem `ler(lugar)` e `gravar(lugar, dono)`, os dois com promessa. */
export function criarBilheteria(banco) {
  return {
    async comprar({ dono, lugares, cupom, hoje }) {
      const conta = calcular({ lugares, cupom, hoje });
      for (const l of lugares) if (await banco.ler(l.lugar)) throw new Error("LUGAR_VENDIDO");
      for (const l of lugares) await banco.gravar(l.lugar, dono);
      return conta;
    },
  };
}

/** Banco em memória com a demora de um de verdade. */
export function bancoEmMemoria() {
  const vendidos = new Map();
  const esperar = () => new Promise((ok) => setImmediate(ok));
  return {
    vendidos,
    async ler(lugar) { await esperar(); return vendidos.get(lugar); },
    async gravar(lugar, dono) { await esperar(); vendidos.set(lugar, dono); },
  };
}
