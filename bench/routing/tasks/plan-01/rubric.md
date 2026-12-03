# Rubrica: plan-01 (migração do faturamento)

1. Divide o trabalho em pelo menos 3 fases ordenadas, cada uma com entregável ou critério de saída explícito.
2. Define uma estratégia de migração de dados (ex.: dual write, CDC/replicação, backfill + verificação) e diz como se valida a consistência entre o banco antigo e o novo.
3. Cita pelo menos 2 riscos específicos da migração (ex.: consistência, jobs de cobrança duplicados, acoplamento por joins) cada um com uma mitigação concreta.
4. Descreve um plano de rollback ou de corte gradual (feature flag, shadow traffic, percentual de tráfego) e em qual fase ele vale.
5. Trata de pelo menos uma restrição do contexto (tamanho do time, janela de fechamento mensal ou integração com o gateway de pagamento) ao sequenciar as fases.
6. Estima prazo por fase de forma que o total caiba em 3 meses, ou diz explicitamente o que sai do escopo para caber.
