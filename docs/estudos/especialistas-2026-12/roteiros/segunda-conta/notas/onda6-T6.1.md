Notas da tela para a T6.1: o que a tela do plano e do ultracode espera
- Incluir .js e .css em app.html. Mandar `PlanoCard.marcados(cartao)` e o recado de `[data-txt]`; passe `acoes: ask.opts`.
- Passe `especialistas: project.especialistas`: sem isso o cartão mostra caixa para especialista indisponível.
- **Pedir mudança** sem texto não é barrado pelo cartão: barre.
- `ask.plano` precisa da `aprovacao` depois do ok (T6.1 a junta), senão o cartão não mostra "Entrou / Não entrou".
- `CartaoUltracode.projecaoUsd` é o custo do que falta (a tela já diz isso).
