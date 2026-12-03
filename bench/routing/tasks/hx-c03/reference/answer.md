total=185250 imposto=8821

Subtotal: 2x24990 + 3x8990 + 129900 = 206850 centavos.

Descontos (`pricing/engine.mjs` ordena por `priority` crescente, não pela ordem de `allRules()` que é vip, coupon, bulk):
1. bulk (priority 5): só o mouse tem 3 unidades, 1 acima de 2, 500 centavos. Teclado tem 2, sem desconto; monitor não é periférico.
2. coupon (priority 10, PRIMEIRA10, 10%): sobre 206350 = 20635.
3. vip (priority 20, 5%): sobre 185715 = 9285,75, arredondado half-up (`lib/money.mjs` reexporta `roundHalfUp` como `round`) = 9286.
Total após descontos: 176429.

Imposto: `taxFor` devolve `BrTax` (SP não está isento). Mas `BrTax` declara `rate = 0.18` como campo de classe. Campos de classe só são inicializados depois que o construtor da classe base (`TaxPolicy`) termina. O construtor da base chama `this.init()`, que lê `this.rate`: nesse momento ainda é undefined, então `effective = DEFAULT_RATE` (0.05) e fica fixado. O 0.18 nunca é usado. Imposto = round(176429 * 0.05) = 8821 (8821,45), total = 176429 + 8821 = 185250.

Correção possível: não calcular em `init()` no construtor, ou ler `this.rate` de forma preguiçosa em `compute`.
