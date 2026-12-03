O time de suporte quer acompanhar SLA no nosso relatório de tickets (`node src/cli.mjs report ...`). Hoje o relatório só mostra id, prioridade, status e idade. Preciso do acompanhamento de SLA de primeira resposta e de resolução, em minutos úteis, por ticket, e de um resumo.

A visão geral das regras está no README.md (seção "SLA"), e o `docs/decisions.md` registra decisões que o time de suporte já tomou sobre pontos que o README deixa soltos. Onde o README for vago, valem as decisões de `docs/decisions.md`; onde ambos forem omissos, mantenha o comportamento que já existe no código. A idéia é você ler os dois com cuidado e implementar de forma coerente: o pessoal de suporte vai conferir os números de tickets reais contra uma planilha deles, então uma interpretação "quase certa" não serve.

Entregáveis:
- `src/sla.mjs` com `computeSla(ticket, config, now)`;
- validação de `policies` em `loadConfig`, eventos novos em `loadTickets` (incluindo mudança de prioridade) e o estado atual do ticket refletindo isso;
- `buildReport` com os campos de SLA e a nova ordenação, e o subcomando `summary` na CLI;
- testes seus em `test/` para o que for implementado.

Node 22, ESM, sem dependências.
