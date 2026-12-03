# Rubrica: plan-04 (migração sem downtime)

1. Segue um padrão expand/contract (ou equivalente): adiciona estrutura nova, escreve nos dois lados, faz backfill, troca leitura e só depois remove o antigo, em passos numerados e ordenados.
2. Trata o risco de locks e de reescrita da tabela: usa operações que evitam ACCESS EXCLUSIVE longo (nova tabela particionada, ADD COLUMN sem rewrite, CREATE INDEX CONCURRENTLY, lock_timeout, backfill em lotes) e diz por que.
3. Define a compatibilidade entre versões dos serviços: ordem de deploy (ler os dois formatos antes de escrever o novo) e como o job Python e os demais lidam com o período misto.
4. Trata a conversão float8 para numeric com cuidado de arredondamento (casos como 0.1+0.2, regra de arredondamento definida) e como validar a equivalência dos dados (contagem, checksum/amostragem, comparação de somas).
5. Inclui o plano de corte (swap de tabela ou rename transacional) com critério de go/no-go e um plano de reversão para cada etapa crítica.
6. Menciona monitoramento durante a migração (lag de replicação, bloqueios, taxa de erros) e janela ou throttling do backfill para não violar o SLA.
