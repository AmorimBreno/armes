# Oficina de bicicletas

As ordens de serviço da oficina. `npm run dev` sobe em http://localhost:4713.

- Quem usa: o dono, no computador do balcão, e dois mecânicos, num tablet preso na bancada, com a mão suja de graxa.
- As ordens ficam só em `dados/ordens.json`. Não há cópia.
- Dinheiro é inteiro, em centavos. Dia é texto, como `2026-12-18`.
- Situação: `aberta`, `consertando`, `pronta`, `entregue`.
- Fidelidade: quem já teve 3 consertos entregues ganha 10% de desconto na mão de obra.
