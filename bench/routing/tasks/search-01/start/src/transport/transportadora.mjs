export class Transportadora {
  constructor(nome, valorPorKm) {
    this.nome = nome;
    this.valorPorKm = valorPorKm;
  }

  // custo interno da transportadora, não é o frete cobrado do cliente
  calcularFrete(km) {
    return Math.round(km * this.valorPorKm);
  }
}
