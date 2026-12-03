# Contexto

- Monolito Rails 6, Postgres 12 único (1,2 TB). Faturamento = 14 models, 9 jobs Sidekiq, 2 tabelas grandes (invoices ~80M linhas, ledger_entries ~300M).
- Fechamento mensal roda do dia 28 ao dia 2 e não pode atrasar. Ver o relatório do financeiro.
- Gateway de pagamento chama webhooks em /billing/webhooks (idempotência por event_id).
- Time: 4 devs backend, 1 SRE compartilhado. Sem staging com volume realista de dados.
- Outros módulos fazem JOIN direto em invoices (relatórios, CRM, painel admin).
