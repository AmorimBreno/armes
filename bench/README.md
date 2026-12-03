# bench/: laboratório do Armes

Tarefas de programação reproduzíveis com verificador objetivo, linhas de base com modelos reais e experimentos de ablação das camadas de economia.

- `tasks/<basic|medium|hard>/`: `TASK.md` (especificação), `template/` (ponto de partida), `reference/` (solução de referência), `hidden/verify.mjs` (testes ocultos).
- `verify.mjs <tarefa> <pasta>`: nota objetiva em JSON. `prepare-run.mjs <tarefa> <pasta>`: cria a pasta isolada de uma execução.
- `collect-baselines.mjs`, `lib/transcript-usage.mjs`: uso real (entrada, saída, cache) de subagentes Claude, a partir das transcrições; `lib/pricing.json`: tabela oficial de preços (2026-12-03).
- `experiments/`: `ablation.ts` (camadas, simulado), `stop-rules.ts`, `routing.ts`, `cascade.ts`.
- `run-live.ts`: roda uma tarefa com o agente do Armes e um modelo real via OpenRouter (precisa de `OPENROUTER_API_KEY`; `--faux` testa o loop sem modelo).
- `report.mjs` e `build-docs.mjs`: consolidam `resultados.json`, gráficos (`charts/`), `RESULTADOS.md` e `docs/RELATORIO-TCC.md`.

Leia primeiro `docs/RELATORIO-TCC.md`. Regra de honestidade: **real** = modelo de verdade com tokens lidos; **simulado** = roteiro determinístico com tokens estimados (3,5 caracteres por token).

## Windows

- Requisitos: Node 22.13 ou mais novo e **Git for Windows** (o Git Bash fornece o `bash`, `grep`, `head` e `timeout` que a ferramenta `bash` do agente usa; a preparação das pastas e o runner já não dependem dele).
- Teste sem chave e sem custo: `node bench/run-all.mjs --faux`. Com modelo real: `$env:OPENROUTER_API_KEY="..."; node bench/run-all.mjs --budget-usd 3`.
- CI: `.github/workflows/windows.yml` (windows-latest: `npm ci`, `typecheck`, `npm test` e o bench em modo faux). **Ainda não executado no GitHub**: só foi conferido localmente no Windows 11.
