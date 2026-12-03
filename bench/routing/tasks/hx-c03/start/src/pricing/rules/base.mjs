export class Rule {
  name = "rule";
  priority = 50;
  // Retorna o desconto em centavos (positivo) dado o contexto atual.
  discount(ctx) { return 0; }
}
