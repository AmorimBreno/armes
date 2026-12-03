Nosso pipeline `etl` (`etl/pipeline.py`) processa um arquivo `.jsonl` grande e às vezes o processo é derrubado no meio (OOM, deploy, kill -9). Hoje, quando rodamos de novo, saem registros duplicados, o resumo fica errado e ele refaz tudo do zero. Preciso que o `run` seja **idempotente e retomável por checkpoint**.

Critérios de aceitação:

- Depois de qualquer número de quedas em qualquer ponto, rodar `run` de novo com os mesmos argumentos termina com `out/result.jsonl`, `out/rejected.jsonl` e `out/summary.json` **byte a byte iguais** aos de uma execução limpa e sem interrupções.
- Retomada de verdade: cada queda pode custar o reprocessamento de no máximo **1 registro** (o que estava em andamento). Não vale recomeçar do zero.
- Rodar de novo depois de concluído não muda nada (e devolve o mesmo resumo).
- A queda pode ser a sério (`os._exit`, sem `finally`, sem flush de buffers) e pode deixar uma linha parcial, sem `\n`, no fim de `result.jsonl`/`rejected.jsonl` (escrita interrompida).
- O comportamento atual de processamento (regras de rejeição, deduplicação, formato dos arquivos, resumo) não pode mudar: veja o README, inclusive a seção dos pontos de injeção de falha (`hooks.at`), que a nossa suíte de resiliência usa.
- Estado de retomada fica em `workdir/` (fora de `out/`). Só stdlib; testes existentes passando e testes novos para a retomada.
