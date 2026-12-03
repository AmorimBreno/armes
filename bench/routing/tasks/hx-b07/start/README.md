# etl

Lê um `.jsonl` (um objeto por linha), valida, normaliza e grava os resultados.

`run(input_path, workdir, hooks=None) -> dict` (o resumo). Saídas em `workdir/out/`:

- `result.jsonl`: um registro por linha para cada registro válido e **não repetido**, na ordem do arquivo de entrada, no formato `json.dumps({"id","category","amount_cents","ts"}, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"`.
- `rejected.jsonl`: uma linha `{"line": <número da linha, base 1>, "reason": "<motivo>"}` (mesmo `json.dumps` acima) para cada linha rejeitada.
- `summary.json`: `json.dumps(resumo, sort_keys=True, indent=2) + "\n"`, escrito ao final. Resumo: `total_lines`, `ok`, `rejected`, `duplicates`, `amount_cents_total`, `by_category` (categoria -> soma em centavos).

## Regras de validação (nesta ordem)

O arquivo é dividido em linhas por `\n` (o último `\n` não gera linha vazia). Cada linha:

1. `json.loads` falha ou não resulta em objeto -> `bad_json` (linha vazia também).
2. Campos `id`, `category`, `amount`, `ts`, nesta ordem: se faltar, não for string ou ficar vazio após `strip()` -> `missing:<campo>`.
3. `amount` precisa casar `^-?\d+(\.\d{1,2})?$` (após strip) senão `bad_amount`; valor negativo -> `negative_amount`.
4. `ts` precisa ser uma data `YYYY-MM-DD` válida, senão `bad_ts`.
5. Registro de saída: `id` e `category` com `strip()`, `category` em minúsculas, `amount_cents` inteiro, `ts` como veio.
6. Se o `id` já saiu em `result.jsonl` antes -> conta em `duplicates` e não é gravado (linhas rejeitadas não registram o id).

## Pontos de injeção de falha

`hooks.at(ponto, i)` é chamado, **para toda linha `i` (base 0), sempre nesta ordem**, mesmo para linhas rejeitadas ou duplicadas: `read`, `transform`, `load`, `post_load`, `commit`. Depois da última linha: `at("finalize", N)` e, ao terminar tudo, `at("done", N)`. A suíte de resiliência derruba o processo dentro de qualquer uma dessas chamadas. Como o pipeline organiza as escritas em relação a esses pontos é com você, mas todos os pontos devem ser chamados nessa ordem e com esses índices (`read` antes de decidir qualquer coisa sobre a linha; `commit` depois que a linha estiver definitivamente registrada).

Numa retomada, as linhas já confirmadas não são processadas de novo, então os pontos delas não são chamados outra vez.
